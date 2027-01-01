import type { CSSProperties } from "react";

/** Four enamels for the four answers. */
export const CHOICE_INKS = ["var(--cap-a)", "var(--cap-b)", "var(--cap-c)", "var(--cap-d)"] as const;
export const LETTERS = ["A", "B", "C", "D"] as const;
/** Every seat gets its own enamel. Steps of 137.5° keep neighbours apart. */
export const seatInk = (seat: number) => `oklch(.82 .125 ${(82 + seat * 137.5) % 360})`;
/** Team colors start from the same four as the answers and then move on. */
export const teamInk = (hue: number) => (hue < 4 ? CHOICE_INKS[hue]! : seatInk(hue + 1));

/**
 * The metal plaque from the top of a champagne cork, wired down on four sides.
 * It is Corker's piece: answers, players and teams are all caps.
 */
export function Cap({ ink, mark, size, dim = false, className = "", style }: {
  ink: string; mark: string; size?: number; dim?: boolean; className?: string; style?: CSSProperties;
}) {
  return (
    <svg viewBox="0 0 100 100" className={`cap ${className}`} data-dim={dim || undefined} aria-hidden="true"
      style={{ ...(size ? { width: size, height: size } : {}), ...style, "--cap-ink": ink } as CSSProperties}>
      <circle cx="50" cy="52" r="46" className="cap-shade" />
      <circle cx="50" cy="49" r="46" className="cap-rim" />
      <circle cx="50" cy="49" r="40" className="cap-face" />
      <path className="cap-wire" d="M50 3v11M50 84v11M4 49h11M85 49h11" />
      <circle cx="50" cy="49" r="33" className="cap-ring" />
      <path className="cap-shine" d="M24 33a32 32 0 0 1 24-16" />
      <text x="50" y={[...mark].length > 1 ? 63 : 66} className="cap-mark" data-long={[...mark].length > 1 || undefined}>{mark}</text>
    </svg>
  );
}

export const initials = (name: string) => {
  const words = name.split(" ").filter(Boolean);
  return (words.length > 1 ? [...words[0]!][0]! + [...words[1]!][0]! : [...name].slice(0, 2).join("")).toUpperCase();
};

/** Corker, with the year stamped on the cap that stands in for the o. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} role="img" aria-label="Corker 2026">
      <span aria-hidden="true">C</span>
      <Cap ink="var(--cap-a)" mark="26" />
      <span aria-hidden="true">rker</span>
    </span>
  );
}
