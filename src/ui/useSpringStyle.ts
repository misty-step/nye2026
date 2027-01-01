import { cancelSpringTask, runSprings, snapSpring, springFromRatio, stepSpring } from "@misty-step/manaburn";
import { useLayoutEffect, useRef } from "react";
import { useMedia } from "../kit";

/** Retarget a living spring, not a new animation from the previous endpoint.
 * Only its own CSS variable changes; React and the kit's press can work alongside it. */
export function useSpringStyle<T extends HTMLElement | SVGElement>(
  property: string, target: number,
  { from = target, stiffness = 225, damping = .76, delay = 0 } = {},
) {
  const ref = useRef<T>(null);
  const state = useRef(springFromRatio(stiffness, damping, from));
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  useLayoutEffect(() => {
    const spring = state.current, node = ref.current!;
    const paint = () => node.style.setProperty(property, String(spring.x));
    if (reduced) snapSpring(spring, target);
    paint();
    if (spring.t === target && spring.x === target && !spring.v) return;
    spring.t = target;
    const run = (dt: number) => {
      const done = stepSpring(spring, dt);
      if (done) snapSpring(spring, target);
      paint();
      return done;
    };
    const timer = delay ? window.setTimeout(() => runSprings(run), delay) : undefined;
    if (!delay) runSprings(run);
    return () => { clearTimeout(timer); cancelSpringTask(run); };
  }, [target, reduced, delay, property]);
  return ref;
}
