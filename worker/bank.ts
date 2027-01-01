import raw from "./generated/bank.json";

export interface Question {
  id: string;
  categoryId: string;
  difficulty: "easy" | "medium" | "spicy";
  month: string;
  prompt: string;
  choices: string[];
  answerIndex: number;
  revealBlurb: string;
  sourceNote: string;
}
export interface Category {
  id: string;
  name: string;
  icon: string;
  tagline: string;
}

export const BANK = (raw as unknown as { questions: Question[] }).questions;
export const CATEGORIES = (raw as unknown as { categories: Category[] }).categories;
export const BY_ID = new Map(BANK.map((question) => [question.id, question]));

export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const inPlay = (categories: readonly string[]) =>
  categories.length === 0 ? BANK : BANK.filter((question) => categories.includes(question.categoryId));

const WEIGHT = { easy: 0, medium: 1, spicy: 2 } as const;

/**
 * Deal a game nobody in this room has seen. Categories take turns, easier
 * questions come first and the hardest one waits for the Final Countdown.
 */
export function dealGame(categories: readonly string[], seen: ReadonlySet<string>, count: number): string[] {
  const piles = new Map<string, Question[]>();
  for (const question of shuffle(inPlay(categories).filter(({ id }) => !seen.has(id)))) {
    const pile = piles.get(question.categoryId);
    if (pile) pile.push(question);
    else piles.set(question.categoryId, [question]);
  }
  const dealt: Question[] = [];
  let turn = shuffle([...piles.values()]);
  while (dealt.length < count && turn.length > 0) {
    for (const pile of turn) if (dealt.length < count) dealt.push(pile.pop()!);
    turn = turn.filter((pile) => pile.length > 0);
  }
  // A gentle ramp, not a strict sort: a little luck keeps the order lively.
  return dealt
    .map((question) => ({ question, at: WEIGHT[question.difficulty] + Math.random() * 1.4 }))
    .sort((a, b) => a.at - b.at)
    .map(({ question }) => question.id);
}

/** Packs tend to favour one slot. Deal the choices too, unless their order carries meaning. */
export function dealChoices(question: Question): number[] {
  const order = question.choices.map((_, index) => index);
  const fixed = question.choices.some((choice) => /\b(above|both|neither|these)\b/i.test(choice));
  const numeric = question.choices.every((choice) => /^[^a-z]*\d[\d,.\s]*[^\d]*$/i.test(choice));
  return fixed || numeric ? order : shuffle(order);
}
