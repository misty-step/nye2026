import { DurableObject } from "cloudflare:workers";
import { classifyPresence, isHostStale, normalizeDisplayName, selectNextHost } from "@parlor/core";
import {
  CHEERS,
  MAX_PLAYERS,
  MAX_TEAMS,
  NAME_LENGTH,
  QUESTION_COUNTS,
  TEAM_NAME_LENGTH,
  TEAM_PRESETS,
  TIMERS,
  type ClientMessage,
  type Phase,
  type PlayerView,
  type Presence,
  type RoomView,
  type ServerMessage,
  type Settings,
  type TeamView,
} from "../shared/protocol";
import { rankBy, scoreAnswer } from "../shared/scoring";
import { BANK, BY_ID, CATEGORIES, dealChoices, dealGame, inPlay, shuffle, type Question } from "./bank";
import type { Env } from "./index";
import { verifyGuest } from "./keys";

/** Parlor's presence policy, tightened for a living room: a dead phone shouldn't hold the host seat for long. */
const PRESENCE = { heartbeatMs: 30_000, awayMs: 45_000, hostStaleMs: 40_000 };
const SWEEP_MS = 10_000;
const FORGET_AFTER_MS = 18 * 60 * 60_000;
/** Answers in flight when the clock hits zero still count. */
const GRACE_MS = 350;

const STEP_MS = {
  countdown: 4_200,
  ready: 3_000,
  wager: 25_000,
  reveal: 11_000,
  standings: 6_500,
} as const;

interface Player {
  id: string;
  name: string;
  seat: number;
  teamId: string | null;
  joinedAt: number;
  lastSeenAt: number;
  score: number;
  streak: number;
  bestStreak: number;
  correct: number;
  delta: number;
  lastRank: number;
}
interface Team {
  id: string;
  name: string;
  hue: number;
  score: number;
  delta: number;
  lastRank: number;
}
interface Result {
  correct: boolean;
  answered: boolean;
  base: number;
  speed: number;
  streakBonus: number;
  wager: number;
  delta: number;
}
interface Room {
  code: string;
  createdAt: number;
  creatorId: string;
  hostId: string;
  hostJoinedAt: number;
  hostSeenAt: number;
  settings: Settings;
  players: Player[];
  teams: Team[];
  nextTeam: number;
  phase: Phase;
  phaseStartedAt: number;
  deadline: number | null;
  remaining: number | null;
  /** "empty": everyone left mid-game, so the clock waits for the first one back. */
  paused: false | "host" | "empty";
  game: number;
  deck: string[];
  index: number;
  choices: number[];
  answers: Record<string, { choice: number; at: number }>;
  wagers: Record<string, number>;
  results: Record<string, Result>;
  fastestId: string | null;
  /** Missing in rooms opened before this was kept. */
  fastestMs?: number | null;
  seen: string[];
  touchedAt: number;
}
interface Seat {
  id: string;
  screen: boolean;
  seenAt: number;
}

