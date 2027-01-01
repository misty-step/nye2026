import { pop, stagger } from "@misty-step/manaburn";
import { QRCodeDisplay } from "@parlor/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { RoomView } from "../../shared/protocol";
import { savedName } from "../api";
import { firstPop, runForRoom, waitingOn } from "../copy";
import { useFit } from "../feel";
import corkerLaunch from "../art/corker-launch.webp";
import corkerToast from "../art/corker-toast.webp";
import { fx } from "../fx";
import { cue, quiet } from "../kit";
import { Bottle, Flute, useClock } from "../ui/Bottle";
import { Cap, CHOICE_INKS, LETTERS, Wordmark } from "../ui/Cap";
import { Button, Count, HouseControls, plural } from "../ui/controls";
import { CategoryIcon, CrownIcon, FlameIcon, TvIcon } from "../ui/icons";
import {
  Again, clockOf, GameControls, Leaderboard, LockRow, Paused, PlayerCap, Pour, Roster, RoundNote, rowsOf, Setup, startBlock, Streak, TeamActions, usePicks, type RoomProps,
} from "./parts";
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
        <button type="button" className="mark-button" onClick={() => go("/")} aria-label="Corker home"><Wordmark /></button>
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
      <Paused view={view} send={send} />
    </main>
  );
}

function StageLobby({ view, send }: RoomProps) {
  const picks = usePicks({ view, send }), block = startBlock(view, picks), { you } = view, here = view.players.length;
  const before = useRef(here);
  useEffect(() => { if (here > before.current) cue.arrive(here); before.current = here; }, [here]);
  return (
    <div className="lobby">
      <section className="invite" aria-label="How to join">
        <div className="invite-label">
          <p className="invite-how">Scan to play, or go to <b>{location.host}</b></p>
          <QRCodeDisplay value={joinUrl(view.code)} label={`QR code to join room ${view.code}`} size={300} fgColor="#17141D" bgColor="transparent" className="qr" />
          <p className="invite-word">Room code</p>
          <p className="room-code" aria-label={`Room code ${[...view.code].join(" ")}`}>{[...view.code].map((letter, i) => <span key={i}>{letter}</span>)}</p>
        </div>
        <img src={corkerLaunch} alt="" className="invite-art" width="720" height="1064" />
      </section>
      <section className="lobby-main" aria-label="Players">
        <div className="lobby-head">
          <h1 className="headline">{here === 0 ? "Who’s in?" : here === 1 ? "One in. Who’s next?" : `${here} at the party`}</h1>
          <TeamActions view={view} send={send} />
          {you.isHost && (
            <label className="mb-switch tv-switch" title="Turn this off to play along on this screen">
              <input type="checkbox" checked={!you.isPlayer} onChange={(event) => send(event.currentTarget.checked ? { t: "stand" } : { t: "join", name: savedName() || "Host" })} />
              <span className="mb-switch-track" /><TvIcon /><span>Just the TV</span>
            </label>
          )}
        </div>
        {here === 0 && view.settings.mode === "solo"
          ? <div className="empty"><p className="empty-caps" aria-hidden="true">{[0, 1, 2, 3, 4].map((n) => <span key={n} style={{ "--i": n } as CSSProperties} />)}</p><p className="lede">Point a phone at the label. Your cap lands right here.</p></div>
          : <Roster view={view} send={send} />}
      </section>
      <section className="lobby-setup" aria-label="Game setup">
        {you.isHost ? (
          <>
            <Setup view={view} send={send} picks={picks} />
            <div className="launch">
              <RoundNote view={view} />
              <Button kind="gold" big className="start" disabled={block !== null} onClick={() => send({ t: "start" })}>{block ?? "Pop the cork"}</Button>
            </div>
          </>
        ) : <p className="lede">{view.hostName ?? "The host"} has the corkscrew. We start when they say so.</p>}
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
      <p className="eyebrow-big">{view.gameNumber > 1 ? `Round ${view.gameNumber}. All new questions.` : `${plural(view.settings.count, "question")}. One champion.`}</p>
      <div className="big-cap"><Cap ink="var(--cap-a)" mark="" /><p ref={number} className="giant">3</p></div>
      <p className="lede">{view.settings.mode === "teams" ? "Everyone answers. Your team scores its average." : "Right is good. Right and fast is better."}</p>
    </div>
  );
}

