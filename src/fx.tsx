import { mountStage } from "@misty-step/manaburn";
import { useEffect, useRef } from "react";
import { quiet } from "./kit";

/** Everything loose in the room: fizz, foam, gold leaf and confetti, on one Manaburn stage. */
interface Bit {
  kind: "fizz" | "foam" | "paper" | "gold";
  x: number; y: number; vx: number; vy: number;
  size: number; spin: number; angle: number; life: number; age: number; ink: number;
}
/** Fizz rises behind the page. Foam and confetti fly in front of it. */
const layers = { back: { bits: [] as Bit[], wake: () => {} }, front: { bits: [] as Bit[], wake: () => {} } };
const wake = () => { layers.back.wake(); layers.front.wake(); };
const MAX = 520;
let width = 0, height = 0;
let fizz = 0.35;
const between = (a: number, b: number) => a + Math.random() * (b - a);
const add = (bit: Omit<Bit, "age" | "angle">) => { const { bits } = layers[bit.kind === "fizz" ? "back" : "front"]; if (bits.length < MAX) bits.push({ ...bit, age: 0, angle: between(0, 6.28) }); };

export const fx = {
  /** How lively the background bubbles are, 0 to 1. */
  fizz(level: number) { fizz = level; wake(); },
  /** The cork goes: foam up and out from a point on the page. */
  pop(x: number, y: number, strength = 1) {
    if (quiet()) return;
    for (let i = 0; i < 70 * strength; i++) {
      const angle = -Math.PI / 2 + between(-0.75, 0.75), speed = between(260, 980) * (0.7 + strength * 0.3);
      add({ kind: "foam", x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: between(3, 11), spin: 0, life: between(0.7, 1.7), ink: Math.random() < 0.7 ? 4 : 0 });
    }
    wake();
  },
  /** Gold leaf, thrown from a point. It bursts, stalls in the air, then drifts down turning in the light. */
  gold(x: number, y: number, amount = 60, reach = 1) {
    if (quiet()) return;
    for (let i = 0; i < amount; i++) {
      const angle = between(0, 6.28), speed = between(120, 880) * reach;
      add({ kind: "gold", x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 220 * reach, size: between(2, 6.5), spin: between(5, 13), life: between(1.1, 2.6), ink: i % 4 ? 0 : 4 });
    }
    wake();
  },
  /** A little foam forced past the cork while it still holds. */
  spit(x: number, y: number, strength: number) {
    if (quiet()) return;
    for (let i = 0; i < 3 + strength * 2; i++) {
      const side = i % 2 ? 1 : -1;
      add({ kind: "foam", x: x + side * between(6, 16), y, vx: side * between(50, 130 + strength * 30), vy: -between(60, 190 + strength * 40), size: between(2, 5), spin: 0, life: between(0.35, 0.7), ink: 4 });
    }
    wake();
  },
  confetti(amount = 130) {
    if (quiet()) return;
    for (let i = 0; i < amount; i++) {
      const left = i % 2 === 0;
      add({
        kind: "paper", x: left ? -10 : width + 10, y: height * between(0.45, 0.8),
        vx: (left ? 1 : -1) * between(0.25, 1.05) * Math.min(1_100, width * 1.1), vy: -between(0.7, 1.35) * Math.min(1_000, height),
        size: between(6, 12), spin: between(-9, 9), life: between(2.6, 4.6), ink: i % 5,
      });
    }
    wake();
  },
};

export const Fx = () => <><Layer side="back" /><Layer side="front" /></>;

