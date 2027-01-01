import type { PlayerView, QuestionView, RoomView } from "../shared/protocol";

/** How strong the question is. */
export const POURS: Record<QuestionView["difficulty"], { label: string; level: number }> = {
  easy: { label: "Easy pour", level: 1 },
  medium: { label: "Half bottle", level: 2 },
  spicy: { label: "Vintage reserve", level: 3 },
};

const pick = (lines: readonly string[], n: number) => lines[n % lines.length]!;

const RIGHT = ["That’s a corker!", "Pop! Nailed it.", "Cheers to that!", "Smooth pour.", "Top shelf."];
const WRONG = ["Went flat.", "All foam, no fizz.", "That one’s corked.", "Down the drain."];
export const right = (n: number) => pick(RIGHT, n);
export const wrong = (n: number) => pick(WRONG, n);

/** What the phone says to someone on a run. */
export const runForYou = (streak: number) =>
  streak < 2 ? null
    : streak === 2 ? "Two in a row. It’s fizzing."
      : streak === 3 ? "Three straight. You’re bubbling over."
        : streak === 4 ? "Four straight. Somebody stop you."
          : `${streak} straight. Hide the good champagne.`;

/** What the TV says about the best run in the room. */
export const runForRoom = (name: string, streak: number) =>
  streak === 3 ? `${name} is bubbling over: three straight.`
    : streak === 4 ? `${name} has four straight. Somebody stop them.`
      : `${name} has ${streak} straight. Hide the good champagne.`;

const seconds = (ms: number) => `${(ms / 1_000).toFixed(1)} seconds`;
/** Credit for the quickest right answer, or sympathy when there wasn't one. */
export function firstPop(view: RoomView): { name: string | null; line: string } {
  const { fastestId, fastestMs, counts, answer } = view.reveal!;
  const name = view.players.find(({ id }) => id === fastestId)?.name ?? null;
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (!name) return { name, line: total === 0 ? "Nobody touched it." : "Stumped the whole room." };
  const time = fastestMs === null ? "" : ` in ${seconds(fastestMs)}`;
  if (view.players.length > 2 && counts[answer] === view.players.length) return { name, line: `popped it first${time}. Clean sweep: everybody got it.` };
  return { name, line: total > 1 && counts[answer] === 1 ? `popped it${time}. The only one who knew.` : `popped it first${time}.` };
}

const names = (players: PlayerView[]) => players.map(({ name }) => name).join(" and ");
/** Names the people everyone is waiting for, once it's few enough to heckle them. */
export function waitingOn(view: RoomView): string {
  const slow = view.players.filter(({ locked, presence, id }) => !locked && presence === "present" && id !== view.you.id);
  return slow.length === 0 ? "That’s everyone." : slow.length <= 2 ? `Waiting on ${names(slow)}.` : `Waiting on ${slow.length} more.`;
}

/** How long a round runs, and whether it finishes this side of midnight. */
export function roundLength(count: number, timer: number, now = new Date()) {
  const ready = 3, reveal = 11, standings = 6.5, countdown = 4, wager = 15;
  // Rooms close a question once everyone has answered, usually a little past halfway.
  const minutes = Math.max(1, Math.round((countdown + wager + count * (ready + timer * 0.6 + reveal + standings)) / 60));
  const end = new Date(now.getTime() + minutes * 60_000);
  const midnight = now.getMonth() === 11 && now.getDate() === 31 && end.getDate() !== 31;
  return { minutes, midnight, end: end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) };
}
