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
  lock() {
    play("tap", { i: 5, v: .88, pan: -.14 });
    later(48, () => play("tap", { i: 8, v: .68, pan: .14 }));
  },
  pop() {
    play("settle", { v: 1.2, semis: -4 });
    later(70, () => play("tap", { i: 10, v: 1.1 }));
    later(140, () => play("confirm", { v: .82 }));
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

// One detent per completed touch (not a swipe, scroll or cancelled press).
document.addEventListener("click", event => {
  if (event.pointerType === "touch" && event.target instanceof Element && event.target.closest("button:enabled")) navigator.vibrate?.(12);
}, { capture: true });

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
