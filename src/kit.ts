import { mountKit, type Moment } from "@misty-step/manaburn";
import { useEffect, useState, useSyncExternalStore } from "react";

/** One Manaburn kit for the page. A party game starts with its sound on. */
export const { theme, sound } = mountKit({ sound: { kind: "game", key: "corker" } });

export const useTheme = () => useSyncExternalStore(theme.subscribe, () => theme.resolved);

export const play = (moment: Moment, options?: Parameters<typeof sound.play>[1]) => sound.play(moment, options);

const later = (ms: number, run: () => void) => window.setTimeout(run, ms);
/** Corker's own cues, all played on Manaburn's five-note key. */
export const cue = {
  /** Notes climb as the pressure does. */
  tick: (secondsLeft: number) => play("tap", { i: 8 - Math.min(5, secondsLeft), v: 0.9 }),
  lock: () => play("confirm", { v: 1.1 }),
  /** Two rims touch: a bright pair of notes, a hair apart. Each one in a row rings a step higher. */
  clink(step = 0) {
    play("tap", { i: 9 + (step % 6), v: 0.6, pan: -0.3 });
    later(34, () => play("tap", { i: 12 + (step % 6), v: 0.42, pan: 0.3 }));
  },
  /** A cork landing on the table, for someone walking in. */
  arrive: (step = 0) => { play("settle", { v: 0.8 }); later(60, () => play("tap", { i: 5 + (step % 6), v: 0.6 })); },
  /** Drumroll: quiet and slow, then neither. Fills `ms`. */
  roll(ms: number) {
    for (let n = 0; n < 16; n++) later(ms * (1 - (1 - n / 16) ** 1.7), () => play("settle", { v: 0.35 + n * 0.05 }));
  },
  pop() {
    play("settle", { v: 1.2, semis: -5 });
    later(70, () => play("tap", { i: 10, v: 1.1 }));
    later(150, () => play("chime", { v: 1.1 }));
    pour(1_100);
  },
  right: () => play("chime"),
  wrong: () => play("error", { v: 0.8 }),
  climb: (step: number) => play("tap", { i: step, v: 0.7 }),
  fanfare() {
    [0, 2, 4, 5, 7, 9, 10].forEach((i, n) => later(n * 95, () => play("tap", { i, v: 1.1 })));
    later(720, () => play("chime", { v: 1.2 }));
    later(1_350, () => play("chime", { v: 1, semis: 5 }));
  },
};
/** Champagne going into four glasses. */
function pour(ms: number) {
  const from = performance.now();
  const step = () => {
    const at = (performance.now() - from) / ms;
    if (at >= 1) return;
    sound.flow(0.7 * (1 - at * 0.6), { tone: 0.25 + at * 0.6 });
    requestAnimationFrame(step);
  };
  step();
}

export const quiet = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query), update = () => setMatch(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return match;
}
