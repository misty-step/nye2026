/// <reference types="vite/client" />
declare module "virtual:corker-palette.css";

declare module "@misty-step/manaburn" {
  export type Moment = "tap" | "settle" | "confirm" | "chime" | "error";
  export interface PaletteSeeds {
    paper: string; ink: string; accent: string; second: string;
    dark?: { paper: string; ink: string; accent: string; second: string };
  }
  export interface Sound {
    readonly on: boolean;
    play(name: Moment, options?: { i?: number; v?: number; pan?: number; semis?: number; tick?: boolean }): boolean;
    flow(level: number, options?: { pan?: number; tone?: number }): boolean;
    subscribe(listener: (on: boolean) => void): () => void;
  }
  export interface Theme {
    readonly preference: "system" | "light" | "dark";
    readonly resolved: "light" | "dark";
    set(next: "system" | "light" | "dark"): void;
    subscribe(listener: () => void): () => void;
  }
  export function mountKit(options?: { sound?: { kind?: "game" | "app"; key?: string; semis?: number } }): { theme: Theme; sound: Sound };
  export function mountSoundToggle(button: HTMLButtonElement, sound: Sound): { destroy(): void };
  export function createIcon(name: string, options?: { size?: number }): SVGElement;
  export function mountSegment(container: HTMLElement): { sync(snap?: boolean): void; destroy(): void };
  export function mountRange(input: HTMLInputElement): { sync(): void; destroy(): void };
  export function mountToast(host: HTMLElement, options?: { duration?: number }): { show(message: string): void; close(): void; destroy(): void };
  export function pop(node: Element, options?: { scale?: number; duration?: number }): Animation | null;
  export function shake(node: Element, options?: { distance?: number; duration?: number }): Animation | null;
  export function spark(node: Element, options?: { count?: number; spread?: number; duration?: number }): Promise<unknown> | null;
  export function stagger(nodes: Iterable<Element>, options?: { gap?: number; distance?: number; duration?: number }): Animation[];
  export interface Spring { k: number; c: number; x: number; v: number; t: number }
  export function springFromRatio(k: number, zeta: number, x?: number): Spring;
  export function tuneSpring(spring: Spring, k: number, zeta: number): void;
  export function snapSpring(spring: Spring, to: number): void;
  export function stepSpring(spring: Spring, dt: number): boolean;
  export function runSprings(task: (dt: number) => boolean): void;
  export function cancelSpringTask(task: (dt: number) => boolean): void;
  export interface StageHandle {
    W: number; H: number; D: number; css: { color: string };
    readonly still: boolean;
    open(): StageHandle; wake(): void; destroy(): void;
  }
  export function mountStage(canvas: HTMLCanvasElement, options: {
    paint(frame: { dt: number; still: boolean }): number | void;
    recolor?(stage: StageHandle): void;
    paper?: boolean;
  }): StageHandle;
}
declare module "@misty-step/manaburn/palette.mjs" {
  import type { PaletteSeeds } from "@misty-step/manaburn";
  type Roles = Record<string, string>;
  export function createPalette(seeds: PaletteSeeds): { light: Roles; dark: Roles };
  export function paletteCSS(palette: { light: Roles; dark: Roles }, selector?: string): string;
}