function StageReady({ view }: { view: RoomView }) {
  const q = view.question!, box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { stagger(box.current!.children, { gap: 90, distance: 26 }); cue.climb(3); }, []);
  return (
    <div className="center-stage" ref={box}>
      <div className="big-cap topic"><Cap ink={q.isFinal ? "var(--cap-a)" : CHOICE_INKS[q.number % 4]!} mark="" /><CategoryIcon icon={q.icon} size={62} /></div>
      <p className="eyebrow-big">{q.isFinal ? "Last question. Bets open next." : `Question ${q.number} of ${q.total}`}</p>
      <p className="giant giant-words">{q.isFinal ? "The Final Countdown" : q.categoryName}</p>
      <p className="ready-facts">{q.isFinal && <span>{q.categoryName}</span>}<Pour difficulty={q.difficulty} /></p>
    </div>
  );
}

function StageWager({ view, send }: RoomProps) {
  const me = view.players.find(({ id }) => id === view.you.id);
  return (
    <div className="wager-stage">
      <div>
        <p className="eyebrow-big">The Final Countdown: {view.question!.categoryName}</p>
        <h1 className="headline huge">How sure are you?</h1>
        <p className="lede">Bet any of your points before you see the question. Right pays the bet on top. Wrong drinks it.</p>
        <LockRow view={view} size={64} names sound />
        {me ? <WagerPanel view={view} send={send} me={me} /> : <p className="wager-wait">{view.answered === 0 ? "Place your bet on your phone." : waitingOn(view)}</p>}
      </div>
      <Bottle clock={clockOf(view)} label="Time left to bet" />
    </div>
  );
}

const promptSize = (prompt: string) => (prompt.length > 150 ? "s" : prompt.length > 95 ? "m" : prompt.length > 62 ? "l" : "xl");

