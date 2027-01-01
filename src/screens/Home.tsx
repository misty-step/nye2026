import { normalizeRoomCode } from "@parlor/react";
import { useEffect, useState } from "react";
import { api } from "../api";
import corkerLaunch from "../art/corker-launch.webp";
import { fx } from "../fx";
import { Wordmark } from "../ui/Cap";
import { useMedia } from "../kit";
import { Button, HouseControls } from "../ui/controls";

export function Home({ token, go, notice }: { token: string | null; go: (path: string) => void; notice: (message: string) => void }) {
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false);
  // Nobody hosts a living room from a 390-pixel TV, so lead with the likelier choice.
  const pocket = useMedia("(max-width: 640px)");
  useEffect(() => { fx.fizz(0.8); }, []);
  const host = async (tv: boolean) => {
    setBusy(true);
    try {
      const room = await api<{ code: string }>("/api/rooms", { token });
      go(tv ? `/tv/${room.code}` : `/${room.code}`);
    } catch (error) {
      notice((error as Error).message);
      setBusy(false);
    }
  };
  const join = async (value: string, tv = false) => {
    if (value.length < 4) return notice("Room codes are four letters. They’re on the TV.");
    setBusy(true);
    try {
      await api(`/api/rooms/${value}`);
      go(tv ? `/tv/${value}` : `/${value}`);
    } catch (error) {
      notice((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="home">
      <header className="home-bar"><HouseControls /></header>
      <div className="home-copy">
        <h1><Wordmark className="home-mark" /></h1>
        <p className="home-line">A year of headlines. One cork to pop.</p>
        <p className="lede">New Year’s Eve trivia for the whole living room. Questions on the TV, answers on your phones.</p>
        <form className="ticket home-join" onSubmit={(event) => { event.preventDefault(); void join(code); }}>
          <label htmlFor="code">Got a room code?</label>
          <div>
            <input id="code" className="mb-input code-input" value={code} placeholder="ABCD" maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              onChange={(event) => {
                const next = normalizeRoomCode(event.currentTarget.value);
                setCode(next);
              }} />
            <Button type="submit" kind="gold" big disabled={busy}>Join the party</Button>
          </div>
        </form>
        <div className="home-host">
          {(pocket ? [false, true] : [true, false]).map((tv, index) => (
            <Button key={String(tv)} kind={index ? "secondary" : undefined} big disabled={busy || !token} onClick={() => void host(tv)}>{tv ? "Host on this screen" : "Host from my phone"}</Button>
          ))}
        </div>
        <p className="fine">Free. No app, no account. Room already open? Type its code and <button type="button" className="text-button" onClick={() => void join(code, true)}>show it on this TV</button>.</p>
      </div>
      <img className="home-art" src={corkerLaunch} alt="Corker, a grinning champagne cork in a gold cap, blasting off on a jet of foam" width="720" height="1064" />
    </main>
  );
}
