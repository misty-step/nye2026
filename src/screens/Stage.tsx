import { pop, stagger } from "@misty-step/manaburn";
import { QRCodeDisplay } from "@parlor/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { RoomView } from "../../shared/protocol";
import { savedName } from "../api";
import corkerLaunch from "../art/corker-launch.webp";
import corkerToast from "../art/corker-toast.webp";
import { fx } from "../fx";
import { cue, quiet, useMedia } from "../kit";
import { useSpringStyle } from "../ui/useSpringStyle";
import { Bottle, Flute, useClock } from "../ui/Bottle";
import { Cap, CHOICE_INKS, LETTERS, Wordmark } from "../ui/Cap";
import { Button, Count, HouseControls, plural } from "../ui/controls";
import { CategoryIcon, CrownIcon, FlameIcon, TvIcon } from "../ui/icons";
import { Again, clockOf, GameControls, Leaderboard, PlayerCap, Roster, rowsOf, Setup, SPICE, Start, useMix, TeamActions, type RoomProps } from "./parts";
import { WagerPanel } from "./Phone";

const joinUrl = (code: string) => `${location.origin}/${code}`;

export function Stage({ view, send, go }: RoomProps & { go: (path: string) => void }) {
  useEffect(() => {
    fx.fizz({ lobby: 0.9, countdown: 1, ready: 0.5, wager: 0.8, question: 0.3, reveal: 0.9, standings: 0.5, podium: 1 }[view.phase]);
  }, [view.phase]);
  const inGame = view.phase !== "lobby";
  return (
    <main className="stage" data-phase={view.phase}>
      <header className="stage-bar">
        <button data-mb-press="" type="button" className="mark-button" onClick={() => go("/")} aria-label="Corker home"><Wordmark /></button>
        {inGame && (
          <p className="stage-code"><span>Join at {location.host}</span><b>{view.code}</b></p>
        )}
        <div className="stage-tools">
          {view.you.isCreator && !view.you.isHost && <Button kind="secondary" onClick={() => send({ t: "reclaim" })}>Take back hosting</Button>}
          <GameControls view={view} send={send} />
          <HouseControls />
        </div>
      </header>
      {view.phase === "lobby" && <StageLobby view={view} send={send} />}
      {view.phase === "countdown" && <StageCountdown view={view} />}
      {view.phase === "ready" && <StageReady key={view.question!.id} view={view} />}
      {view.phase === "wager" && <StageWager view={view} send={send} />}
      {(view.phase === "question" || view.phase === "reveal") && <StageQuestion key={view.question!.id} view={view} send={send} />}
      {view.phase === "standings" && <StageStandings view={view} />}
      {view.phase === "podium" && <StagePodium view={view} send={send} />}
      {view.paused && <div className="paused" role="status"><p className="headline">Paused</p><p className="lede">Top up your glass.</p>{view.you.isHost && <Button kind="gold" big onClick={() => send({ t: "pause", paused: false })}>Resume</Button>}</div>}
    </main>
  );
}

function StageLobby({ view, send }: RoomProps) {
  const mix = useMix({ view, send }), { you } = view;
  return (
    <div className="lobby">
      <section className="invite" aria-label="How to join">
        <div className="invite-label">
          <p className="invite-how">Scan to play, or visit <b>{location.host}</b></p>
          <QRCodeDisplay value={joinUrl(view.code)} label={`QR code to join room ${view.code}`} size={300} fgColor="#17141D" bgColor="transparent" className="qr" />
          <p className="invite-word">Room code</p>
          <p className="room-code" aria-label={`Room code ${[...view.code].join(" ")}`}>{[...view.code].map((letter, i) => <span key={i}>{letter}</span>)}</p>
        </div>
        <img src={corkerLaunch} alt="" className="invite-art" width="720" height="1064" />
      </section>
      <section className="lobby-main" aria-label="Players">
        <div className="lobby-head">
          <h1 className="headline">{view.players.length === 0 ? "Who’s in?" : `${plural(view.players.length, "player")} in`}</h1>
          <TeamActions view={view} send={send} />
          {you.isHost && (
            <label className="mb-switch tv-switch" title="Join as a player on this screen">
              <input type="checkbox" checked={you.isPlayer} onChange={(event) => send(event.currentTarget.checked ? { t: "join", name: savedName() || "Host" } : { t: "stand" })} />
              <span className="mb-switch-track" /><TvIcon /><span>Play along</span>
            </label>
          )}
        </div>
        {!view.players.length && <p className="lede">Grab your phone and scan the label. No app, no account.</p>}
        <Roster view={view} send={send} />
      </section>
      <section className="lobby-setup" aria-label="Game setup">
        {you.isHost ? (
          <>
            <Setup view={view} send={send} mix={mix} />
            <Start view={view} send={send} mix={mix} />
          </>
        ) : <p className="lede">{view.hostName ?? "The host"} will start the game.</p>}
      </section>
    </div>
  );
}

