import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { mountKit, mountParticles, mountSoundToggle } from "@misty-step/manaburn";
import { BookOpen, Check, Flame, LogOut, Monitor, Moon, Sun, Trophy, X } from "lucide-react";
import type { Action, Player, View } from "./game";

export type Props = { v: View; me: Player; host: boolean; send: (action: Action) => void };
export const { theme, sound } = mountKit({ sound: { kind: "game" } });
export const number = (n: number) => n.toLocaleString("en-US");
export function Button(props: ComponentProps<"button">) {
  return <button data-mb-press="" type="button" {...props} />;
}
export function Stars() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const particles = mountParticles(canvas.current!, "wave", { amplitude: 0.75, speed: 0.55 });
    return () => particles.destroy();
  }, []);
  return (
    <div aria-hidden className="stars">
      <canvas ref={canvas} />
    </div>
  );
}
export function Sheet({ close, children, title }: { close: () => void; children: ReactNode; title: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current!.showModal();
  }, []);
  return (
    <dialog
      className="panel"
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="stack">
        <div className="row">
          <h2>{title}</h2>
          <Button className="circle" aria-label="Close" onClick={close}>
            <X />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Header({ room, leave, reset }: { room?: View; leave: () => void; reset?: () => void }) {
  const [mode, setMode] = useState(theme.preference);
  const [panel, setPanel] = useState("");
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const mounted = mountSoundToggle(toggle.current!, sound);
    const off = theme.subscribe((t) => setMode(t.preference));
    return () => {
      mounted.destroy();
      off();
    };
  }, []);
  const close = () => setPanel("");
  const modes = { dark: Moon, light: Sun, system: Monitor };
  const Icon = modes[mode];
  return (
    <header className="row">
      {room ? (
        <Button className="chip" onClick={() => setPanel("leave")} aria-label="Room menu">
          <LogOut data-lucide="log-out" size={18} />
          {room.code}
        </Button>
      ) : (
        <Button className="chip" onClick={() => setPanel("help")}>
          <BookOpen data-lucide="book-open" size={19} />
          How to play
        </Button>
      )}
      <div className="row">
        {room && (
          <Button aria-label="How to play" className="circle" onClick={() => setPanel("help")}>
            <BookOpen data-lucide="book-open" />
          </Button>
        )}
        <Button className="circle" ref={toggle} />
        <Button
          className="circle"
          aria-label="Theme"
          title={"Theme: " + mode}
          onClick={() => setPanel("mode")}
        >
          <Icon data-lucide={mode === "dark" ? "moon" : mode === "light" ? "sun" : "monitor"} />
        </Button>
      </div>
      {panel === "mode" && (
        <Sheet title="Theme" close={close}>
          {(Object.keys(modes) as (keyof typeof modes)[]).map((key) => {
            const Glyph = modes[key];
            return (
              <Button
                key={key}
                aria-pressed={mode === key}
                className="option"
                onClick={() => {
                  theme.set(key);
                  close();
                }}
              >
                <Glyph data-lucide={key === "dark" ? "moon" : key === "light" ? "sun" : "monitor"} />
                {key[0].toUpperCase() + key.slice(1)}
                {key === mode && <Check data-lucide="check" />}
              </Button>
            );
          })}
        </Sheet>
      )}
      {panel === "leave" && (
        <Sheet title={"Room " + room?.code} close={close}>
          <p>
            Share the code to invite friends between games. If the host leaves, another player takes over.
          </p>
          {reset && (
            <Button
              className="option"
              onClick={() => {
                reset();
                close();
              }}
            >
              End game & return to lobby
            </Button>
          )}
          <Button className="gold" onClick={leave}>
            Leave room <LogOut data-lucide="log-out" />
          </Button>
        </Sheet>
      )}
      {panel === "help" && (
        <Sheet title="How to play" close={close}>
          <p>
            <b>One host, up to 12 seats.</b> Create a party on a big screen or your phone. Friends scan the QR
            code or enter the four letters on their own devices.
          </p>
          <p>
            <b>Beat the clock.</b> Tap one answer. A correct pick earns 500 points plus up to 500 for speed.
            Each previous hit in your streak adds 10%, up to 1.5×.
          </p>
          <p>
            <b>Team up.</b> Everyone answers. Team scores are the average of members’ points, so small squads
            can win too.
          </p>
          <p>
            <b>Final Countdown.</b> Wager up to your whole score before the last question. Get it right to win
            your bet plus regular points. Miss or time out and lose your stake.
          </p>
          <Button className="gold" onClick={close}>
            Got it <Check data-lucide="check" />
          </Button>
        </Sheet>
      )}
    </header>
  );
}
export function Logo() {
  return <img className="logo" src="/rush.webp" alt="Midnight Rush" />;
}
export function Badge({ p }: { p: Player }) {
  return (
    <span aria-hidden className={"avatar a" + (p.seatIndex % 6)}>
      {["🌙", "⚡", "🍒", "🪩", "🚀", "🍀", "💎", "🌶️", "🍋", "🦄", "👻", "🦊"][p.seatIndex]}
      <i className={p.online ? "online" : ""} />
    </span>
  );
}
export function Personal({ me, v }: { me: Player; v: View }) {
  if (me.tv) return null;
  return (
    <div className="personal row">
      <Badge p={me} />
      <strong>
        {me.name}
        {v.settings.teams && <small>{v.teams[me.team]}</small>}
      </strong>
      <span title="Streak">
        <Flame data-lucide="flame" />
        {me.streak}
      </span>
      <span>
        <Trophy data-lucide="trophy" />
        {number(me.score)}
      </span>
    </div>
  );
}
