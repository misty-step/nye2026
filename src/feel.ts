import { cancelSpringTask, runSprings, snapSpring, springFromRatio, stagger, stepSpring, tuneSpring, type Spring } from "@misty-step/manaburn";
import { useLayoutEffect, useRef, type DependencyList, type RefObject } from "react";
import { quiet } from "./kit";

/** A tap you can feel. Browsers refuse (and complain) until someone has touched the page. */
export const haptic = (pattern: number | number[] = 12) => {
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(pattern);
};

/* ---- Press ------------------------------------------------------------------
   Anything marked data-press sinks under the finger on one Manaburn spring and
   is caught, not restarted, when the next touch lands early. CSS reads --press
   (0 up, 1 down) and decides what sinking looks like for that piece. */
interface Press { depth: Spring; run: (dt: number) => boolean }
const presses = new WeakMap<HTMLElement, Press>();
function pressTo(node: HTMLElement, target: number) {
  let press = presses.get(node);
  if (!press) {
    const depth = springFromRatio(900, 1, 0);
    press = {
      depth,
      run(dt) {
        const rest = stepSpring(depth, dt);
        if (rest) snapSpring(depth, depth.t);
        if (rest && !depth.t) node.style.removeProperty("--press");
        else node.style.setProperty("--press", depth.x.toFixed(3));
        return rest;
      },
    };
    presses.set(node, press);
  }
  // Down is a firm stop. Up is the detent: quick, with one small overshoot.
  if (target) tuneSpring(press.depth, 1_500, 0.9);
  else tuneSpring(press.depth, 520, 0.42);
  press.depth.t = target;
  runSprings(press.run);
}
/** Listens once for the whole page, so new pieces feel right the moment they appear. */
export function mountFeel() {
  const life = new AbortController(), { signal } = life;
  let held: HTMLElement | null = null;
  const find = (target: EventTarget | null) => {
    const node = (target as Element | null)?.closest?.<HTMLElement>("[data-press]") ?? null;
    return node && !(node as HTMLButtonElement).disabled ? node : null;
  };
  const release = () => { if (held) pressTo(held, 0); held = null; };
  document.addEventListener("pointerdown", (event) => {
    if (event.button || quiet()) return;
    release();
    // A tool inside a card answers for itself.
    if ((event.target as Element).closest?.("button")?.matches(".tool")) return;
    held = find(event.target);
    if (held) pressTo(held, 1);
  }, { signal, passive: true });
  for (const type of ["pointerup", "pointercancel", "blur"] as const) window.addEventListener(type, release, { signal, passive: true });
  document.addEventListener("keydown", (event) => {
    if (event.repeat || quiet() || (event.key !== " " && event.key !== "Enter")) return;
    const node = find(event.target);
    if (node) { pressTo(node, 1); window.setTimeout(() => pressTo(node, 0), 90); }
  }, { signal });
  // Capture, so a button with a buzz of its own still gets the last word.
  document.addEventListener("click", (event) => {
    if ((event.target as Element).closest?.("button, .mb-switch")) haptic();
  }, { signal, capture: true });
  return () => life.abort();
}

/* ---- Shuffle ----------------------------------------------------------------
   Pieces keep their identity as they change teams: each [data-piece] travels from
   wherever it is on screen right now, at the speed it already has. */
interface Piece { node: HTMLElement; left: number; top: number; x: Spring; y: Spring }
function spot(node: HTMLElement, root: HTMLElement) {
  let left = 0, top = 0;
  for (let at: HTMLElement | null = node; at && at !== root; at = at.offsetParent as HTMLElement | null) { left += at.offsetLeft; top += at.offsetTop; }
  return { left, top };
}
export function useShuffle(root: RefObject<HTMLElement | null>) {
  const pieces = useRef(new Map<string, Piece>());
  const run = useRef((dt: number) => {
    let still = true;
    for (const { node, x, y } of pieces.current.values()) {
      if (x.x === 0 && y.x === 0 && x.v === 0 && y.v === 0) continue;
      const rest = [stepSpring(x, dt), stepSpring(y, dt)].every(Boolean);
      // It flies over every card, so the card it landed in comes forward with it.
      const layers = [node, node.closest<HTMLElement>(".team")];
      if (rest) { snapSpring(x, 0); snapSpring(y, 0); node.style.removeProperty("transform"); for (const layer of layers) layer?.style.removeProperty("z-index"); }
      else { node.style.transform = `translate(${x.x.toFixed(1)}px, ${y.x.toFixed(1)}px)`; for (const layer of layers) if (layer) layer.style.zIndex = "3"; still = false; }
    }
    return still;
  });
  useLayoutEffect(() => {
    const seen = new Set<string>(), fresh: HTMLElement[] = [];
    let moved = false;
    for (const node of root.current?.querySelectorAll<HTMLElement>("[data-piece]") ?? []) {
      const id = node.dataset.piece!, at = spot(node, root.current!), piece = pieces.current.get(id);
      seen.add(id);
      if (!piece) {
        fresh.push(node);
        pieces.current.set(id, { node, ...at, x: springFromRatio(210, 0.72, 0), y: springFromRatio(210, 0.72, 0) });
        continue;
      }
      const dx = piece.left - at.left, dy = piece.top - at.top;
      if (!quiet() && (dx || dy)) { piece.x.x += dx; piece.y.x += dy; moved = true; }
      Object.assign(piece, { node, ...at });
      if (moved) node.style.transform = `translate(${piece.x.x.toFixed(1)}px, ${piece.y.x.toFixed(1)}px)`;
    }
    for (const id of pieces.current.keys()) if (!seen.has(id)) pieces.current.delete(id);
    if (fresh.length) stagger(fresh, { gap: Math.min(45, 400 / fresh.length), distance: 18 });
    if (moved) runSprings(run.current);
  });
  useLayoutEffect(() => { const task = run.current; return () => cancelSpringTask(task); }, []);
}

/* ---- Fit --------------------------------------------------------------------
   Questions run from 30 characters to 163. Each is set as large as its space
   allows, and never clipped. */
export function useFit<T extends HTMLElement>(deps: DependencyList) {
  const text = useRef<T>(null);
  useLayoutEffect(() => {
    const node = text.current, box = node?.parentElement;
    if (!node || !box) return;
    const fit = () => {
      node.style.removeProperty("font-size");
      let size = parseFloat(getComputedStyle(node).fontSize);
      const floor = size * 0.5;
      while (size > floor && (node.offsetHeight > box.clientHeight + 1 || node.scrollWidth > box.clientWidth + 1)) node.style.fontSize = `${(size *= 0.965).toFixed(2)}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    void document.fonts.ready.then(fit);
    return () => watch.disconnect();
  }, deps);
  return text;
}

