/** Everything that crosses the wire between a phone, the TV and the room. */

export const MAX_PLAYERS = 24;
export const MAX_TEAMS = 6;
export const NAME_LENGTH = 16;
export const TEAM_NAME_LENGTH = 24;

export const QUESTION_COUNTS = [10, 15, 20] as const;
export const TIMERS = {
  blitz: { label: "Blitz", seconds: 15 },
  classic: { label: "Classic", seconds: 25 },
  chill: { label: "Chill", seconds: 40 },
} as const;
export type TimerPreset = keyof typeof TIMERS;

/** The first four are poured for every Team Play lobby; the rest name new teams. */
export const TEAM_PRESETS = [
  "Midnight Toast",
  "Champagne Supernova",
  "Confetti Chaos",
  "Ball Drop",
  "Sparkler Society",
  "Resolution Breakers",
  "Auld Lang Crew",
  "Kiss Me at Twelve",
] as const;

export const CHEERS = ["clink", "confetti", "fire", "gasp"] as const;
export type Cheer = (typeof CHEERS)[number];
export const CHEER_FACES: Record<Cheer, { face: string; label: string }> = {
  clink: { face: "🥂", label: "Clink glasses" },
  confetti: { face: "🎉", label: "Throw confetti" },
  fire: { face: "🔥", label: "Call it hot" },
  gasp: { face: "😱", label: "Gasp" },
};

export type Mode = "solo" | "teams";
export type Phase =
  | "lobby"
  | "countdown"
  | "ready"
  | "wager"
  | "question"
  | "reveal"
  | "standings"
  | "podium";
export type Presence = "present" | "away" | "stale";

export interface Settings {
  mode: Mode;
  count: (typeof QUESTION_COUNTS)[number];
  timer: TimerPreset;
  /** Empty means the All 2026 Mix. */
  categories: string[];
}

export interface CategoryView {
  id: string;
  name: string;
  icon: string;
  tagline: string;
  total: number;
  fresh: number;
}

export interface PlayerView {
  id: string;
  name: string;
  seat: number;
  teamId: string | null;
  presence: Presence;
  isHost: boolean;
  score: number;
  streak: number;
  bestStreak: number;
  correct: number;
  rank: number;
  /** Rank before the latest question, for the climb. */
  lastRank: number;
  /** Points the latest question moved. Hidden until the reveal. */
  delta: number;
  /** Locked an answer (or a wager) in the current step. */
  locked: boolean;
}

export interface TeamView {
  id: string;
  name: string;
  hue: number;
  score: number;
  rank: number;
  lastRank: number;
  delta: number;
  memberIds: string[];
  mvpId: string | null;
}

export interface QuestionView {
  id: string;
  number: number;
  total: number;
  isFinal: boolean;
  categoryName: string;
  icon: string;
  difficulty: "easy" | "medium" | "spicy";
  /** Empty until the cork starts to move, so nobody reads ahead. */
  prompt: string;
  choices: string[];
}

export interface RevealView {
  answer: number;
  counts: number[];
  /** Player ids behind each choice. */
  pickers: string[][];
  blurb: string;
  source: string;
  month: string;
  fastestId: string | null;
  /** How long the quickest right answer took. */
  fastestMs: number | null;
}

export interface YouView {
  id: string;
  isHost: boolean;
  isPlayer: boolean;
  /** You opened this room, so you may take hosting back. */
  isCreator: boolean;
  answer: number | null;
  wager: number | null;
  result: {
    correct: boolean;
    answered: boolean;
    base: number;
    speed: number;
    streakBonus: number;
    wager: number;
    delta: number;
  } | null;
}

export interface RoomView {
  code: string;
  phase: Phase;
  /** Server clock when this was sent, so countdowns agree across devices. */
  now: number;
  phaseStartedAt: number;
  deadline: number | null;
  paused: boolean;
  /** Milliseconds left when paused. */
  remaining: number | null;
  settings: Settings;
  gameNumber: number;
  hostId: string;
  hostName: string | null;
  hostIsTv: boolean;
  screens: number;
  players: PlayerView[];
  teams: TeamView[];
  question: QuestionView | null;
  reveal: RevealView | null;
  answered: number;
  expected: number;
  freshTotal: number;
  freshSelected: number;
  bankTotal: number;
  seenTotal: number;
  categories: CategoryView[];
  you: YouView;
}

export type ClientMessage =
  | { t: "hello"; token: string; screen: boolean; name?: string }
  | { t: "join"; name: string }
  | { t: "rename"; name: string }
  | { t: "stand" }
  | { t: "settings"; patch: Partial<Settings> }
  | { t: "team.create"; name?: string }
  | { t: "team.join"; id: string }
  | { t: "team.rename"; id: string; name: string }
  | { t: "team.remove"; id: string }
  | { t: "team.balance" }
  | { t: "start" }
  | { t: "answer"; question: string; choice: number }
  | { t: "wager"; question: string; percent: number }
  /** `step` is the phaseStartedAt being skipped, so a late or double tap does nothing. */
  | { t: "next"; step: number }
  | { t: "pause"; paused: boolean }
  | { t: "again"; remix: boolean }
  | { t: "lobby" }
  | { t: "host"; id: string }
  | { t: "reclaim" }
  | { t: "remove"; id: string }
  | { t: "leave" }
  | { t: "refill" }
  | { t: "cheer"; kind: Cheer };

export type ServerMessage =
  | { t: "state"; view: RoomView }
  | { t: "cheer"; kind: Cheer; name: string; playerId: string }
  | { t: "error"; code: string; message: string; fatal?: boolean };