function StageQuestion({ view, send }: RoomProps) {
  const q = view.question!, { reveal, you } = view, choices = useRef<HTMLDivElement>(null), bottle = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLImageElement>(null), blurb = useRef<HTMLDivElement>(null), prompt = useFit<HTMLHeadingElement>([q.prompt, reveal !== null]), aside = useFit<HTMLDivElement>([reveal !== null]);
  const open = reveal !== null;
  useLayoutEffect(() => { stagger(choices.current!.children, { gap: 80 }); }, []);
  useEffect(() => {
    if (!open) return;
    cue.pop();
    const box = bottle.current!.getBoundingClientRect(), neck = { x: box.left + box.width / 2, y: box.top + box.height * 0.3 };
    fx.pop(neck.x, neck.y, 1.5);
    fx.gold(neck.x, neck.y, 90, 1.25);
    stagger([blurb.current!], { distance: 30 });
    // The gold lands on the answer a beat after it leaves the bottle.
    const answer = choices.current!.querySelector("[data-right] .choice-cap")?.getBoundingClientRect();
    const spill = answer && window.setTimeout(() => fx.gold(answer.left + answer.width / 2, answer.top + answer.height / 2, 46, 0.6), 190);
    if (quiet()) return;
    // Corker leaves the bottle and clears the top of the screen. The bottle kicks back.
    const flight = flyer.current!.animate([
      { transform: "translate(0, 0) scale(.3) rotate(8deg)", opacity: 1 },
      { transform: "translate(-34vw, -46vh) scale(1.1) rotate(-22deg)", opacity: 1, offset: 0.62 },
      { transform: "translate(-62vw, -115vh) scale(1.2) rotate(-38deg)", opacity: 1 },
    ], { duration: 1_250, easing: "cubic-bezier(.16,.72,.4,1)" });
    const recoil = bottle.current!.querySelector(".bottle")!.animate(
      [{ translate: "0 0" }, { translate: "0 34px", offset: 0.1 }, { translate: "0 -9px", offset: 0.38 }, { translate: "0 3px", offset: 0.66 }, { translate: "0 0" }],
      { duration: 720, easing: "ease-out" });
    return () => { clearTimeout(spill); flight.cancel(); recoil.cancel(); };
  }, [open]);
  const most = reveal ? Math.max(1, reveal.counts.reduce((a, b) => a + b, 0)) : 1;
  const first = reveal && firstPop(view);
  return (
    <div className="ask" data-open={open || undefined}>
      <div className="ask-main">
        <p className="ask-facts"><span>{q.isFinal ? "The Final Countdown" : `${q.number} of ${q.total}`}</span><span><CategoryIcon icon={q.icon} size={22} />{q.categoryName}</span><Pour difficulty={q.difficulty} /></p>
        <div className="prompt-box"><h1 ref={prompt} className="prompt" data-size={promptSize(q.prompt)}>{q.prompt}</h1></div>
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
                    <Flute share={count / most} count={count} delay={260 + index * 110} ink={CHOICE_INKS[index]!} label={`${plural(count, "person", "people")} picked this`} />
                  </>
                )}
              </>
            );
            const look = { className: "choice", style: { "--ink": CHOICE_INKS[index], "--i": index } as CSSProperties, "data-right": right || undefined, "data-wrong": (reveal && !right) || undefined, "data-mine": you.answer === index || undefined };
            return you.isPlayer && !reveal
              ? <button key={index} type="button" data-press="" {...look} disabled={you.answer !== null} onClick={() => { cue.lock(); send({ t: "answer", question: q.id, choice: index }); }}>{body}</button>
              : <div key={index} {...look}>{body}</div>;
          })}
        </div>
        <div className="ask-foot">
          {first
            ? <div ref={(node) => { blurb.current = node; aside.current = node; }} className="blurb"><p>{reveal.blurb}</p><small>{first.name && <><b>{first.name}</b> </>}{first.line} <span>Source: {reveal.source}</span></small></div>
            : <div className="locks"><LockRow view={view} size={46} sound />
                <p>{view.answered === 0 ? "Answer on your phone" : <><b>{view.answered}</b> of {Math.max(view.answered, view.expected)} locked in</>}</p></div>}
        </div>
      </div>
      <div className="ask-bottle" ref={bottle}>
        <Bottle clock={clockOf(view)} popped={open} label={open ? "The cork has popped" : "Time left to answer"} />
        <img ref={flyer} src={corkerLaunch} alt="" className="flyer" width="720" height="1064" />
      </div>
    </div>
  );
}

/** One line about the room worth saying out loud. */
function shoutout(view: RoomView) {
  const hot = [...view.players].sort((a, b) => b.streak - a.streak || b.score - a.score)[0];
  if (hot && hot.streak >= 3) return <Streak n={hot.streak}>{runForRoom(hot.name, hot.streak)}</Streak>;
  const teams = view.settings.mode === "teams";
  const climb = [...(teams ? view.teams : view.players)].sort((a, b) => (b.lastRank - b.rank) - (a.lastRank - a.rank))[0];
  const up = climb ? climb.lastRank - climb.rank : 0;
  return climb && up > 1 ? `${climb.name} just jumped ${up} places.` : null;
}