function StageCountdown({ view }: { view: RoomView }) {
  const number = useRef<HTMLParagraphElement>(null), last = useRef(0);
  useClock(clockOf(view), (_, seconds) => {
    const n = Math.min(3, seconds);
    if (n === last.current || !number.current) return;
    last.current = n;
    number.current.textContent = n > 0 ? String(n) : "Pop!";
    number.current.toggleAttribute("data-word", n === 0);
    pop(number.current.parentElement!, { scale: 1.12 });
  }, true);
  return (
    <div className="center-stage">
      <p className="eyebrow-big">{view.gameNumber > 1 ? `Round ${view.gameNumber}. Fresh questions.` : plural(Math.min(view.settings.count, view.freshSelected), "question")}</p>
      <div className="big-cap"><Cap ink="var(--cap-a)" mark="" /><p ref={number} className="giant">3</p></div>
      <p className="lede">{view.settings.mode === "teams" ? "Everyone answers. Your team scores its average." : "500 for a right answer. Up to 500 more for speed."}</p>
    </div>
  );
}

function StageReady({ view }: { view: RoomView }) {
  const q = view.question!, box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { stagger(box.current!.children, { gap: 90, distance: 26 }); cue.climb(3); }, []);
  return (
    <div className="center-stage" ref={box}>
      <div className="big-cap topic"><Cap ink={q.isFinal ? "var(--cap-a)" : CHOICE_INKS[q.number % 4]!} mark="" /><CategoryIcon icon={q.icon} size={62} /></div>
      <p className="eyebrow-big">{q.isFinal ? "Last call" : `Question ${q.number} of ${q.total}`}</p>
      <p className="giant giant-words">{q.isFinal ? "The Final Countdown" : q.categoryName}</p>
      <p className="ready-facts">{q.isFinal && <span>{q.categoryName}</span>}<span>{SPICE[q.difficulty]}</span></p>
    </div>
  );
}

function StageWager({ view, send }: RoomProps) {
  const me = view.players.find(({ id }) => id === view.you.id);
  return (
    <div className="wager-stage" data-playing={!!me || undefined}>
      <div>
        <p className="eyebrow-big">The Final Countdown: {view.question!.categoryName}</p>
        <h1 className="headline huge">Place your bets.</h1>
        <p className="lede">Right? Win your bet on top of your score. Wrong or too slow? Lose the bet.</p>
        <ul className="lock-row">{view.players.map((player) => (
          <li key={player.id} data-locked={player.locked || undefined}><PlayerCap player={player} size={64} /><span>{player.name}</span></li>
        ))}</ul>
        {me && <WagerPanel view={view} send={send} me={me} />}
      </div>
      <Bottle clock={clockOf(view)} label="Time left to bet" />
    </div>
  );
}

const promptSize = (prompt: string) => (prompt.length > 150 ? "s" : prompt.length > 89 ? "m" : prompt.length > 56 ? "l" : "xl");

