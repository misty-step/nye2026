import { useEffect, useId, useRef } from "react";
import { cue, quiet } from "../kit";
import { useSpringStyle } from "./useSpringStyle";
import { roomNow } from "../useRoom";

export interface Clock {
  start: number;
  deadline: number | null;
  /** Milliseconds left, while paused. */
  held: number | null;
}
/** Calls back every frame with the share of time left and the seconds to show. */
export function useClock(clock: Clock, onFrame: (left: number, seconds: number) => void, sound = false) {
  const frame = useRef(onFrame);
  useEffect(() => { frame.current = onFrame; });
  const { start, deadline, held } = clock;
  useEffect(() => {
    let raf = 0, spoken = -1;
    const tick = () => {
      const ms = held ?? (deadline === null ? 0 : Math.max(0, deadline - roomNow()));
      const total = deadline === null ? Math.max(1, held ?? 1) : Math.max(1, deadline - start);
      const seconds = Math.ceil(ms / 1_000);
      frame.current(Math.min(1, ms / total), seconds);
      if (sound && held === null && seconds !== spoken && seconds > 0 && seconds <= 5) cue.tick(seconds);
      spoken = seconds;
      if (held === null && deadline !== null) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [start, deadline, held, sound]);
}

/** Sixty ticks that go dark one by one on the way to midnight. */
function Ticks({ cx, cy, r, mask }: { cx: number; cy: number; r: number; mask: string }) {
  const marks = Array.from({ length: 60 }, (_, i) => {
    const angle = (i / 60) * Math.PI * 2, long = i % 5 === 0, sin = Math.sin(angle), cos = -Math.cos(angle);
    const inner = r - (long ? 11 : 6);
    return `M${(cx + sin * inner).toFixed(1)} ${(cy + cos * inner).toFixed(1)}L${(cx + sin * r).toFixed(1)} ${(cy + cos * r).toFixed(1)}`;
  }).join("");
  return (
    <>
      <path d={marks} className="tick tick-off" />
      <path d={marks} className="tick tick-on" mask={`url(#${mask})`} />
    </>
  );
}

/**
 * The timer. Pressure climbs as the clock runs: the cork creeps up, then
 * trembles, and the dial on the label counts to midnight.
 */
export function Bottle({ clock, popped = false, label }: { clock: Clock; popped?: boolean; label: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, ""), cork = useRef<SVGGElement>(null);
  const sweep = useRef<SVGCircleElement>(null), number = useRef<SVGTextElement>(null), root = useRef<SVGSVGElement>(null);
  useClock(popped ? { ...clock, deadline: null } : clock, (left, seconds) => {
    sweep.current?.setAttribute("stroke-dasharray", `${popped ? 1 : left} 2`);
    if (number.current) number.current.textContent = popped ? "26" : String(seconds);
    root.current?.toggleAttribute("data-urgent", !popped && seconds <= 5);
    if (popped) return;
    const still = quiet(), at = performance.now();
    const jitter = still || seconds > 5 || clock.held !== null ? 0 : .55 + (5 - seconds) * .44;
    const lift = still ? 0 : (1 - left) * 24;
    cork.current?.setAttribute("transform", `translate(${(Math.sin(at / 45) * jitter).toFixed(2)} ${(-lift + Math.cos(at / 33) * jitter * .55).toFixed(2)}) rotate(${(Math.sin(at / 51) * jitter).toFixed(2)} 100 90)`);
  }, !popped);
  return (
    <svg ref={root} viewBox="0 0 200 640" className="bottle" data-popped={popped || undefined} role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="1">
          <stop offset="0" className="glass-edge" /><stop offset=".22" className="glass-glow" />
          <stop offset=".5" className="glass-body" /><stop offset="1" className="glass-edge" />
        </linearGradient>
        <linearGradient id={`${id}gold`}>
          <stop stopColor="var(--cork-dark)" /><stop offset=".18" stopColor="var(--cap-a)" />
          <stop offset=".32" stopColor="var(--foam)" /><stop offset=".58" stopColor="var(--cap-a)" />
          <stop offset="1" stopColor="var(--cork-dark)" />
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="640">
          <circle ref={sweep} cx="100" cy="468" r="56" pathLength="1" strokeDasharray="1 2" transform="rotate(-90 100 468)" fill="none" stroke="white" strokeWidth="30" />
        </mask>
      </defs>
      {!popped && (
        <g ref={cork}>
          <path className="cork" d="M70 74c0-22 12-32 30-32s30 10 30 32c0 12-8 15-9 23l-1 58H80l-1-58c-1-8-9-11-9-23Z" />
          <path className="cork-mark" d="M82 78h5M108 66h6M95 92h7M112 108h4M86 116h5" />
          <path className="cork-wire" d="M73 62 82 154M127 62l-9 92M100 44v110" />
          <ellipse className="cork-cap" cx="100" cy="44" rx="27" ry="8" />
        </g>
      )}
      <path className="glass" fill={`url(#${id}g)`} d="M72 128h56v98c0 52 56 64 56 130v252q0 24-24 24H40q-24 0-24-24V356c0-66 56-78 56-130Z" />
      <path className="foil" fill={`url(#${id}gold)`} d="M68 126h64v92l-8-7-8 9-8-9-8 9-8-9-8 9-8-9-8 7Z" />
      <path className="foil-line" d="M68 142h64M68 150h64" />
      <path d="M92 159h16l8 13-16 24-16-24Z" className="seal" />
      <path d="M100 164v25m-11-17h22" className="seal" />
      <path d="M79 240q21 12 42 0M78 246q22 12 44 0" className="glass-rule" />
      <text x="100" y="346" className="bottle-name">Corker</text>
      <path className="shine" d="M36 372c2-36 20-56 32-76" />
      <path className="label-paper" d="M16 388q8-6 8-14h152q0 8 8 14v160q-8 6-8 14H24q0-8-8-14Z" />
      <path className="label-rule" d="M24 392q6-5 7-11h138q1 6 7 11v152q-6 5-7 11H31q-1-6-7-11Z" />
      <Ticks cx={100} cy={468} r={66} mask={`${id}m`} />
      <text ref={number} x="100" y="492" className="dial-number" />
    </svg>
  );
}

/** One answer's share of the room, poured. */
export function Flute({ share, index, label }: { share: number; index: number; label: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const fill = useSpringStyle<SVGGElement>("--level", share ? 12 + share * 81 : 0,
    { from: 0, stiffness: 148, damping: .63, delay: 145 + index * 95 });
  const bowl = "M8 4h44l-3 74c-1 16-9 24-19 24S12 94 11 78Z";
  return (
    <svg viewBox="0 0 60 150" className="flute" role="img" aria-label={label}>
      <clipPath id={id}><path d={bowl} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <g className="flute-fill" ref={fill}>
          <rect x="0" y="8" width="60" height="100" fill="var(--cap-a)" />
          <ellipse cx="30" cy="8" rx="22" ry="3.6" className="flute-foam" />
          <path d="M20 90v-4M31 72v-4M40 54v-4M26 44v-4M36 30v-4" className="flute-fizz" />
        </g>
      </g>
      <path d={bowl} className="flute-glass" />
      <path d="M30 102v38M14 145c4-5 28-5 32 0Z" className="flute-glass" />
    </svg>
  );
}

/** The same pressure on a phone: one rule across the top. */
export function Fuse({ clock }: { clock: Clock }) {
  const bar = useRef<HTMLSpanElement>(null), number = useRef<HTMLElement>(null), root = useRef<HTMLDivElement>(null);
  useClock(clock, (left, seconds) => {
    if (bar.current) bar.current.style.transform = `scaleX(${left})`;
    if (number.current) number.current.textContent = String(seconds);
    root.current?.toggleAttribute("data-urgent", seconds <= 5);
  }, true);
  return (
    <div ref={root} className="fuse" role="timer" aria-label="Time left">
      <span className="fuse-track"><span ref={bar} className="fuse-bar" /></span>
      <b ref={number} className="fuse-number" />
    </div>
  );
}