class Refusal extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export class TriviaRoom extends DurableObject<Env> {
  private room: Room | null = null;
  private cheered = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Phones say "ping" on Parlor's heartbeat. The runtime answers without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Room>("room")) ?? null;
    });
  }

  // ---- RPC from the Worker -------------------------------------------------

  /** Take this code if nobody has it. */
  async claim(code: string, hostId: string): Promise<boolean> {
    if (this.room) return false;
    const now = Date.now();
    this.room = {
      code,
      createdAt: now,
      creatorId: hostId,
      hostId,
      hostJoinedAt: now,
      hostSeenAt: now,
      settings: { mode: "solo", count: 10, timer: "classic", categories: [] },
      players: [],
      teams: [],
      nextTeam: 0,
      phase: "lobby",
      phaseStartedAt: now,
      deadline: null,
      remaining: null,
      paused: false,
      game: 0,
      deck: [],
      index: 0,
      choices: [],
      answers: {},
      wagers: {},
      results: {},
      fastestId: null,
      seen: [],
      touchedAt: now,
    };
    await this.save();
    return true;
  }

  peek(): { phase: Phase; players: number; full: boolean } | null {
    return this.room && {
      phase: this.room.phase,
      players: this.room.players.length,
      full: this.room.players.length >= MAX_PLAYERS,
    };
  }

  // ---- Sockets -------------------------------------------------------------

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > 4_096) return ws.close(1009, "Too large");
    let message: ClientMessage;
    try {
      message = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }
    if (message === null || typeof message !== "object") return;
    const room = this.room;
    if (!room) {
      return this.send(ws, { t: "error", code: "gone", message: "This room has closed. Start a new one.", fatal: true });
    }
    try {
      if (message.t === "hello") await this.hello(ws, room, message);
      else {
        const seat = seatOf(ws);
        if (!seat) return this.send(ws, { t: "error", code: "auth", message: "This phone lost its seat. Refresh to sit back down.", fatal: true });
        if (message.t === "cheer") return this.cheer(room, seat, message.kind);
        this.touch(ws, seat);
        this.act(room, seat.id, message);
        if (message.t === "leave") ws.close(1000, "Left the room");
      }
      await this.settle();
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      this.send(ws, { t: "error", code: error.code, message: error.message, fatal: error.code === "auth" });
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    // 1005/1006 are report-only codes and can't be sent back.
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ }
    await this.left(ws);
  }
  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }
  private async left(ws: WebSocket) {
    const room = this.room, seat = seatOf(ws);
    if (!room || !seat) return;
    ws.serializeAttachment(null);
    this.witness(room);
    await this.settle();
  }

  private async hello(ws: WebSocket, room: Room, message: Extract<ClientMessage, { t: "hello" }>) {
    const id = await verifyGuest(this.env, message.token);
    if (!id) throw new Refusal("auth", "Your guest pass expired. Refresh to get a new one.");
    ws.serializeAttachment({ id, screen: message.screen === true, seenAt: Date.now() } satisfies Seat);
    this.seenNow(room, id);
    if (message.name && !message.screen && !room.players.some((player) => player.id === id)) this.seat(room, id, message.name);
    if (room.paused === "empty") this.resume(room);
  }

  // ---- Presence, by Parlor's rules ------------------------------------------

  /** When each guest was last heard from, by socket. A closed socket leaves the list at once. */
  private heard(): Map<string, number> {
    const heard = new Map<string, number>();
    for (const ws of this.ctx.getWebSockets()) {
      const seat = ws.readyState === WebSocket.OPEN ? seatOf(ws) : null;
      if (!seat) continue;
      const beat = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      heard.set(seat.id, Math.max(heard.get(seat.id) ?? 0, seat.seenAt, beat));
    }
    return heard;
  }
  private witness(room: Room): Map<string, number> {
    const heard = this.heard();
    for (const player of room.players) player.lastSeenAt = Math.max(player.lastSeenAt, heard.get(player.id) ?? 0);
    room.hostSeenAt = Math.max(room.hostSeenAt, heard.get(room.hostId) ?? 0);
    return heard;
  }
  private presence(player: Player, heard: Map<string, number>, now: number): Presence {
    const status = classifyPresence(player, now, PRESENCE);
    return status === "present" && !heard.has(player.id) ? "away" : status;
  }
  private seenNow(room: Room, id: string) {
    const now = Date.now();
    const player = room.players.find((candidate) => candidate.id === id);
    if (player) player.lastSeenAt = now;
    if (room.hostId === id) room.hostSeenAt = now;
    room.touchedAt = now;
  }
  private touch(ws: WebSocket, seat: Seat) {
    ws.serializeAttachment({ ...seat, seenAt: Date.now() } satisfies Seat);
    if (this.room) this.seenNow(this.room, seat.id);
  }

  /** If the host has been gone too long, Parlor picks who holds the bottle next. */
  private handOff(room: Room, heard: Map<string, number>, now: number): boolean {
    if (!isHostStale({ joinedAt: room.hostJoinedAt, lastSeenAt: room.hostSeenAt }, now, PRESENCE)) return false;
    const members = room.players
      .filter((player) => heard.has(player.id))
      .map((player) => ({ playerId: player.id, seatIndex: player.seat, joinedAt: player.joinedAt, lastSeenAt: player.lastSeenAt }));
    const next = selectNextHost({ members, now, policy: PRESENCE });
    if (!next.ok || next.value.playerId === room.hostId) return false;
    this.giveHost(room, next.value.playerId);
    return true;
  }
  private giveHost(room: Room, id: string) {
    room.hostId = id;
    room.hostJoinedAt = room.hostSeenAt = Date.now();
  }

  // ---- What people can do --------------------------------------------------

  private act(room: Room, id: string, message: Exclude<ClientMessage, { t: "hello" | "cheer" }>) {
    const player = room.players.find((candidate) => candidate.id === id);
    const host = room.hostId === id;
    const hostOnly = () => {
      if (!host) throw new Refusal("host", "Only the host can do that. It’s their bottle.");
    };
    const lobbyOnly = () => {
      if (room.phase !== "lobby") throw new Refusal("phase", "Hold that until this game is over.");
    };
    switch (message.t) {
      case "join":
        if (player) player.name = this.freeName(room, message.name, id);
        else this.seat(room, id, message.name);
        return;
      case "rename":
        if (player) player.name = this.freeName(room, message.name, id);
        return;
      case "stand":
        // The host puts their phone down and runs the big screen.
        hostOnly();
        lobbyOnly();
        room.players = room.players.filter((candidate) => candidate.id !== id);
        return;
      case "settings":
        hostOnly();
        lobbyOnly();
        return this.configure(room, message.patch);
      case "team.create": {
        lobbyOnly();
        if (!player && !host) return;
        const team = this.addTeam(room, message.name);
        if (player && !host) player.teamId = team.id;
        return;
      }
      case "team.join":
        if (!player || !room.teams.some((team) => team.id === message.id)) return;
        lobbyOnly();
        player.teamId = message.id;
        return;
      case "team.rename": {
        const team = room.teams.find((candidate) => candidate.id === message.id);
        if (!team || (!host && player?.teamId !== team.id)) throw new Refusal("team", "Only people on that team can rename it.");
        team.name = cleanTeamName(message.name) ?? team.name;
        return;
      }
      case "team.remove":
        hostOnly();
        lobbyOnly();
        if (room.teams.length <= 2) throw new Refusal("team", "Keep at least two teams. Somebody has to lose.");
        room.teams = room.teams.filter((team) => team.id !== message.id);
        for (const member of room.players) if (member.teamId === message.id) member.teamId = null;
        return this.seatTeams(room);
      case "team.balance":
        hostOnly();
        lobbyOnly();
        return this.balance(room);
      case "start":
        hostOnly();
        lobbyOnly();
        return this.start(room);
      case "answer":
        return this.answer(room, player, message.question, message.choice);
      case "wager":
        return this.wager(room, player, message.question, message.percent);
      case "next":
        hostOnly();
        // Two taps, or a tap that crossed with the clock, must not skip a step.
        if (message.step !== room.phaseStartedAt) return;
        if (room.paused) this.resume(room);
        return this.advance(room);
      case "pause":
        hostOnly();
        if (room.phase === "lobby" || room.phase === "podium") return;
        if (message.paused && !room.paused) this.pause(room, "host");
        else if (!message.paused && room.paused) this.resume(room);
        return;
      case "again":
        hostOnly();
        if (room.phase !== "podium") return;
        if (message.remix && room.settings.mode === "teams") this.balance(room);
        return this.start(room);
      case "lobby":
        hostOnly();
        return this.toLobby(room);
      case "host":
        hostOnly();
        if (room.players.some((candidate) => candidate.id === message.id)) this.giveHost(room, message.id);
        return;
      case "reclaim":
        if (room.creatorId === id) this.giveHost(room, id);
        return;
      case "remove":
        hostOnly();
        if (message.id !== id) this.unseat(room, message.id);
        return;
      case "leave":
        this.unseat(room, id);
        // A host who leaves on purpose hands over now, not after the presence timeout.
        if (host) room.hostJoinedAt = room.hostSeenAt = 0;
        return;
      case "refill":
        hostOnly();
        room.seen = [];
        return;
    }
  }

  private seat(room: Room, id: string, name: string) {
    if (room.players.length >= MAX_PLAYERS) throw new Refusal("full", `This room is full at ${MAX_PLAYERS}. Share a phone with someone.`);
    // Parlor rooms stop at 12 seats and a New Year's party may not, so count seats here.
    const taken = new Set(room.players.map((player) => player.seat));
    let seat = 0;
    while (taken.has(seat)) seat++;
    const now = Date.now();
    const player: Player = {
      id, seat, name: this.freeName(room, name, id), teamId: null, joinedAt: now, lastSeenAt: now,
      score: 0, streak: 0, bestStreak: 0, correct: 0, delta: 0, lastRank: room.players.length + 1,
    };
    room.players.push(player);
    if (room.settings.mode === "teams" && room.phase !== "lobby") player.teamId = this.smallestTeam(room);
  }
  private unseat(room: Room, id: string) {
    room.players = room.players.filter((player) => player.id !== id);
    delete room.answers[id];
    delete room.wagers[id];
  }
  private freeName(room: Room, input: string, id: string): string {
    const parsed = normalizeDisplayName(typeof input === "string" ? [...input].slice(0, NAME_LENGTH).join("") : "");
    if (!parsed.ok) throw new Refusal("name", "Add a name so people know who beat them.");
    const taken = new Set(room.players.filter((player) => player.id !== id).map((player) => player.name.toLowerCase()));
    let name: string = parsed.value;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${[...parsed.value].slice(0, NAME_LENGTH - 3).join("").trim()} ${n}`;
    return name;
  }

  private configure(room: Room, patch: Partial<Settings>) {
    if (!patch || typeof patch !== "object") return;
    const { settings } = room;
    if (patch.count && QUESTION_COUNTS.includes(patch.count)) settings.count = patch.count;
    if (patch.timer && Object.hasOwn(TIMERS, patch.timer)) settings.timer = patch.timer;
    if (Array.isArray(patch.categories)) {
      const known = CATEGORIES.filter(({ id }) => patch.categories!.includes(id)).map(({ id }) => id);
      settings.categories = known.length === CATEGORIES.length ? [] : known;
    }
    if (patch.mode === "solo" || patch.mode === "teams") {
      settings.mode = patch.mode;
      if (patch.mode === "teams") while (room.teams.length < 2) this.addTeam(room);
    }
  }

  // ---- Teams ---------------------------------------------------------------

  private addTeam(room: Room, name?: string): Team {
    if (room.teams.length >= MAX_TEAMS) throw new Refusal("team", `${MAX_TEAMS} teams is the limit. Join one of these.`);
    const used = new Set(room.teams.map((team) => team.name));
    const hues = new Set(room.teams.map((team) => team.hue));
    let hue = 0;
    while (hues.has(hue)) hue++;
    const team: Team = {
      id: `t${room.nextTeam++}`, hue, score: 0, delta: 0, lastRank: 1,
      name: cleanTeamName(name) ?? TEAM_PRESETS.find((preset) => !used.has(preset)) ?? `Team ${room.nextTeam}`,
    };
    room.teams.push(team);
    return team;
  }
  private smallestTeam(room: Room): string | null {
    const size = (team: Team) => room.players.filter((player) => player.teamId === team.id).length;
    return [...room.teams].sort((a, b) => size(a) - size(b))[0]?.id ?? null;
  }
  /** Anyone without a team joins the smallest one. Nobody who chose is moved. */
  private seatTeams(room: Room) {
    for (const player of room.players) {
      if (!room.teams.some((team) => team.id === player.teamId)) player.teamId = this.smallestTeam(room);
    }
  }
  private balance(room: Room) {
    shuffle(room.players).forEach((player, index) => { player.teamId = room.teams[index % room.teams.length]!.id; });
  }

  // ---- The game ------------------------------------------------------------

  private questionId = (room: Room) => room.deck[room.index] ?? null;
  private current(room: Room): Question | null {
    return BY_ID.get(room.deck[room.index] ?? "") ?? null;
  }
  private isFinal = (room: Room) => room.index === room.deck.length - 1;

  private start(room: Room) {
    if (room.players.length === 0) throw new Refusal("empty", "Nobody’s in yet. Get one phone in first.");
    if (room.settings.mode === "teams") {
      this.seatTeams(room);
      const filled = new Set(room.players.map((player) => player.teamId));
      if (filled.size < 2) throw new Refusal("team", "Put someone on a second team first.");
      // An empty team would sit at zero on the board all game.
      room.teams = room.teams.filter((team) => filled.has(team.id));
    }
    const deck = dealGame(room.settings.categories, new Set(room.seen), room.settings.count);
    if (deck.length === 0) throw new Refusal("dry", "You’ve finished every question here. Add a category, or refill the deck.");
    room.deck = deck;
    room.index = 0;
    room.game += 1;
    room.paused = false;
    room.remaining = null;
    for (const player of room.players) {
      Object.assign(player, { score: 0, streak: 0, bestStreak: 0, correct: 0, delta: 0, lastRank: 1 });
    }
    for (const team of room.teams) Object.assign(team, { score: 0, delta: 0, lastRank: 1 });
    this.clearStep(room);
    this.enter(room, "countdown", STEP_MS.countdown);
  }
  private clearStep(room: Room) {
    room.answers = {};
    room.wagers = {};
    room.results = {};
    room.choices = [];
    room.fastestId = null;
    room.fastestMs = null;
  }
  private enter(room: Room, phase: Phase, lasts: number | null) {
    const now = Date.now();
    room.phase = phase;
    room.phaseStartedAt = now;
    room.deadline = lasts === null ? null : now + lasts;
  }
  private toLobby(room: Room) {
    room.paused = false;
    room.remaining = null;
    this.clearStep(room);
    room.deck = [];
    room.index = 0;
    this.enter(room, "lobby", null);
  }

  /** One step forward. The clock, the host and a full set of answers all come through here. */
  private advance(room: Room) {
    switch (room.phase) {
      case "countdown":
        return this.ready(room);
      case "ready":
        // The bet comes after the category and before the question.
        return this.isFinal(room) && room.players.some(({ score }) => score > 0) ? this.enter(room, "wager", STEP_MS.wager) : this.ask(room);
      case "wager":
        return this.ask(room);
      case "question":
        return this.reveal(room);
      case "reveal":
        return this.isFinal(room) ? this.enter(room, "podium", null) : this.enter(room, "standings", STEP_MS.standings);
      case "standings":
        room.index += 1;
        return this.ready(room);
    }
  }
  private ready(room: Room) {
    this.clearStep(room);
    this.enter(room, "ready", STEP_MS.ready);
  }
  private ask(room: Room) {
    const question = this.current(room)!;
    room.choices = dealChoices(question);
    // Seen from the moment it is shown, in storage, so no later game can ask it again.
    if (!room.seen.includes(question.id)) room.seen.push(question.id);
    this.enter(room, "question", TIMERS[room.settings.timer].seconds * 1_000);
  }

  private answer(room: Room, player: Player | undefined, question: string, choice: number) {
    if (!player || room.phase !== "question" || room.paused || question !== this.questionId(room)) return;
    if (!Number.isInteger(choice) || choice < 0 || choice > 3 || room.answers[player.id]) return;
    room.answers[player.id] = { choice, at: Date.now() };
    this.maybeClose(room);
  }
  private wager(room: Room, player: Player | undefined, question: string, percent: number) {
    if (!player || room.phase !== "wager" || room.paused || question !== this.questionId(room)) return;
    if (!Number.isFinite(percent) || room.wagers[player.id] !== undefined) return;
    room.wagers[player.id] = Math.round((player.score * Math.min(100, Math.max(0, percent))) / 100);
    this.maybeClose(room);
  }
  /** Move on once everyone who is here has locked in. A sleeping phone can't hold up the table. */
  private maybeClose(room: Room) {
    const done = room.phase === "question" ? room.answers : room.phase === "wager" ? room.wagers : null;
    if (!done || room.paused || Object.keys(done).length === 0) return;
    const heard = this.witness(room), now = Date.now();
    const waiting = room.players.some((player) =>
      done[player.id] === undefined && this.presence(player, heard, now) === "present" && !this.nothingToBet(room, player));
    if (!waiting) this.advance(room);
  }
  private nothingToBet = (room: Room, player: Player) => room.phase === "wager" && player.score === 0;

  private reveal(room: Room) {
    const question = this.current(room)!;
    const lasts = room.deadline! - room.phaseStartedAt;
    const places = rankBy(room.players, (player) => player.score);
    const teamPlaces = rankBy(room.teams, (team) => team.score);
    let fastest = Infinity;
    room.players.forEach((player, index) => {
      const answer = room.answers[player.id];
      const correct = answer !== undefined && room.choices[answer.choice] === question.answerIndex;
      player.streak = correct ? player.streak + 1 : 0;
      player.bestStreak = Math.max(player.bestStreak, player.streak);
      if (correct) player.correct += 1;
      if (correct && answer.at < fastest) {
        fastest = answer.at;
        room.fastestId = player.id;
        room.fastestMs = Math.max(0, answer.at - room.phaseStartedAt);
      }
      const scored = scoreAnswer({
        correct,
        timeLeft: answer ? (room.deadline! - answer.at) / lasts : 0,
        streak: player.streak,
        wager: room.wagers[player.id] ?? 0,
      });
      room.results[player.id] = { correct, answered: answer !== undefined, ...scored };
      player.lastRank = places[index]!;
      player.delta = scored.delta;
      player.score = Math.max(0, player.score + scored.delta);
    });
    const heard = this.witness(room), now = Date.now();
    room.teams.forEach((team, index) => {
      // A team earns its average, so four friends can't simply outnumber two.
      // Someone whose phone is away doesn't drag the others down.
      const counted = room.players.filter((player) => player.teamId === team.id &&
        (room.answers[player.id] !== undefined || room.wagers[player.id] !== undefined || this.presence(player, heard, now) === "present"));
      const sum = counted.reduce((total, player) => total + player.delta, 0);
      team.delta = counted.length ? Math.round(sum / counted.length) : 0;
      team.lastRank = teamPlaces[index]!;
      team.score = Math.max(0, team.score + team.delta);
    });
    this.enter(room, "reveal", STEP_MS.reveal);
  }

  private pause(room: Room, why: "host" | "empty") {
    room.paused = why;
    room.remaining = room.deadline === null ? null : Math.max(0, room.deadline - Date.now());
  }
  private resume(room: Room) {
    const now = Date.now();
    if (room.remaining !== null && room.deadline !== null) {
      // Slide the whole step along, so speed points and the dial pick up where they stopped.
      const shift = now + room.remaining - room.deadline;
      room.deadline += shift;
      room.phaseStartedAt += shift;
      for (const answer of Object.values(room.answers)) answer.at += shift;
    }
    room.paused = false;
    room.remaining = null;
  }

  private cheer(room: Room, seat: Seat, kind: (typeof CHEERS)[number]) {
    const player = room.players.find((candidate) => candidate.id === seat.id), now = Date.now();
    if (!player || !CHEERS.includes(kind) || now - (this.cheered.get(seat.id) ?? 0) < 250) return;
    this.cheered.set(seat.id, now);
    const text = JSON.stringify({ t: "cheer", kind, name: player.name, playerId: player.id } satisfies ServerMessage);
    for (const ws of this.ctx.getWebSockets()) if (seatOf(ws)) trySend(ws, text);
  }

  // ---- Clock ---------------------------------------------------------------

  override async alarm(): Promise<void> {
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    if (this.ctx.getWebSockets().length === 0 && now - room.touchedAt > FORGET_AFTER_MS) {
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    const grace = room.phase === "question" ? GRACE_MS : 0;
    if (!room.paused && room.deadline !== null && now >= room.deadline + grace) this.advance(room);
    await this.settle();
  }

  /** After anything changes: check the host, save, tell everyone, set the next alarm. */
  private async settle() {
    const room = this.room;
    if (!room) return;
    const now = Date.now(), heard = this.witness(room);
    this.handOff(room, heard, now);
    const running = room.phase !== "lobby" && room.phase !== "podium";
    if (running && !room.paused && heard.size === 0) this.pause(room, "empty");
    if (!room.paused) this.maybeClose(room);
    await this.save();
    this.broadcast(room, heard);
    const times = heard.size > 0 ? [now + SWEEP_MS] : [room.touchedAt + FORGET_AFTER_MS + 1_000];
    if (!room.paused && room.deadline !== null) times.push(room.deadline + (room.phase === "question" ? GRACE_MS : 0));
    await this.ctx.storage.setAlarm(Math.max(now + 20, Math.min(...times)));
  }
  private save = () => this.ctx.storage.put("room", this.room);

  // ---- What each screen sees -----------------------------------------------

  private broadcast(room: Room, heard: Map<string, number>) {
    const shared = this.view(room, heard);
    for (const ws of this.ctx.getWebSockets()) {
      const seat = seatOf(ws);
      if (seat) trySend(ws, JSON.stringify({ t: "state", view: { ...shared, you: this.you(room, seat.id) } } satisfies ServerMessage));
    }
  }

  private you(room: Room, id: string): RoomView["you"] {
    const shown = room.phase === "reveal" || room.phase === "standings" || room.phase === "podium";
    return {
      id,
      isHost: room.hostId === id,
      isPlayer: room.players.some((player) => player.id === id),
      isCreator: room.creatorId === id,
      answer: room.answers[id]?.choice ?? null,
      wager: room.wagers[id] ?? null,
      result: shown ? room.results[id] ?? null : null,
    };
  }

  private view(room: Room, heard: Map<string, number>): Omit<RoomView, "you"> {
    const now = Date.now();
    const question = room.phase === "lobby" || room.phase === "countdown" ? null : this.current(room);
    const category = CATEGORIES.find(({ id }) => id === question?.categoryId);
    const open = room.phase === "question" || room.phase === "reveal" || room.phase === "standings" || room.phase === "podium";
    const shown = room.phase === "reveal" || room.phase === "standings" || room.phase === "podium";
    const seen = new Set(room.seen);
    const places = rankBy(room.players, (player) => player.score);
    const teamPlaces = rankBy(room.teams, (team) => team.score);
    const players = room.players.map((player, index): PlayerView => ({
      id: player.id,
      name: player.name,
      seat: player.seat,
      teamId: room.settings.mode === "teams" ? player.teamId : null,
      presence: this.presence(player, heard, now),
      isHost: player.id === room.hostId,
      score: player.score,
      streak: player.streak,
      bestStreak: player.bestStreak,
      correct: player.correct,
      rank: places[index]!,
      lastRank: player.lastRank,
      delta: shown ? player.delta : 0,
      locked: room.phase === "wager"
        ? room.wagers[player.id] !== undefined || player.score === 0
        : room.answers[player.id] !== undefined,
    }));
    const teams = room.settings.mode !== "teams" ? [] : room.teams.map((team, index): TeamView => {
      const members = players.filter((player) => player.teamId === team.id);
      const best = [...members].sort((a, b) => b.score - a.score)[0];
      return {
        id: team.id, name: team.name, hue: team.hue, score: team.score, rank: teamPlaces[index]!,
        lastRank: team.lastRank, delta: shown ? team.delta : 0,
        memberIds: members.map(({ id }) => id), mvpId: best && best.score > 0 ? best.id : null,
      };
    });
    const pickers = [0, 1, 2, 3].map((choice) => room.players.filter(({ id }) => room.answers[id]?.choice === choice).map(({ id }) => id));
    const pool = inPlay(room.settings.categories);
    const host = room.players.find((player) => player.id === room.hostId);
    return {
      code: room.code,
      phase: room.phase,
      now,
      phaseStartedAt: room.phaseStartedAt,
      deadline: room.paused ? null : room.deadline,
      paused: room.paused !== false,
      remaining: room.remaining,
      settings: room.settings,
      gameNumber: room.game,
      hostId: room.hostId,
      hostName: host?.name ?? null,
      hostIsTv: !host,
      screens: this.ctx.getWebSockets().filter((ws) => seatOf(ws)?.screen).length,
      players,
      teams,
      question: question && {
        id: question.id,
        number: room.index + 1,
        total: room.deck.length,
        isFinal: this.isFinal(room),
        categoryName: category?.name ?? "2026",
        icon: category?.icon ?? "",
        difficulty: question.difficulty,
        prompt: open ? question.prompt : "",
        choices: open ? room.choices.map((index) => question.choices[index]!) : [],
      },
      reveal: shown && question ? {
        answer: room.choices.indexOf(question.answerIndex),
        counts: pickers.map((ids) => ids.length),
        pickers,
        blurb: question.revealBlurb,
        source: question.sourceNote,
        month: question.month,
        fastestId: room.fastestId,
        fastestMs: room.fastestMs ?? null,
      } : null,
      answered: players.filter((player) => player.locked).length,
      expected: players.filter((player) => player.locked || player.presence === "present").length,
      freshTotal: BANK.filter(({ id }) => !seen.has(id)).length,
      freshSelected: pool.filter(({ id }) => !seen.has(id)).length,
      bankTotal: BANK.length,
      seenTotal: room.seen.length,
      categories: CATEGORIES.map((entry) => {
        const all = BANK.filter(({ categoryId }) => categoryId === entry.id);
        return { ...entry, total: all.length, fresh: all.filter(({ id }) => !seen.has(id)).length };
      }),
    };
  }

  private send = (ws: WebSocket, message: ServerMessage) => trySend(ws, JSON.stringify(message));
}

const seatOf = (ws: WebSocket) => ws.deserializeAttachment() as Seat | null;
function trySend(ws: WebSocket, text: string) {
  try { ws.send(text); } catch { /* closing; its own event cleans up */ }
}
function cleanTeamName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const parsed = normalizeDisplayName([...input].slice(0, TEAM_NAME_LENGTH).join(""));
  return parsed.ok ? parsed.value : null;
}
