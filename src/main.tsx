import "@misty-step/manaburn/kit.css";
import "./style.css";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useHeartbeat, useWakeLock } from "@parlor/react";
import { ArrowLeft, ArrowRight, PartyPopper, Ticket, User, MonitorPlay, Users } from "lucide-react";
import type { Action, View } from "./game";
import { Header, Button, Stars, Logo, sound } from "./ui";
import { Lobby } from "./Lobby";
import { Play } from "./Play";

const linkCode = new URLSearchParams(location.search).get("room")?.toUpperCase().slice(0, 4);
function App() {
  const [page, setPage] = useState<"home" | "join" | "host">(linkCode ? "join" : "home");
  const [name, setName] = useState("");
  const [code, setCode] = useState(linkCode ?? "");
  const [tv, setTV] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [room, setRoom] = useState("");
  const [v, setView] = useState<View>();
  const [connected, setConnected] = useState(false);
  const ws = useRef<WebSocket | null>(null);
  const last = useRef(0);
  const creating = page === "host";
  async function enter(resume = false) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/" + (creating ? "create" : encodeURIComponent(code)), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(resume ? {} : { name: name.trim(), tv: creating && tv }),
      });
      const info = (await res.json()) as { code: string; error?: string };
      if (resume && res.status === 401) return;
      if (info.error) throw new Error(info.error);
      history.replaceState(null, "", "?room=" + info.code);
      setRoom(info.code);
      sound.play("confirm");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect. Try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (linkCode) void enter(true);
  }, []);
  useEffect(() => {
    if (!room) return;
    let stopped = false,
      timer: number,
      attempts = 0;
    function connect() {
      const url = new URL("/api/" + room, location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const socket = (ws.current = new WebSocket(url));
      last.current = Date.now();
      socket.onmessage = (event) => {
        if (stopped || socket !== ws.current) return;
        last.current = Date.now();
        const msg = JSON.parse(event.data);
        if (msg.error) {
          setError(msg.error);
          return;
        }
        attempts = 0;
        setConnected(true);
        setView({ ...msg, now: msg.now - Date.now() });
      };
      socket.onclose = (event) => {
        if (stopped || socket !== ws.current) return;
        setConnected(false);
        if (event.code === 4001 || attempts++ >= 7) {
          location.reload();
          return;
        }
        timer = window.setTimeout(connect, Math.min(400 * 2 ** attempts, 5000));
      };
    }
    function resume() {
      if (document.hidden || Date.now() - last.current < 12000) return;
      clearTimeout(timer);
      ws.current?.close();
      setConnected(false);
      connect();
    }
    connect();
    const watchdog = setInterval(resume, 5000);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(watchdog);
      document.removeEventListener("visibilitychange", resume);
      ws.current?.close();
    };
  }, [room]);
  useHeartbeat({
    enabled: !!room,
    intervalMs: 4500,
    send: () => {
      if (ws.current?.readyState === 1) ws.current.send('{"type":"heartbeat"}');
    },
  });
  useWakeLock({ enabled: !!room });
  useEffect(() => {
    if (!error) return;
    sound.play("error");
    const timer = setTimeout(() => setError(""), 4300);
    return () => clearTimeout(timer);
  }, [error]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [v?.turn, page]);
  const send = (a: Action) => {
    if (ws.current?.readyState !== 1 || !connected) {
      setError("Reconnecting…");
      return;
    }
    ws.current.send(JSON.stringify({ ...a, turn: v?.turn }));
  };
  const me = v?.players.find((p) => p.playerId === v.you);
  const host = v?.you === v?.host;
  const props = v && me ? { v, me, send, host } : null;
  const leave = () => {
    send({ type: "leave" });
    location.assign("/");
  };
  const back = () => {
    history.replaceState(null, "", "/");
    setPage("home");
    setError("");
  };
  return (
    <div className={"scene " + (v?.phase ?? page)}>
      <div className="sky" aria-hidden />
      {(!v || v.phase === "podium" || v.phase === "wager") && <Stars />}
      <Header
        room={v}
        leave={leave}
        reset={host && v && v.phase !== "lobby" ? () => send({ type: "lobby" }) : undefined}
      />
      {error && (
        <div role="alert" className="toast">
          {error}
        </div>
      )}
      {room && !connected && (
        <div className="toast" role="status">
          Connecting to {room}…
        </div>
      )}
      {props ? (
        props.v.phase === "lobby" ? (
          <Lobby {...props} />
        ) : (
          <Play key={props.v.turn} {...props} />
        )
      ) : (
        !room && (
          <main className="entry">
            <Logo />
            {page === "home" ? (
              <>
                <h1 className="edition">
                  New Year’s Eve Trivia <b>2026</b>
                </h1>
                <nav aria-label="Party menu" className="actions stack">
                  <Button className="mb-tray-item gold" onClick={() => setPage("join")}>
                    <Ticket data-lucide="ticket" />
                    Join a party
                    <ArrowRight data-lucide="arrow-right" />
                  </Button>
                  <Button className="mb-tray-item berry" onClick={() => setPage("host")}>
                    <PartyPopper data-lucide="party-popper" />
                    Host a party
                    <ArrowRight data-lucide="arrow-right" />
                  </Button>
                </nav>
                <div className="footnote">
                  <Users data-lucide="users" size={18} />
                  1–12 players <i /> Free-for-all or teams
                </div>
              </>
            ) : (
              <form
                className="panel stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy) void enter();
                }}
              >
                <div className="row">
                  <Button aria-label="Back" className="circle" onClick={back}>
                    <ArrowLeft data-lucide="arrow-left" />
                  </Button>
                  <h2>{creating ? "Host a party" : "Join a party"}</h2>
                  <span className="space" />
                </div>
                {creating ? (
                  <div className="segments">
                    <Button aria-pressed={!tv} onClick={() => setTV(false)}>
                      <User data-lucide="user" />
                      Playing host
                    </Button>
                    <Button aria-pressed={tv} onClick={() => setTV(true)}>
                      <MonitorPlay data-lucide="monitor-play" />
                      TV only
                    </Button>
                  </div>
                ) : (
                  <label>
                    Room code
                    <input
                      autoFocus={!code}
                      className="letters"
                      maxLength={4}
                      autoComplete="off"
                      placeholder="ABCD"
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
                    />
                  </label>
                )}
                {creating && tv ? (
                  <p>Show the questions on this screen and let everyone play on their phones.</p>
                ) : (
                  <label>
                    Your name
                    <input
                      autoFocus={!!code || creating}
                      placeholder="Party name"
                      required
                      maxLength={16}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                )}
                <Button
                  type="submit"
                  className="gold"
                  disabled={busy || (!creating && code.length !== 4) || (!(creating && tv) && !name.trim())}
                >
                  {busy ? "Connecting…" : creating ? "Create room" : "Join room"}
                  <ArrowRight data-lucide="arrow-right" />
                </Button>
              </form>
            )}
          </main>
        )
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
