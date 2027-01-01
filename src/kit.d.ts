declare module "@misty-step/manaburn" {
  type Sound = {
    play: (
      name: "tap" | "confirm" | "error" | "settle" | "chime",
      options?: { i?: number; v?: number },
    ) => boolean;
  };
  type Mode = "light" | "dark" | "system";
  type Mount = { destroy: () => void };
  export function mountKit(options: { sound: { kind: "game" } }): {
    theme: {
      preference: Mode;
      set: (v: Mode) => void;
      subscribe: (cb: (t: { preference: Mode }) => void) => () => void;
    };
    sound: Sound;
  };
  export function mountSoundToggle(button: HTMLButtonElement, sound: Sound): Mount;
  export function mountParticles(
    canvas: HTMLCanvasElement,
    form: string,
    data: { amplitude: number; speed: number },
  ): Mount;
}
