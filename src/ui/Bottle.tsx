import { cancelSpringTask, pop, runSprings, springFromRatio, stepSpring } from "@misty-step/manaburn";
import { useEffect, useId, useRef } from "react";
import { haptic } from "../feel";
import { fx } from "../fx";
import { cue, quiet } from "../kit";
import { roomNow } from "../useRoom";

export interface Clock {
  start: number;
  deadline: number | null;
  /** Milliseconds left, while paused. */
  held: number | null;
}
/** Calls back every frame with the share of time left and the seconds to show. */
export function useClock(clock: Clock, onFrame: (left: number, seconds: number, ms: number) => void, sound = false) {
  const frame = useRef(onFrame);
  useEffect(() => { frame.current = onFrame; });
  const { start, deadline, held } = clock;
  useEffect(() => {
    let raf = 0, spoken = -1;
    const tick = () => {
      const ms = held ?? (deadline === null ? 0 : Math.max(0, deadline - roomNow()));
      const total = deadline === null ? Math.max(1, held ?? 1) : Math.max(1, deadline - start);
      const seconds = Math.ceil(ms / 1_000);
      frame.current(Math.min(1, ms / total), seconds, ms);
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

/** The last seconds, when the cork starts to fight the wire. */
const STRAIN = 5;
/**
 * The timer. Pressure climbs as the clock runs and the cork creeps up. In the last
 * five seconds every beat kicks it, harder each time, and foam gets past the seal.
 * The kicks land on one spring, so each starts from wherever the last one left it.
 */
export function Bottle({ clock, popped = false, label }: { clock: Clock; popped?: boolean; label: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, ""), cork = useRef<SVGGElement>(null);
  const sweep = useRef<SVGCircleElement>(null), number = useRef<SVGTextElement>(null), root = useRef<SVGSVGElement>(null);
  const rock = useRef(springFromRatio(620, 0.13)), lift = useRef(springFromRatio(480, 0.3)), beat = useRef({ second: 99, at: 0 });
  useClock(clock, (left, seconds, ms) => {
    sweep.current?.setAttribute("stroke-dasharray", `${popped ? 1 : left} 2`);
    if (number.current) number.current.textContent = popped ? "26" : String(seconds);
    const urgent = !popped && seconds <= STRAIN && ms > 0;
    root.current?.toggleAttribute("data-urgent", urgent);
    if (popped) return;
    const now = performance.now(), { second, at } = beat.current, still = quiet();
    if (urgent && seconds !== second && clock.held === null && !still) {
      const force = STRAIN + 1 - seconds;
      rock.current.v += (seconds % 2 ? 1 : -1) * (70 + force * 34);
      lift.current.v -= 60 + force * 34;
      const box = cork.current?.getBoundingClientRect();
      if (box) fx.spit(box.left + box.width / 2, box.bottom - box.height * 0.16, force);
    }
    beat.current = { second: seconds, at: now };
    if (at && !still) { const dt = Math.min(0.05, (now - at) / 1_000); stepSpring(rock.current, dt); stepSpring(lift.current, dt); }
    // Under the kicks, a hum that only shows once the pressure is real.
    const hum = still || clock.held !== null ? 0 : Math.max(0, 1 - ms / (STRAIN * 1_000)) * 0.9;
    const x = Math.sin(now / 23) * hum, y = -(1 - left) * 24 + lift.current.x + Math.cos(now / 19) * hum;
    cork.current?.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rock.current.x.toFixed(2)} 100 128)`);
  }, !popped);
  return (
    <svg ref={root} viewBox="0 0 200 640" className="bottle" data-popped={popped || undefined} role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="1">
          <stop offset="0" className="glass-edge" /><stop offset=".22" className="glass-glow" />
          <stop offset=".5" className="glass-body" /><stop offset="1" className="glass-edge" />
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="640">
          <circle ref={sweep} cx="100" cy="468" r="56" pathLength="1" strokeDasharray="1 2" transform="rotate(-90 100 468)" fill="none" stroke="white" strokeWidth="30" />
        </mask>
      </defs>
      {!popped && (
        <g ref={cork}>
          <path className="cork" d="M70 74c0-22 12-32 30-32s30 10 30 32c0 12-8 15-9 23l-1 100H80l-1-100c-1-8-9-11-9-23Z" />
          <path className="cork-mark" d="M82 78h5M108 66h6M95 92h7M112 108h4M86 116h5" />
          <path className="cork-wire" d="M73 62 82 126v60M127 62l-9 64v60M100 44v144" />
          <ellipse className="cork-cap" cx="100" cy="44" rx="27" ry="8" />
        </g>
      )}
      <path className="glass" fill={`url(#${id}g)`} d="M72 128h56v98c0 52 56 64 56 130v252q0 24-24 24H40q-24 0-24-24V356c0-66 56-78 56-130Z" />
      <path className="foil" d="M68 126h64v92l-8-7-8 9-8-9-8 9-8-9-8 9-8-9-8 7Z" />
      <path className="foil-line" d="M68 142h64M68 150h64" />
      <path className="shine" d="M36 372c2-36 20-56 32-76" />
      <path className="label-paper" d="M16 388q8-6 8-14h152q0 8 8 14v160q-8 6-8 14H24q0-8-8-14Z" />
      <path className="label-rule" d="M24 392q6-5 7-11h138q1 6 7 11v152q-6 5-7 11H31q-1-6-7-11Z" />
      <Ticks cx={100} cy={468} r={66} mask={`${id}m`} />
      <text ref={number} x="100" y="492" className="dial-number" />
    </svg>
  );
}

/**
 * One answer's share of the room, poured. The level rides one Manaburn spring and the
 * surface rides another: the pour tips it, and it rocks back to flat after the glass is full.
 */
export function Flute({ share, count, ink, label, delay = 0 }: { share: number; count: number; ink: string; label: string; delay?: number }) {
  const id = useId().replace(/[^a-z0-9]/gi, ""), wine = useRef<SVGGElement>(null), foam = useRef<SVGPathElement>(null), tally = useRef<HTMLElement>(null);
  const bowl = "M8 4h44l-3 74c-1 16-9 24-19 24S12 94 11 78Z";
  const fill = share && 0.14 + share * 0.8;
  useEffect(() => {
    const level = springFromRatio(46, 0.5), tilt = springFromRatio(95, 0.11);
    let wait = delay / 1_000, poured = false;
    const draw = () => {
      wine.current?.setAttribute("transform", `translate(0 ${(104 - Math.max(0, level.x)).toFixed(2)}) rotate(${tilt.x.toFixed(2)} 30 6)`);
      // A fast pour throws a tall head, and it settles as the wine does.
      foam.current?.setAttribute("transform", `translate(0 ${(7 - 7 * (1 + Math.min(1.5, Math.abs(level.v) / 130))).toFixed(2)}) scale(1 ${(1 + Math.min(1.5, Math.abs(level.v) / 130)).toFixed(3)})`);
      if (tally.current) tally.current.textContent = String(fill ? Math.min(count, Math.round((Math.max(0, level.x) / (fill * 100)) * count)) : 0);
    };
    const finish = () => { level.x = fill * 100; level.v = tilt.x = tilt.v = 0; draw(); if (tally.current) tally.current.textContent = String(count); };
    if (quiet() || !fill) return finish();
    level.t = fill * 100;
    draw();
    const run = (dt: number) => {
      wait -= dt;
      if (wait > 0) return false;
      if (!poured) { poured = true; tilt.v = 150; cue.clink(Math.round(delay / 110)); }
      const rest = [stepSpring(level, dt), stepSpring(tilt, dt)].every(Boolean);
      if (rest) finish(); else draw();
      return rest;
    };
    runSprings(run);
    return () => cancelSpringTask(run);
  }, [fill, count, delay]);
  return (
    <span className="choice-pour">
      <svg viewBox="0 0 60 150" className="flute" role="img" aria-label={label}>
        <clipPath id={id}><path d={bowl} /></clipPath>
        <g clipPath={`url(#${id})`}>
          <g ref={wine} transform="translate(0 104)">
            <rect x="-20" y="6" width="100" height="130" fill={ink} className="flute-wine" />
            <g ref={foam}><path d="M-20 9c5-7 10 3 15-2s10 4 15-1 10 4 15-1 10 4 15-1 10 4 15-1 10 4 15 1 5-2 10 1v5H-20Z" className="flute-foam" /></g>
            <path d="M20 90v-60M31 84v-60M40 92v-60M26 72v-50" className="flute-fizz" />
          </g>
        </g>
        <path d={bowl} className="flute-glass" />
        <path d="M30 102v38M14 145c4-5 28-5 32 0Z" className="flute-glass" />
      </svg>
      <b ref={tally} aria-hidden="true">0</b>
    </span>
  );
}

/** The same pressure on a phone: one rule across the top. */
export function Fuse({ clock, sound = true, nudge = false }: { clock: Clock; /** The TV ticks for the whole room, if there is one. */ sound?: boolean; /** Buzz the last three seconds for someone who hasn't answered. */ nudge?: boolean }) {
  const bar = useRef<HTMLSpanElement>(null), number = useRef<HTMLElement>(null), root = useRef<HTMLDivElement>(null), last = useRef(99);
  useClock(clock, (left, seconds, ms) => {
    if (bar.current) bar.current.style.transform = `scaleX(${left})`;
    if (number.current) number.current.textContent = String(seconds);
    const urgent = seconds <= STRAIN && ms > 0;
    root.current?.toggleAttribute("data-urgent", urgent);
    if (urgent && seconds !== last.current && clock.held === null && number.current) {
      pop(number.current, { scale: 1.1 + (STRAIN + 1 - seconds) * 0.06, duration: 380 });
      if (nudge && seconds <= 3) haptic(10);
    }
    last.current = seconds;
  }, sound);
  return (
    <div ref={root} className="fuse" role="timer" aria-label="Time left">
      <span className="fuse-track"><span ref={bar} className="fuse-bar" /></span>
      <b ref={number} className="fuse-number" />
    </div>
  );
}
