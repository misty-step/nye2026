/** The rules of a round, as plain functions. */
export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;
const STREAK_STEP = 0.1;
const STREAK_CAP = 0.5;

/** x1 for the first right answer, then +10% for each in a row, up to x1.5. */
export const streakMultiplier = (streak: number) =>
  1 + Math.min(STREAK_CAP, Math.max(0, streak - 1) * STREAK_STEP);

export function scoreAnswer(input: {
  correct: boolean;
  /** Share of the clock still left when the answer locked, 0 to 1. */
  timeLeft: number;
  /** Right answers in a row, counting this one. */
  streak: number;
  wager: number;
}) {
  if (!input.correct) {
    return { base: 0, speed: 0, streakBonus: 0, wager: -input.wager, delta: -input.wager };
  }
  const base = BASE_POINTS;
  const speed = Math.round((SPEED_POINTS * Math.min(1, Math.max(0, input.timeLeft))) / 10) * 10;
  const streakBonus = Math.round(((base + speed) * (streakMultiplier(input.streak) - 1)) / 10) * 10;
  return { base, speed, streakBonus, wager: input.wager, delta: base + speed + streakBonus + input.wager };
}

/** Equal scores share a place, and the next place skips. */
export function rankBy<T>(rows: readonly T[], score: (row: T) => number): number[] {
  return rows.map((row) => 1 + rows.filter((other) => score(other) > score(row)).length);
}