function StageQuestion({ view, send }: RoomProps) {
  const q = view.question!, { reveal, you } = view, choices = useRef<HTMLDivElement>(null), bottle = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLImageElement>(null), blurb = useRef<HTMLDivElement>(null);
  const open = reveal !== null;
  useLayoutEffect(() => { stagger(choices.current!.children, { gap: 80 }); }, []);
  useEffect(() => {
    if (!open) return;
    cue.pop();
    const neck = bottle.current!.querySelector(".foil")!.getBoundingClientRect();
    if (neck.width) fx.pop(neck.left + neck.width / 2, neck.top, 1.35);
    stagger([blurb.current!], { distance: 30 });
    if (quiet() || !neck.width) return;
    // Corker leaves the bottle and clears the top of the screen.
    const flight = flyer.current!.animate([
      { transform: "translate(0, -6%) scale(.23) rotate(8deg)", opacity: 1 },
      { transform: "translate(-6vw, -18vh) scale(.84) rotate(-24deg)", opacity: 1, offset: 0.48 },
      { transform: "translate(-18vw, -90vh) scale(1.18) rotate(-52deg)", opacity: 1 },
    ], { duration: 870, easing: "cubic-bezier(.23,.52,.52,1)" });
    return () => flight.cancel();
  }, [open]);
  const answeredBy = Math.max(1, view.expected), most = reveal ? Math.max(1, reveal.counts.reduce((a, b) => a + b, 0)) : 1;
  const fastest = view.players.find(({ id }) => id === reveal?.fastestId);
  return (
    <div className="ask" data-long={q.choices.some(c => c.length > 26) || undefined} data-open={open || undefined}>
      <div className="ask-main">
        <p className="ask-facts"><span>{q.isFinal ? "The Final Countdown" : `${q.number} of ${q.total}`}</span><span><CategoryIcon icon={q.icon} size={22} />{q.categoryName}</span><span>{SPICE[q.difficulty]}</span></p>
        <h1 className="prompt" data-size={promptSize(q.prompt)}>{q.prompt}</h1>
        <div className="choices" ref={choices}>
          {q.choices.map((choice, index) => {
            const right = reveal?.answer === index, count = reveal?.counts[index] ?? 0;
            const body = (
              <>
                <Cap ink={CHOICE_INKS[index]!} mark={LETTERS[index]!} className="choice-cap" />
                <span className="choice-text">{choice}</span>
                {reveal && (
                  <>
                    <span className="choice-who">{reveal.pickers[index]!.slice(0, 7).map((id) => {
                      const player = view.players.find((candidate) => candidate.id === id);
                      return player && <PlayerCap key={id} player={player} size={34} />;
                    })}{count > 7 && <b>+{count - 7}</b>}</span>
                    <span className="choice-pour"><Flute share={count / most} index={index} label={`${plural(count, "person", "people")} picked this`} /><b>{count}</b></span>
                  </>
                )}
              </>
            );
            const look = { className: "choice", style: { "--ink": CHOICE_INKS[index], "--i": index } as CSSProperties, "data-right": right || undefined, "data-wrong": (reveal && !right) || undefined, "data-mine": you.answer === index || undefined };
            return you.isPlayer && !reveal
              ? <button key={index} type="button" data-mb-press="" data-mb-sound="lock" {...look} disabled={you.answer !== null} onClick={() => { cue.lock(); send({ t: "answer", question: q.id, choice: index }); }}>{body}</button>
              : <div key={index} {...look}>{body}</div>;
          })}
        </div>
        <div className="ask-foot">
          {reveal
            ? <div ref={blurb} className="blurb"><p>{reveal.blurb}</p><small>
                <b>{fastest ? `Fastest pop: ${fastest.name}` : "Stumped the whole room!"}</b>
                {fastest && fastest.streak >= 3 && <b className="streak"><FlameIcon />{fastest.streak} straight</b>}
                <span>Source: {reveal.source}</span>
              </small></div>
            : <div className="locks"><ul className="lock-row small">{view.players.map((player) => <li key={player.id} data-locked={player.locked || undefined} title={player.name}><PlayerCap player={player} size={46} /></li>)}</ul>
                <p><b>{view.answered}</b> of {answeredBy} locked in</p></div>}
        </div>
      </div>
      <div className="ask-bottle" ref={bottle}>
        <Bottle clock={clockOf(view)} popped={open} label={open ? "The cork has popped" : "Time left to answer"} />
        <img ref={flyer} src={corkerLaunch} alt="" className="flyer" width="720" height="1064" />
      </div>
    </div>
  );
}

