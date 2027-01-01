import { useHeartbeat } from "@parlor/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, RoomView, ServerMessage } from "../shared/protocol";

export type Line = "connecting" | "open" | "lost";
export type Send = (message: ClientMessage) => void;
export type CheerMessage = Extract<ServerMessage, { t: "cheer" }>;

/** The room's clock minus ours. Each message can only arrive late, so the largest gap is the truest. */
let offset = 0;
let samples: number[] = [];
function measure(serverNow: number) {
  samples = [...samples.slice(-11), serverNow - Date.now()];
  offset = Math.max(...samples);
}
export const roomNow = () => Date.now() + offset;

export function useRoom({ code, token, screen, onCheer, onNotice, onExpired }: {
  code: string;
  token: string | null;
  screen: boolean;
  onCheer: (message: CheerMessage) => void;
  onNotice: (message: string) => void;
  onExpired: () => void;
}) {
  const [view, setView] = useState<RoomView | null>(null);
  const [line, setLine] = useState<Line>("connecting");
  const [fatal, setFatal] = useState<string | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const heard = useRef(0);
  const redial = useRef<() => void>(() => {});
  const handlers = useRef({ onCheer, onNotice, onExpired });
  useEffect(() => { handlers.current = { onCheer, onNotice, onExpired }; });

  useEffect(() => {
    if (!token) return;
    let over = false, tries = 0, timer = 0;
    samples = [];
    const dial = () => {
      clearTimeout(timer);
      const old = socket.current;
      socket.current = null;
      old?.close();
      if (over) return;
      const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/rooms/${code}/ws`);
      socket.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ t: "hello", token, screen } satisfies ClientMessage));
      ws.onmessage = ({ data }) => {
        if (socket.current !== ws) return;
        heard.current = Date.now();
        if (data === "pong") return;
        const message = JSON.parse(String(data)) as ServerMessage;
        if (message.t === "state") {
          tries = 0;
          measure(message.view.now);
          setView(message.view);
          setLine("open");
        } else if (message.t === "cheer") handlers.current.onCheer(message);
        else if (message.fatal) {
          over = true;
          ws.close();
          if (message.code === "auth") handlers.current.onExpired();
          else setFatal(message.message);
        } else handlers.current.onNotice(message.message);
      };
      ws.onclose = () => {
        if (socket.current !== ws || over) return;
        setLine("lost");
        timer = window.setTimeout(dial, Math.min(4_000, 250 * 2 ** tries++));
      };
    };
    redial.current = () => { tries = 0; dial(); };
    // A phone that slept may hold a dead socket. Check it the moment the screen is back.
    const wake = () => {
      if (document.hidden || over) return;
      const ws = socket.current;
      if (ws?.readyState !== WebSocket.OPEN) return redial.current();
      const asked = Date.now();
      ws.send("ping");
      window.setTimeout(() => {
        if (socket.current === ws && heard.current < asked && !document.hidden) redial.current();
      }, 2_000);
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    dial();
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
      socket.current?.close();
      socket.current = null;
    };
  }, [code, token, screen]);

  const beat = useCallback(() => {
    const ws = socket.current;
    if (ws?.readyState !== WebSocket.OPEN) throw new Error("Not connected");
    ws.send("ping");
  }, []);
  useHeartbeat({ send: beat, enabled: line === "open" });

  const send = useCallback<Send>((message) => {
    const ws = socket.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    else {
      handlers.current.onNotice("You dropped off for a second. Try that again.");
      redial.current();
    }
  }, []);

  return { view, line, fatal, send };
}
