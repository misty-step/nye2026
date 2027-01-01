export type Phase = "lobby" | "question" | "reveal" | "scores" | "wager" | "podium";
export type Settings = { teams: boolean; categories: string[]; count: number; seconds: number };
export type Player = {
  playerId: string;
  seatIndex: number;
  name: string;
  team: number;
  tv: boolean;
  online: boolean;
  score: number;
  delta: number;
  streak: number;
  locked: boolean;
};
export type Category = { id: string; name: string; remaining: number };
export type Question = { id: string; prompt: string; choices: string[]; category: string };
export type Table = {
  code: string;
  phase: Phase;
  turn: number;
  round: number;
  deadline: number;
  host: string;
  settings: Settings;
  teams: string[];
  players: Player[];
};
export type View = Table & {
  now: number;
  you: string;
  categories: Category[];
  pick?: number;
  stake?: number;
  question?: Question;
  result?: { answer: number; blurb: string; votes: number[] };
};
export type Action =
  | { type: "settings"; settings: Settings }
  | { type: "team"; team: number; name?: string }
  | { type: "remove"; id: string }
  | { type: "start"; shuffle?: boolean }
  | { type: "vote" | "bet"; value: number }
  | { type: "balance" | "lobby" | "next" | "heartbeat" | "leave" | "tv" };
export const presets = [
  "Midnight Owls",
  "Disco Stars",
  "Bubble Crew",
  "Firecrackers",
  "Party Poppers",
  "Time Travelers",
];
export const contestants = (table: Table) => table.players.filter((p) => !p.tv);
export const selected = (s: Settings, id: string) => !s.categories.length || s.categories.includes(id);
export function standings(t: Table, teams = t.settings.teams) {
  const all = contestants(t);
  const groups = teams
    ? t.teams.map((_, i) => all.filter((p) => p.team === i)).filter((g) => g.length)
    : all.map((p) => [p]);
  const rows = groups.map((members) => {
    const first = members[0];
    const average = (previous: boolean) =>
      Math.round(members.reduce((n, p) => n + p.score - (previous ? p.delta : 0), 0) / members.length);
    return {
      members,
      name: teams ? t.teams[first.team] : first.name,
      index: teams ? first.team : first.seatIndex,
      score: average(false),
      prev: average(true),
    };
  });
  return rows
    .sort((a, b) => b.score - a.score)
    .map((row) => ({
      ...row,
      rank: 1 + rows.filter((r) => r.score > row.score).length,
      shift: rows.filter((r) => r.prev > row.prev).length - rows.filter((r) => r.score > row.score).length,
    }));
}