function StageStandings({ view }: { view: RoomView }) {
  const left = view.question!.total - view.question!.number, shout = shoutout(view);
  return (
    <div className="standings">
      <div className="standings-head">
        <h1 className="headline huge">{left === 1 ? "One pour left" : view.settings.mode === "teams" ? "How the teams stand" : "The pecking order"}</h1>
        <div className="standings-say">{shout && <p className="shout">{shout}</p>}<p className="lede">{left === 1 ? "You can bet the lot on the last one." : `${plural(left, "question")} to go`}</p></div>
      </div>
      <Leaderboard key={view.question!.id} view={view} />
    </div>
  );
}

function StagePodium({ view, send }: RoomProps) {
  const rows = rowsOf(view).sort((a, b) => a.rank - b.rank || b.score - a.score), top = rows.slice(0, 3);
  const [step, setStep] = useState(() => (quiet() ? 3 : 0)), champion = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (quiet()) return cue.fanfare();
    const timers = [
      window.setTimeout(() => { setStep(1); cue.climb(0); }, 500),
      window.setTimeout(() => { setStep(2); cue.climb(3); }, 1_300),
      window.setTimeout(() => cue.roll(850), 1_800),
      window.setTimeout(() => {
        setStep(3); cue.fanfare(); fx.confetti(200);
        const box = champion.current?.getBoundingClientRect(), x = box ? box.left + box.width / 2 : innerWidth * 0.36;
        fx.pop(x, innerHeight * 0.5, 1.4); fx.gold(x, innerHeight * 0.42, 130, 1.3);
      }, 2_700),
      window.setTimeout(() => fx.confetti(140), 4_200),
      window.setTimeout(() => fx.confetti(120), 6_200),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);
  const winners = top.filter(({ rank }) => rank === 1), winner = winners[0];
  const best = (score: (player: RoomView["players"][number]) => number) => [...view.players].sort((a, b) => score(b) - score(a))[0];
  const streaker = best((player) => player.bestStreak), sharp = best((player) => player.correct), mvp = best((player) => player.score);
  const teams = view.settings.mode === "teams";
  return (
    <div className="podium" data-step={step}>
      <div className="podium-main">
        <h1 className="headline huge">{step < 3 || !winner ? "And 2026 belongs to…" : winner.score === 0 ? "Nobody scored. Blame the champagne." : winners.length > 1 ? "A tie! Split the bottle." : `2026 belongs to ${winner.name}!`}</h1>
        <ol className="plinths">
          {[1, 0, 2].map((at) => {
            const row = top[at], run = teams ? 0 : view.players.find(({ id }) => id === row?.id)?.bestStreak ?? 0;
            return row ? (
              <li key={row.id} ref={at === 0 ? champion : undefined} data-place={at + 1} data-up={step >= 3 - at || undefined} style={{ "--ink": row.ink } as CSSProperties}>
                <span className="plinth-who">{row.cap}<b>{row.name}</b>{teams ? row.note : run >= 3 && <Streak n={run}>{run} straight</Streak>}</span>
                <span className="plinth"><i>{row.rank}</i><small><Count value={row.score} /> points</small></span>
              </li>
            ) : null;
          })}
        </ol>
      </div>
      <aside className="podium-side">
        <img src={corkerToast} alt="Corker raising a glass" width="640" height="813" />
        <ul className="awards">
          {teams && mvp && mvp.score > 0 && <li><CrownIcon size={22} /><span><b>{mvp.name}</b> carried it: {mvp.score.toLocaleString("en-US")} points</span></li>}
          {streaker && streaker.bestStreak > 1 && <li><FlameIcon size={22} /><span><b>{streaker.name}</b> ran hottest: {streaker.bestStreak} straight</span></li>}
          {sharp && sharp.correct > 0 && <li><Cap ink="var(--cap-c)" mark="✓" size={24} /><span><b>{sharp.name}</b> knew the most: {sharp.correct} of {view.question!.total}</span></li>}
        </ul>
        {view.you.isHost ? <Again view={view} send={send} /> : <p className="lede">{view.hostName ?? "The host"} can run it back. {plural(view.freshTotal, "fresh question")} still on ice.</p>}
      </aside>
    </div>
  );
}
