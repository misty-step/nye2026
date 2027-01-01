import { DurableObject } from "cloudflare:workers";
import { durableSqlDriver } from "@parlor/cloudflare";
import { issueGuestToken, verifyGuestToken } from "@parlor/auth/server";
import { MAX_TOKEN_LIFETIME_MS } from "@parlor/auth";
import { ROOM_CODE_ALPHABET, parseRoomCode } from "@parlor/core";
import { runPromise } from "effect/Effect";
import { act, fresh, join, project, RuleError, tick, type Room } from "./game";

interface Env {
  ROOMS: DurableObjectNamespace<PartyRoom>;
  ASSETS: Fetcher;
}
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const letters = ROOM_CODE_ALPHABET.replace(/[0-9]/g, "");
function generateCode() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) => letters[x % letters.length]).join("");
}

export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    if (req.headers.get("Origin") !== url.origin) return fail("Use this party’s own link.", 403);
    const path = url.pathname.slice(5);
    const create = path === "create";
    const ws = req.headers.get("Upgrade")?.toLowerCase() === "websocket";
    if (!create && !parseRoomCode(path).ok) return fail("Check your room code.");
    if (
      !ws &&
      (req.method !== "POST" ||
        req.headers.get("Content-Type") !== "application/json" ||
        Number(req.headers.get("Content-Length") ?? Infinity) > 512)
    )
      return fail("Invalid request.");
    if (create && ws) return fail("Create a room first.");
    const body = ws ? undefined : await req.text();
    for (let n = 0; n < 8; n++) {
      const code = create ? generateCode() : path.toUpperCase();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const res = await stub.fetch(
        new Request(url.origin + "/api/" + code + (create ? "?new" : ""), {
          method: req.method,
          headers: req.headers,
          body,
        }),
      );
      if (!create || res.status !== 409) return res;
    }
    return fail("Party rush! Try again.", 503);
  },
} satisfies ExportedHandler<Env>;

// One SQLite object per code. Every socket event reads the last committed snapshot;
// hibernating between events needs neither a process-local map nor a cloud database.
export class PartyRoom extends DurableObject<Env> {
  private db = durableSqlDriver(this.ctx.storage);
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.db.exec("CREATE TABLE IF NOT EXISTS party (id INTEGER PRIMARY KEY, game TEXT, secret TEXT)");
  }
  private read() {
    const row = this.db.exec("SELECT * FROM party WHERE id=1")[0];
    if (!row) return;
    return { room: JSON.parse(String(row.game)) as Room, key: String(row.secret) };
  }
  private send(ws: WebSocket, r: Room) {
    const p = r.players.find((m) => m.playerId === ws.deserializeAttachment());
    if (!p) {
      ws.close(4001, "Left room");
      return;
    }
    ws.send(JSON.stringify(project(r, p)));
  }
  private save(r: Room, key: string, broadcast = true) {
    this.db.exec("INSERT OR REPLACE INTO party VALUES (1,?,?)", JSON.stringify(r), key);
    // Deadline and presence changes must fire even when nobody taps.
    const times = [
      r.deadline || Infinity,
      r.expires,
      ...r.players.flatMap((p) => [p.lastSeenAt + 14001, p.lastSeenAt + 19001]).filter((t) => t > Date.now()),
    ];
    this.ctx.waitUntil(this.ctx.storage.setAlarm(Math.min(...times)));
    if (broadcast) for (const ws of this.ctx.getWebSockets()) this.send(ws, r);
  }
  async alarm() {
    const data = this.read();
    if (!data) return;
    const { room, key } = data;
    if (Date.now() >= room.expires) {
      this.db.exec("DELETE FROM party");
      for (const ws of this.ctx.getWebSockets()) ws.close(4001, "Party ended");
      return;
    }
    tick(room, Date.now());
    this.save(room, key);
  }
  async fetch(req: Request) {
    const url = new URL(req.url);
    const code = url.pathname.slice(5);
    const create = url.searchParams.has("new");
    const socket = req.headers.has("Upgrade");
    const body = socket ? {} : await req.json<{ name?: string; tv?: boolean }>().catch(() => null);
    if (!body) return fail("Invalid details.");
    return this.ctx.blockConcurrencyWhile(async () => {
      const saved = this.read();
      const exists = saved && saved.room.expires > Date.now();
      if (create && exists) return fail("Already in use", 409);
      if (!create && !exists) return fail("Room not found. Check the code.", 404);
      const { room, key } = create
        ? { room: fresh(code), key: crypto.randomUUID() + crypto.randomUUID() }
        : saved!;
      const secret = new TextEncoder().encode(key);
      const token = req.headers.get("Cookie")?.match(/(?:^|; *)rush=([^;]+)/)?.[1];
      const claims = token
        ? await runPromise(
            verifyGuestToken(token, { audience: code, keyRing: { keys: { room: secret } } }),
          ).catch(() => null)
        : null;
      let player = room.players.find((p) => p.playerId === claims?.guestId);
      const headers = new Headers({ "Cache-Control": "no-store" });
      if (!player) {
        if (socket || (!create && !body.name)) return fail("Pick your party name.", 401);
        const issued = await runPromise(
          issueGuestToken({ keyId: "room", secret, audience: code, lifetimeMs: MAX_TOKEN_LIFETIME_MS }),
        );
        try {
          join(room, issued.claims.guestId, body);
        } catch (e) {
          if (e instanceof RuleError) return fail(e.message);
          throw e;
        }
        player = room.players.at(-1)!;
        headers.set(
          "Set-Cookie",
          `rush=${issued.token}; Path=/api/${code}; HttpOnly; SameSite=Strict; Max-Age=86400${url.protocol === "https:" ? "; Secure" : ""}`,
        );
      }
      player.lastSeenAt = Date.now();
      tick(room, Date.now());
      if (socket) {
        const [client, server] = Object.values(new WebSocketPair());
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment(player.playerId);
        this.save(room, key);
        return new Response(null, { status: 101, webSocket: client });
      }
      this.save(room, key);
      return Response.json({ code }, { headers });
    });
  }
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const data = this.read();
    if (!data || typeof raw !== "string" || raw.length > 4096 || data.room.expires <= Date.now())
      return ws.close(4001);
    const { room, key } = data;
    const id = ws.deserializeAttachment();
    const p = room.players.find((m) => m.playerId === id);
    if (!p) return ws.close(4001);
    const now = Date.now();
    const previous = [room.turn, room.host, ...room.players.map((p) => p.online)].join();
    p.lastSeenAt = now;
    tick(room, now);
    try {
      const action = JSON.parse(raw);
      if (action.type === "heartbeat") {
        const same = previous === [room.turn, room.host, ...room.players.map((p) => p.online)].join();
        this.save(room, key, !same);
        if (same) this.send(ws, room);
        return;
      }
      if (action.turn !== room.turn && action.type !== "leave")
        throw new RuleError("The round just changed.");
      act(room, p, action, now);
      this.save(room, key);
      if (action.type === "leave") ws.close(4001);
    } catch (e) {
      ws.send(JSON.stringify({ error: e instanceof RuleError ? e.message : "Try again." }));
      this.send(ws, this.read()!.room);
    }
  }
}
