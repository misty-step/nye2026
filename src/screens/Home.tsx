import { normalizeRoomCode } from "@parlor/react";
import { useEffect, useState } from "react";
import { api } from "../api";
import corkerLaunch from "../art/corker-launch.webp";
import { fx } from "../fx";
import { Wordmark } from "../ui/Cap";
import { Button, HouseControls, Icon } from "../ui/controls";

export function Home({ token, go, notice }: { token: string | null; go: (path: string) => void; notice: (message: string) => void }) {
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { fx.fizz(0.8); }, []);
  const [error, setError] = useState("");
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
    if (value.length !== 4) return setError("Enter the four letters on the TV.");
    setError("");
    setBusy(true);
    try {
      await api(`/api/rooms/${value}`);
      go(tv ? `/tv/${value}` : `/${value}`);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="home">
      <header className="home-bar"><HouseControls /></header>
      <div className="home-copy">
        <p className="edition">New Year’s Eve <span>✦</span> 2026</p>
        <h1><Wordmark className="home-mark" /></h1>
        <p className="home-line">A year of trivia. <em>One cork to pop.</em></p>
        <p className="lede">Put the game on the TV. Play from your phones.</p>
        <form className="ticket home-join" onSubmit={(event) => { event.preventDefault(); void join(code); }}>
          <label htmlFor="code">Got a room code?</label>
          <div>
            <input id="code" aria-invalid={!!error} aria-describedby={error ? "code-error" : undefined} className="mb-input code-input" value={code} placeholder="ABCD" maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              onChange={(event) => {
                const next = normalizeRoomCode(event.currentTarget.value);
                setError("");
                setCode(next);
              }} />
            <Button type="submit" kind="gold" big disabled={busy}>Join the party <Icon name="arrow" /></Button>
          </div>
          {error && <p id="code-error" role="alert">{error}</p>}
        </form>
        <div className="home-host">
          <Button big disabled={busy || !token} onClick={() => void host(true)}><Icon name="fullscreen" />Host on this screen</Button>
          <Button kind="secondary" big disabled={busy || !token} onClick={() => void host(false)}><Icon name="user" />Host on my phone</Button>
        </div>
        <p className="fine">Already playing? Enter the code to <button data-mb-press="" type="button" className="text-button" disabled={busy} onClick={() => void join(code, true)}>show it on this TV</button>.</p>
      </div>
      <div className="launch">
        <Midnight />
        <img className="home-art" src={corkerLaunch} alt="Corker, a grinning champagne cork in a gold cap, blasting off on a jet of foam" width="720" height="1064" />
      </div>
    </main>
  );
}

/** The sixty marks of the bottle dial, blown up behind Corker. */
function Midnight() {
  return (
    <svg className="midnight" viewBox="-320 -320 640 640" fill="none" stroke="currentColor" aria-hidden="true">
      <g opacity=".54">
        <circle r="248" /><circle r="242" strokeWidth="2" /><circle r="206" />
        {Array.from({ length: 60 }, (_, i) => (
          <path key={i} transform={`rotate(${i * 6})`} strokeWidth={i % 5 ? 2 : 5}
            d={i % 5 ? "M0 -234v10" : "M0 -234v24"} />
        ))}
      </g>
      {[[208, -185, 26], [255, -152, 11], [-205, -120, 32], [-233, -164, 10],
        [-158, 10, 15], [192, 129, 18], [155, 204, 9], [-281, 81, 10]].map(([x, y, r]) => (
        <path key={x} transform={`translate(${x} ${y}) scale(${r})`} fill="currentColor" stroke="none"
          d="M0 -1Q.08 -.08 .76 0Q.08 .08 0 1Q-.08 .08 -.76 0Q-.08 -.08 0 -1" />
      ))}
    </svg>
  );
}