function Layer({ side }: { side: keyof typeof layers }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const layer = layers[side], { bits } = layer;
    const node = canvas.current!, ctx = node.getContext("2d")!;
    let inks: string[] = [];
    let owed = 0;
    const recolor = () => {
      const style = getComputedStyle(node);
      inks = ["--cap-a", "--cap-b", "--cap-c", "--cap-d", "--foam"].map((name) => style.getPropertyValue(name));
    };
    recolor();
    const stage = mountStage(node, {
      paper: false,
      recolor,
      paint({ dt, still }) {
        width = stage.W; height = stage.H;
        ctx.setTransform(stage.D, 0, 0, stage.D, 0, 0);
        ctx.clearRect(0, 0, width, height);
        if (still) { bits.length = 0; return 0; }
        if (side === "back") owed += dt * fizz * Math.min(18, width / 70);
        while (owed > 1) {
          owed--;
          add({ kind: "fizz", x: between(0, width), y: height + 10, vx: 0, vy: -between(38, 120), size: between(1.2, 4.6), spin: between(1, 3), life: 30, ink: 0 });
        }
        for (let i = bits.length - 1; i >= 0; i--) {
          const bit = bits[i]!;
          bit.age += dt;
          if (bit.kind === "paper") { bit.vx *= 1 - 1.5 * dt; bit.vy += (bit.vy > 0 ? 260 : 900) * dt; bit.vy = Math.min(bit.vy, 190); bit.x += Math.sin(bit.age * 3 + bit.angle) * 40 * dt; }
          if (bit.kind === "gold") { bit.vx *= 1 - 3.1 * dt; bit.vy = bit.vy * (1 - 3.1 * dt) + 330 * dt; }
          if (bit.kind === "foam") { bit.vy += 1_500 * dt; bit.vx *= 1 - 0.9 * dt; }
          bit.x += bit.vx * dt + (bit.kind === "fizz" ? Math.sin(bit.age * bit.spin + bit.angle) * 10 * dt : 0);
          bit.y += bit.vy * dt;
          bit.angle += bit.kind === "paper" || bit.kind === "gold" ? bit.spin * dt : 0;
          if (bit.age > bit.life || bit.y < -20 || (bit.vy > 0 && bit.y > height + 20)) { bits.splice(i, 1); continue; }
          const fade = Math.min(1, (bit.life - bit.age) * 2.5);
          ctx.fillStyle = ctx.strokeStyle = inks[bit.ink]!;
          if (bit.kind === "fizz") {
            ctx.globalAlpha = 0.42 * Math.min(1, bit.age * 2) * Math.min(1, bit.y / (height * 0.5) + 0.15);
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(bit.x, bit.y, bit.size, 0, 6.29); ctx.stroke();
          } else if (bit.kind === "foam") {
            ctx.globalAlpha = fade;
            ctx.beginPath(); ctx.arc(bit.x, bit.y, bit.size * (0.5 + 0.5 * fade), 0, 6.29); ctx.fill();
          } else if (bit.kind === "gold") {
            // A flake is widest when it faces you, and that is when it shines.
            const face = Math.abs(Math.cos(bit.angle));
            ctx.globalAlpha = fade * (0.35 + 0.65 * face);
            ctx.beginPath();
            ctx.moveTo(bit.x, bit.y - bit.size); ctx.lineTo(bit.x + bit.size * 0.75 * face + 0.4, bit.y);
            ctx.lineTo(bit.x, bit.y + bit.size); ctx.lineTo(bit.x - bit.size * 0.75 * face - 0.4, bit.y);
            ctx.fill();
          } else {
            ctx.globalAlpha = fade;
            ctx.save(); ctx.translate(bit.x, bit.y); ctx.rotate(bit.angle); ctx.scale(1, Math.cos(bit.age * 7 + bit.size));
            // Half the confetti is round, punched like bottle caps.
            if (bit.ink % 2) { ctx.beginPath(); ctx.arc(0, 0, bit.size * 0.55, 0, 6.29); ctx.fill(); }
            else ctx.fillRect(-bit.size / 2, -bit.size / 3.4, bit.size, bit.size / 1.7);
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
        if (side === "front") return bits.length ? 60 : 0;
        return bits.length || fizz ? 30 : 0;
      },
    });
    // Opening paints at once, so it has to wait until `stage` exists.
    stage.open();
    layer.wake = () => stage.wake();
    return () => { layer.wake = () => {}; bits.length = 0; stage.destroy(); };
  }, [side]);
  return <canvas ref={canvas} className="fx" data-side={side} aria-hidden="true" />;
}
