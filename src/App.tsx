import { mountToast } from "@misty-step/manaburn";
import { normalizeRoomCode, useGuestCredential, useWakeLock } from "@parlor/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CHEER_FACES } from "../shared/protocol";
import { api } from "./api";
import { mountFeel } from "./feel";
import { Fx, fx } from "./fx";
import { cue, play, useMedia } from "./kit";
import { Home } from "./screens/Home";
import { Phone } from "./screens/Phone";
import { Stage } from "./screens/Stage";
import { Button } from "./ui/controls";
import { useRoom, type CheerMessage } from "./useRoom";
import corkerFlat from "./art/corker-flat.webp";

const issuer = (input?: { token?: string }) => api<{ token: string; expiresAt: number }>("/api/guest", { token: input?.token });

type Route = { page: "home" } | { page: "room"; code: string; screen: boolean };
function readRoute(): Route {
  const [first = "", second = ""] = location.pathname.split("/").filter(Boolean);
  const screen = first.toLowerCase() === "tv", raw = screen ? second : first, code = normalizeRoomCode(raw);
  return raw.length === 4 && code.length === 4 ? { page: "room", code, screen } : { page: "home" };
}

export function App() {
  const [route, setRoute] = useState(readRoute);
  const guest = useGuestCredential({ issuer, autoAcquire: true, key: "corker:guest" });
  const toastHost = useRef<HTMLDivElement>(null), toast = useRef<ReturnType<typeof mountToast>>(null);
  useEffect(() => {
    const mounted = (toast.current = mountToast(toastHost.current!, { duration: 4_500 }));
    return () => { mounted.destroy(); toastHost.current?.replaceChildren(); };
  }, []);
  useEffect(mountFeel, []);
  const notice = useCallback((message: string) => toast.current?.show(message), []);
  const go = useCallback((path: string) => {
    history.pushState(null, "", path);
    setRoute(readRoute());
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const back = () => setRoute(readRoute());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  return (
    <>
      <Fx />
      {route.page === "home"
        ? <Home token={guest.credential} go={go} notice={notice} />
        : <RoomPage key={`${route.code}${route.screen}`} code={route.code} screen={route.screen} token={guest.credential}
            go={go} notice={notice} onExpired={() => { guest.clear(); void guest.acquire(); }} />}
      <div ref={toastHost} />
    </>
  );
}

interface Floating extends CheerMessage { key: number; x: number }

function RoomPage({ code, screen, token, go, notice, onExpired }: {
  code: string; screen: boolean; token: string | null; go: (path: string) => void; notice: (message: string) => void; onExpired: () => void;
}) {
  const [cheers, setCheers] = useState<Floating[]>([]);
  const next = useRef(0);
  const onCheer = useCallback((message: CheerMessage) => {
    const key = next.current++;
    setCheers((now) => [...now.slice(-14), { ...message, key, x: 6 + Math.random() * 84 }]);
    window.setTimeout(() => setCheers((now) => now.filter((cheer) => cheer.key !== key)), 2_600);
    if (message.kind === "clink") cue.clink(key); else play("tap", { i: 5 + (key % 5), v: 0.5 });
    if (message.kind === "fire") fx.gold(innerWidth * (0.1 + Math.random() * 0.8), innerHeight * 0.9, 24, 0.9);
    if (message.kind === "confetti") fx.confetti(26);
  }, []);
  const { view, line, fatal, send } = useRoom({ code, token, screen, onCheer, onNotice: notice, onExpired });
  useWakeLock({ enabled: view !== null });
  const wide = useMedia("(min-width: 900px)");
  useEffect(() => { document.title = `${code} · Corker`; return () => { document.title = "Corker: the 2026 New Year’s Eve trivia game"; }; }, [code]);

  if (fatal) {
    return (
      <main className="middle">
        <img src={corkerFlat} alt="" width="200" />
        <h1 className="headline">No party at {code}.</h1>
        <p className="lede">Check the four letters on the TV, or open a room of your own.</p>
        <Button kind="gold" big onClick={() => go("/")}>Back to the front door</Button>
      </main>
    );
  }
  if (!view) return <main className="middle" aria-busy="true"><p className="lede">Finding room {code}…</p></main>;
  const big = screen || (wide && view.you.isHost);
  return (
    <>
      {big ? <Stage view={view} send={send} go={go} /> : <Phone view={view} send={send} go={go} />}
      {line === "lost" && <p className="lost" role="status">Reconnecting. Your score is safe.</p>}
      <div className="cheers" data-big={big || undefined} aria-hidden="true">
        {cheers.map((cheer) => (
          <span key={cheer.key} style={{ left: `${cheer.x}%` }}><i>{CHEER_FACES[cheer.kind].face}</i>{big && <small>{cheer.name}</small>}</span>
        ))}
      </div>
    </>
  );
}