function StageStandings({ view }: { view: RoomView }) {
  const left = view.question!.total - view.question!.number;
  return (
    <div className="standings">
      <div className="standings-head">
        <h1 className="headline huge">{view.settings.mode === "teams" ? "Team standings" : "Who’s ahead?"}</h1>
        <p className="lede">{left === 1 ? "Next up: the Final Countdown" : `${plural(left, "question")} to go`}</p>
      </div>
      <Leaderboard key={view.question!.id} view={view} />
    </div>
  );
}

function StagePodium({ view, send }: RoomProps) {
  const rows = rowsOf(view).sort((a, b) => a.rank - b.rank || b.score - a.score), top = rows.slice(0, 3);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [beat, setStep] = useState(0);
  const step = reduced ? 3 : beat;
  useEffect(() => {
    if (reduced) return;
    const timers = [
      window.setTimeout(() => { setStep(1); if (top[2]) cue.climb(0); }, 220),
      window.setTimeout(() => { setStep(2); if (top[1]) cue.climb(3); }, 780),
      window.setTimeout(() => { setStep(3); cue.fanfare(); fx.confetti(180); }, 1_500),
      window.setTimeout(() => fx.pop(innerWidth * .4, innerHeight * .52, 1.1), 1_850),
    ];
    return () => timers.forEach(clearTimeout);
  }, [reduced]);
  const winners = top.filter(({ rank }) => rank === 1), winner = winners[0];
  const best = (score: (player: RoomView["players"][number]) => number) => [...view.players].sort((a, b) => score(b) - score(a))[0];
  const streaker = best((player) => player.bestStreak), sharp = best((player) => player.correct), mvp = best((player) => player.score);
  const teams = view.settings.mode === "teams";
  return (
    <div className="podium" data-step={step}>
      <div className="podium-main">
        <h1 className="headline huge">{step < 3 || !winner ? "And the winner is…" : winners.length > 1 ? "It’s a tie at the top!" : `2026 belongs to ${winner.name}!`}</h1>
        <ol className="plinths">
          {[1, 0, 2].map((at) => {
            const row = top[at];
            return row && <Riser key={row.id} row={row} place={at + 1} up={step >= 3 - at} />;
          })}
        </ol>
      </div>
      <aside className="podium-side">
        <img src={corkerToast} alt="Corker raising a glass" width="640" height="813" />
        <ul className="awards">
          {teams && mvp && mvp.score > 0 && <li><CrownIcon size={22} /><span><b>{mvp.name}</b> takes MVP with {mvp.score.toLocaleString("en-US")}</span></li>}
          {streaker && streaker.bestStreak > 1 && <li><FlameIcon size={22} /><span><b>{streaker.name}</b> hit {streaker.bestStreak} straight</span></li>}
          {sharp && sharp.correct > 0 && <li><Cap ink="var(--cap-c)" mark="✓" size={24} /><span><b>{sharp.name}</b> got {sharp.correct} of {view.question!.total} right</span></li>}
        </ul>
        {view.you.isHost ? <Again view={view} send={send} /> : <p className="lede">{view.hostName ?? "The host"} can run it back. {plural(view.freshSelected, "fresh question")} left.</p>}
      </aside>
    </div>
  );
}

function Riser({ row, place, up }: { row: ReturnType<typeof rowsOf>[number]; place: number; up: boolean }) {
  const ref = useSpringStyle<HTMLLIElement>("--rise", up ? 1 : 0, { stiffness: 178, damping: .69 });
  return (
    <li ref={ref} data-place={place} data-up={up || undefined} style={{ "--ink": row.ink } as CSSProperties}>
      <span className="plinth-who">{row.cap}<b>{row.name}</b>{row.note}</span>
      <span className="plinth"><i>{row.rank}</i><small><Count value={row.score} /> points</small></span>
    </li>
  );
}
