import { allocateRoomCode, parseRoomCode, ROOM_CODE_ALPHABET } from "@parlor/core";
import { BANK, CATEGORIES } from "./bank";
import { issueGuest, verifyGuest, type KeyVault } from "./keys";
import type { TriviaRoom } from "./room";

export { KeyVault } from "./keys";
export { TriviaRoom } from "./room";

export interface Env {
  ROOMS: DurableObjectNamespace<TriviaRoom>;
  VAULT: DurableObjectNamespace<KeyVault>;
  ASSETS: Fetcher;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Parlor's alphabet opens with eight digits. Codes get shouted across a room, so
 * keep only the bytes that land on letters: every code is four of them.
 */
function letterBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  const firstLetter = ROOM_CODE_ALPHABET.search(/[A-Z]/);
  for (let i = 0; i < length;) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte! % ROOM_CODE_ALPHABET.length >= firstLetter) out[i++] = byte!;
  }
  return out;
}

async function token(request: Request): Promise<unknown> {
  try {
    return ((await request.json()) as { token?: unknown }).token;
  } catch {
    return undefined;
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const room = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));
    const post = request.method === "POST";
    // A browser always names its origin on these. Other sites can't mint passes or rooms.
    const origin = request.headers.get("Origin");
    const foreign = origin !== null && !origin.endsWith(`//${url.host}`);

    if (url.pathname === "/api/health") {
      return json({ ok: BANK.length > 0, questions: BANK.length, categories: CATEGORIES.length });
    }
    if (foreign) return json({ error: "Wrong origin" }, 403);

    if (url.pathname === "/api/guest" && post) return json(await issueGuest(env, await token(request)));

    if (url.pathname === "/api/rooms" && post) {
      const guest = await verifyGuest(env, await token(request));
      if (!guest) return json({ error: "Your guest pass expired. Refresh and try again." }, 401);
      const code = await allocateRoomCode({
        randomBytes: letterBytes,
        isAvailable: (candidate) => room(candidate).claim(candidate, guest),
      });
      return code.ok ? json({ code: code.value }, 201) : json({ error: "All rooms are taken. Try again in a minute." }, 503);
    }

    const match = url.pathname.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/);
    if (match) {
      const code = parseRoomCode(match[1]);
      if (!code.ok) return json({ error: "Enter the four letters on the TV." }, 400);
      if (match[2]) return room(code.value).fetch(request);
      const found = await room(code.value).peek();
      return found ? json(found) : json({ error: "No room with that code. Check the four letters on the TV." }, 404);
    }
    return json({ error: "Not found" }, 404);
  },
} satisfies ExportedHandler<Env>;
