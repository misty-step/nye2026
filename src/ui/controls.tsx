import { createIcon, mountRange, mountSegment, mountSoundToggle, runSprings, cancelSpringTask, springFromRatio, stepSpring } from "@misty-step/manaburn";
import { useEffect, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { quiet, sound, theme, useTheme } from "../kit";

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { host.current?.replaceChildren(createIcon(name, { size })); }, [name, size]);
  return <span ref={host} className="icon" aria-hidden="true" />;
}

/** Manaburn's pill, on the house spring. */
export function Button({ kind, big, className = "", ...props }: ComponentProps<"button"> & { kind?: "secondary" | "ghost" | "gold"; big?: boolean }) {
  const look = kind === "gold" ? "pill-gold" : kind ? `mb-pill-${kind}` : "";
  return <button type="button" data-mb-press="" className={`mb-pill ${look} ${big ? "pill-big" : ""} ${className}`} {...props} />;
}

export function Segment<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: ReactNode }[]; onChange: (value: T) => void;
}) {
  const host = useRef<HTMLDivElement>(null), segment = useRef<ReturnType<typeof mountSegment>>(null);
  useEffect(() => {
    const mounted = (segment.current = mountSegment(host.current!));
    // Widths change once the kit's fonts arrive.
    void document.fonts.ready.then(() => mounted.sync(true));
    return () => mounted.destroy();
  }, [options.length]);
  useEffect(() => segment.current?.sync(), [value]);
  const at = options.findIndex((option) => option.value === value);
  return (
    <div ref={host} className="mb-segment" role="tablist" aria-label={label}
      onKeyDown={(event) => {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = (at + step + options.length) % options.length;
        onChange(options[next]!.value);
        (host.current!.children[next] as HTMLElement).focus();
      }}>
      {options.map((option, index) => (
        <button key={String(option.value)} type="button" role="tab" aria-selected={index === at} tabIndex={index === at ? 0 : -1}
          onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </div>
  );
}

export function Range({ value, onChange, ...props }: Omit<ComponentProps<"input">, "onChange" | "value"> & { value: number; onChange: (value: number) => void }) {
  const input = useRef<HTMLInputElement>(null), range = useRef<ReturnType<typeof mountRange>>(null);
  useEffect(() => {
    const mounted = (range.current = mountRange(input.current!));
    return () => mounted.destroy();
  }, []);
  useLayoutEffect(() => range.current?.sync(), [value]);
  return (
    <span className="mb-range">
      <input ref={input} type="range" value={value} {...props} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
    </span>
  );
}

/** Theme and sound, on every screen. */
export function HouseControls() {
  const button = useRef<HTMLButtonElement>(null), resolved = useTheme();
  useEffect(() => {
    const mounted = mountSoundToggle(button.current!, sound);
    return () => mounted.destroy();
  }, []);
  const next = resolved === "dark" ? "light" : "dark";
  return (
    <div className="house">
      <button ref={button} className="mb-pill mb-pill-ghost mb-icon" />
      <button type="button" className="mb-pill mb-pill-ghost mb-icon" aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}
        onClick={() => {
          // Choosing what the device already uses goes back to following it.
          const system = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
          theme.set(next === system ? "system" : next);
        }}><Icon name={next} size={20} /></button>
    </div>
  );
}

/** A score that rolls to its new value on a spring. */
export function Count({ value, from = value, signed = false }: { value: number; from?: number; /** Show a plus or a minus. */ signed?: boolean }) {
  const node = useRef<HTMLSpanElement>(null), shown = useRef(from);
  useEffect(() => {
    const write = (n: number) => { shown.current = n; if (node.current) node.current.textContent = format(n, signed); };
    if (quiet() || shown.current === value) return write(value);
    const spring = springFromRatio(60, 1, shown.current);
    spring.t = value;
    const run = (dt: number) => {
      const rest = stepSpring(spring, dt) || Math.abs(spring.x - value) < 0.5;
      write(rest ? value : spring.x);
      return rest;
    };
    runSprings(run);
    return () => cancelSpringTask(run);
  }, [value]);
  return <span ref={node} className="mb-figures">{format(from, signed)}</span>;
}
const format = (n: number, signed: boolean) => (signed ? points(Math.round(n)) : Math.round(n).toLocaleString("en-US"));

export const ordinal = (n: number) => {
  const tail = n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${tail}`;
};
export const points = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US")}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
