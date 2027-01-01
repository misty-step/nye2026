import {
  allocateSeat,
  classifyPresence,
  isHostStale,
  normalizeDisplayName,
  selectNextHost,
} from "@parlor/core";
import packs from "./bank.json";
import { contestants, presets, selected, type Action, type Player, type Table, type View } from "../src/game";

const bank = packs.flatMap((pack) => pack.questions.map((q) => ({ ...q, category: pack.categoryName })));
const categories = [...new Map(packs.map((p) => [p.categoryId, p.categoryName]))];
const byId = new Map(bank.map((q) => [q.id, q]));
type Member = Player & { joinedAt: number; lastSeenAt: number; pick?: number; at?: number; stake?: number };
export type Room = Omit<Table, "players"> & {
  players: Member[];
  seenQuestionIds: string[];
  deck: string[];
  expires: number;
};
export class RuleError extends Error {}
function requireRule(value: unknown, message = "That move is no longer available."): asserts value {
  if (!value) throw new RuleError(message);
}
export function fresh(code: string): Room {
  return {
    code,
    players: [],
    host: "",
    phase: "lobby",
    turn: 0,
    round: 0,
    deadline: 0,
    teams: presets.slice(0, 2),
    settings: { teams: false, seconds: 25, count: 10, categories: [] },
    deck: [],
    seenQuestionIds: [],
    expires: Date.now() + 86400000,
  };
}
function validName(value: unknown, names: string[]) {
  const parsed = normalizeDisplayName(value);
  requireRule(
    parsed.ok && parsed.value.length <= 16 && !/[\p{Cc}\p{Cf}]/u.test(parsed.value),
    "Use a name with 1–16 characters.",
  );
  requireRule(
    !names.some((n) => n.toLowerCase() === parsed.value.toLowerCase()),
    "That name’s taken. Try another!",
  );
  return parsed.value;
}
export function join(r: Room, playerId: string, input: { name?: unknown; tv?: unknown }) {
  requireRule(r.phase === "lobby", "A game is in progress. Join when the host reopens the lobby.");
  const seat = allocateSeat(r.players.map((p) => p.seatIndex));
  requireRule(seat.ok, "Party full! All 12 seats are taken.");
  const tv = !r.host && input.tv === true;
  const name = validName(
    tv ? "Party TV" : input.name,
    r.players.map((p) => p.name),
  );
  const counts = r.teams.map((_, i) => contestants(r).filter((p) => p.team === i).length);
  const team = counts.indexOf(Math.min(...counts));
  r.players.push({
    playerId,
    seatIndex: seat.value,
    name,
    tv,
    team,
    online: true,
    score: 0,
    delta: 0,
    streak: 0,
    joinedAt: Date.now(),
    lastSeenAt: Date.now(),
    locked: false,
  });
  if (!r.host) r.host = playerId;
}
const policy = { heartbeatMs: 14000, hostStaleMs: 19000 };
export function tick(r: Room, now: number) {
  for (const p of r.players) p.online = classifyPresence(p, now, policy) === "present";
  const host = r.players.find((p) => p.playerId === r.host);
  if (!host || isHostStale(host, now, policy)) {
    const next = selectNextHost({ members: r.players.filter((p) => p.online), now, policy });
    if (next.ok) r.host = next.value.playerId;
  }
  if (r.deadline && now >= r.deadline) advance(r, now);
}
function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function balance(r: Room) {
  shuffle(contestants(r)).forEach((p, i) => (p.team = i % r.teams.length));
}
function go(r: Room, phase: Room["phase"], deadline = 0) {
  r.phase = phase;
  r.deadline = deadline;
  r.turn++;
  for (const p of r.players) p.locked = false;
}
function ask(r: Room, now: number) {
  const id = r.deck[r.round - 1];
  requireRule(byId.has(id), "Question unavailable. Return to the lobby.");
  r.seenQuestionIds.push(id);
  go(r, "question", now + r.settings.seconds * 1000);
}
function advance(r: Room, now: number) {
  switch (r.phase) {
    case "wager":
      return ask(r, now);
    case "question": {
      const q = byId.get(r.deck[r.round - 1])!;
      for (const p of r.players) {
        if (p.tv) continue;
        const hit = p.pick === q.answerIndex;
        const speed = Math.max(0, Math.min(1, (r.deadline - (p.at ?? now)) / (r.settings.seconds * 1000)));
        const multiplier = 1 + Math.min(p.streak, 5) * 0.1;
        p.delta = hit ? Math.round((500 + 500 * speed) * multiplier) + (p.stake ?? 0) : -(p.stake ?? 0);
        p.streak = hit ? p.streak + 1 : 0;
        p.score += p.delta;
      }
      return go(r, "reveal");
    }
    case "reveal":
      return go(r, r.round === r.deck.length ? "podium" : "scores");
    case "scores":
      r.round++;
      for (const p of r.players) {
        delete p.pick;
        delete p.at;
        delete p.stake;
      }
      if (r.round === r.deck.length) return go(r, "wager", now + 25000);
      return ask(r, now);
    default:
      throw new RuleError("Waiting for a new game.");
  }
}
function remaining(r: Room) {
  const seen = new Set(r.seenQuestionIds);
  return bank.filter((q) => !seen.has(q.id));
}
export function act(r: Room, p: Member, a: Action, now: number) {
  const host = p.playerId === r.host;
  const lobby = r.phase === "lobby";
  switch (a.type) {
    case "vote":
    case "bet": {
      requireRule(!p.tv && !p.locked && Number.isInteger(a.value) && a.value >= 0);
      if (a.type === "vote") {
        requireRule(r.phase === "question" && a.value < 4);
        p.pick = a.value;
        p.at = now;
      } else {
        requireRule(r.phase === "wager" && a.value <= 100);
        p.stake = Math.round((p.score * a.value) / 100);
      }
      p.locked = true;
      if (contestants(r).every((player) => player.locked)) advance(r, now);
      return;
    }
    case "leave":
      p.lastSeenAt = 0;
      if (lobby) r.players = r.players.filter((other) => other !== p);
      tick(r, now);
      if (!r.players.length) r.expires = now;
      return;
    case "team": {
      requireRule(lobby && r.settings.teams && Number.isInteger(a.team) && a.team >= 0);
      if (a.name !== undefined) {
        const adding = a.team === r.teams.length;
        requireRule(
          (adding && !p.tv && r.teams.length < 6) ||
            (!adding && a.team < r.teams.length && (host || (!p.tv && a.team === p.team))),
        );
        r.teams[a.team] = validName(
          a.name,
          r.teams.filter((_, i) => i !== a.team),
        );
        if (adding) p.team = a.team;
      } else {
        requireRule(!p.tv && a.team < r.teams.length);
        p.team = a.team;
      }
      return;
    }
  }
  requireRule(host, "Only the host can do this.");
  switch (a.type) {
    case "remove": {
      const target = r.players.find((member) => member.playerId === a.id);
      requireRule(lobby && target && !target.online && target !== p);
      r.players = r.players.filter((member) => member !== target);
      return;
    }
    case "tv":
      requireRule(lobby);
      p.tv = !p.tv;
      return;
    case "settings": {
      const { teams, count, seconds, categories: ids } = a.settings;
      requireRule(
        lobby &&
          typeof teams === "boolean" &&
          [10, 15, 20].includes(count) &&
          [15, 25, 40].includes(seconds) &&
          Array.isArray(ids) &&
          ids.every((id) => categories.some(([k]) => k === id)),
      );
      r.settings = { teams, count, seconds, categories: [...new Set(ids)] };
      return;
    }
    case "balance":
      requireRule(lobby);
      balance(r);
      return;
    case "start": {
      requireRule(lobby || r.phase === "podium");
      if (a.shuffle) balance(r);
      const people = contestants(r);
      requireRule(
        people.some((p) => p.online),
        "Waiting for a player to join.",
      );
      requireRule(
        !r.settings.teams || new Set(people.map((p) => p.team)).size >= 2,
        "Join at least two teams or try Auto-Balance.",
      );
      const pool = shuffle(remaining(r).filter((q) => selected(r.settings, q.categoryId)));
      requireRule(
        pool.length >= r.settings.count,
        "Not enough fresh questions. Try a bigger mix or a shorter game.",
      );
      const deck = pool.slice(0, r.settings.count);
      const spicy = pool.find((q) => q.difficulty === "spicy");
      if (spicy) {
        const i = deck.indexOf(spicy);
        if (i >= 0) deck[i] = deck.at(-1)!;
        deck[deck.length - 1] = spicy;
      }
      r.deck = deck.map((q) => q.id);
      for (const player of r.players) {
        player.score = player.streak = player.delta = 0;
        delete player.pick;
        delete player.at;
        delete player.stake;
      }
      r.round = 1;
      return ask(r, now);
    }
    case "lobby":
      r.round = 0;
      r.deck = [];
      return go(r, "lobby");
    case "next":
      return advance(r, now);
    default:
      throw new RuleError("Unknown action.");
  }
}
// Build a per-seat projection: no bets, other players' choices or answer key before reveal.
export function project(r: Room, me: Member): View {
  const { players, deck, seenQuestionIds, expires, ...table } = r;
  const q = byId.get(deck[r.round - 1]);
  const pool = remaining(r);
  return {
    ...table,
    now: Date.now(),
    you: me.playerId,
    players: players.map(({ pick, at, stake, lastSeenAt, joinedAt, ...publicPlayer }) => publicPlayer),
    categories: categories.map(([id, name]) => ({
      id,
      name,
      remaining: pool.filter((q) => q.categoryId === id).length,
    })),
    pick: me.pick,
    stake: me.stake,
    question:
      q && r.phase !== "wager"
        ? { id: q.id, prompt: q.prompt, category: q.category, choices: q.choices }
        : undefined,
    result:
      q && r.phase === "reveal"
        ? {
            answer: q.answerIndex,
            blurb: q.revealBlurb,
            votes: q.choices.map((_, i) => players.filter((p) => p.pick === i).length),
          }
        : undefined,
  };
}
