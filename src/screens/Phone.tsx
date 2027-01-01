import { pop, shake, spark, stagger } from "@misty-step/manaburn";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { TIMERS, type PlayerView } from "../../shared/protocol";
import { streakMultiplier } from "../../shared/scoring";
import corkerFlat from "../art/corker-flat.webp";
import corkerLaunch from "../art/corker-launch.webp";
import corkerToast from "../art/corker-toast.webp";
import { right as cheerFor, runForYou, waitingOn, wrong as sighFor } from "../copy";
import { haptic } from "../feel";
import { fx } from "../fx";
import { cue, quiet } from "../kit";
import { Fuse, useClock } from "../ui/Bottle";
import { Cap, CHOICE_INKS, LETTERS, Wordmark } from "../ui/Cap";
import { Button, Count, HouseControls, Icon, ordinal, plural, points, Range } from "../ui/controls";
import { CategoryIcon, CrownIcon } from "../ui/icons";
import {
  Again, CheerBar, clockOf, GameControls, NameForm, Paused, PlayerCap, Pour, Roster, RoundNote, Setup, startBlock, Streak, TeamActions, usePicks, type RoomProps,
} from "./parts";

type Mine = RoomProps & { me: PlayerView };

export function Phone({ view, send, go }: RoomProps & { go: (path: string) => void }) {
  const me = view.players.find(({ id }) => id === view.you.id);
  useEffect(() => { fx.fizz(view.phase === "lobby" || view.phase === "podium" ? 0.7 : 0.25); }, [view.phase]);
  if (!me) return <Join view={view} send={send} />;
  const team = view.teams.find(({ id }) => id === me.teamId), rank = team?.rank ?? me.rank, inGame = view.phase !== "lobby";
  const field = team ? view.teams.length : view.players.length;
  return (
    <main className="phone" data-phase={view.phase}>
      <header className="phone-bar">
        {inGame ? (
          <>
            <span className="rank-pill" aria-label={`You are ${ordinal(rank)} of ${field}`}><PlayerCap player={me} size={30} /><b>{ordinal(rank)}</b><small>of {field}</small></span>
            {me.streak > 1 && <Streak key={me.streak} n={me.streak} />}
            <span className="phone-score"><Count value={me.score} /></span>
          </>
        ) : <Wordmark />}
        <HouseControls />
      </header>
      {view.phase === "lobby" && <PhoneLobby view={view} send={send} me={me} go={go} />}
      {view.phase === "countdown" && <PhoneCountdown view={view} />}
      {view.phase === "ready" && <PhoneReady key={view.question!.id} view={view} />}
      {view.phase === "wager" && <div className="phone-body wager-phone"><Fuse clock={clockOf(view)} sound={view.screens === 0} nudge={view.you.wager === null && me.score > 0} /><h1 className="headline">The Final Countdown</h1><p className="wager-topic"><span><CategoryIcon icon={view.question!.icon} />{view.question!.categoryName}</span><Pour difficulty={view.question!.difficulty} /></p><WagerPanel view={view} send={send} me={me} /></div>}
      {view.phase === "question" && <Answer key={view.question!.id} view={view} send={send} me={me} />}
      {view.phase === "reveal" && <Result key={view.question!.id} view={view} send={send} me={me} />}
      {view.phase === "standings" && <PhoneStandings view={view} send={send} me={me} />}
      {view.phase === "podium" && <PhonePodium view={view} send={send} me={me} />}
      {view.you.isHost && inGame && view.phase !== "podium" && <footer className="host-bar"><span>You’re hosting</span><GameControls view={view} send={send} /></footer>}
      <Paused view={view} send={send} />
    </main>
  );
}

function Join({ view, send }: RoomProps) {
  const running = view.phase !== "lobby";
  return (
    <main className="phone join">
      <header className="phone-bar"><Wordmark /><HouseControls /></header>
      <div className="join-body">
        <img src={corkerLaunch} alt="" width="720" height="1064" />
        <div className="ticket">
          <p className="join-room">Room <b>{view.code}</b></p>
          <NameForm action={view.you.isHost ? "Open the bar" : running ? "Jump in" : "I’m in"} onSubmit={(name) => send({ t: "join", name })} />
          {running && <p className="fine">They started without you. You’re in from the next question.</p>}
        </div>
      </div>
    </main>
  );
}

function PhoneLobby({ view, send, me, go }: Mine & { go: (path: string) => void }) {
  const picks = usePicks({ view, send }), block = startBlock(view, picks), { settings } = view, url = `${location.origin}/${view.code}`;
  const [copied, setCopied] = useState(false);
  const invite = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Corker", text: `Join our New Year’s Eve trivia. Room ${view.code}.`, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2_000); }
    } catch { /* closed the share sheet */ }
  };
  const teams = settings.mode === "teams", team = view.teams.find(({ id }) => id === me.teamId);
  return (
    <div className="phone-body phone-lobby">
      <section className="ticket in-card">
        <PlayerCap player={me} size={76} />
        <div><h1 className="headline">You’re in, {me.name}.</h1><p className="lede">{team ? <>Pouring for <b className="plain">{team.name}</b></> : <>Room <b>{view.code}</b></>}</p></div>
      </section>
      <CheerBar send={send} />
      {view.you.isHost ? (
        <section className="host-panel">
          <div className="host-invite">
            <Button kind="secondary" onClick={() => void invite()}>{copied ? "Link copied" : "Invite people"}</Button>
            <p className="fine">Got a TV? Open <b>{location.host}/tv/{view.code}</b> on it.</p>
          </div>
          <Setup view={view} send={send} picks={picks} phone />
        </section>
      ) : (
        <p className="waiting"><b>{view.hostName ?? "The TV"}</b> has the corkscrew. {settings.count} questions, {TIMERS[settings.timer].seconds} seconds each.{teams && !team && " Pick your team while you wait."}</p>
      )}
      <div className="roster-head"><h2 className="title">{teams ? (team ? "The teams" : "Pick your team") : plural(view.players.length, "player")}</h2></div>
      <Roster view={view} send={send} />
      <TeamActions view={view} send={send} />
      <button type="button" className="text-button leave" onClick={() => { send({ t: "leave" }); go("/"); }}>Leave this room</button>
      {view.you.isHost && <div className="start-dock"><RoundNote view={view} /><Button kind="gold" big disabled={block !== null} onClick={() => { haptic([12, 40, 12]); send({ t: "start" }); }}>{block ?? "Pop the cork"}</Button></div>}
    </div>
  );
}

function PhoneCountdown({ view }: { view: RoomProps["view"] }) {
  const number = useRef<HTMLParagraphElement>(null), last = useRef(0);
  useClock(clockOf(view), (_, seconds) => {
    const n = Math.min(3, seconds);
    if (n === last.current || !number.current) return;
    last.current = n;
    number.current.textContent = n > 0 ? String(n) : "Pop!";
    pop(number.current, { scale: 1.2 });
    haptic(n > 0 ? 12 : [20, 30, 50]);
  });
  return <div className="phone-body center"><p className="lede">Glass down. Thumbs up.</p><p ref={number} className="giant">3</p></div>;
}

function PhoneReady({ view }: { view: RoomProps["view"] }) {
  const q = view.question!, box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { stagger(box.current!.children, { gap: 70 }); }, []);
  return (
    <div className="phone-body center" ref={box}>
      <p className="lede">{q.isFinal ? "Last one. Make it count." : `Question ${q.number} of ${q.total}`}</p>
      <p className="headline huge">{q.isFinal ? "The Final Countdown" : q.categoryName}</p>
      <CategoryIcon icon={q.icon} size={52} />
      <Pour difficulty={q.difficulty} />
    </div>
  );
}

function Answer({ view, send }: Mine) {
  const q = view.question!, { you } = view, box = useRef<HTMLDivElement>(null);
  // Show the lock on the tap itself, and let the room confirm it.
  const [tapped, setTapped] = useState<number | null>(null), mine = you.answer ?? tapped;
  useLayoutEffect(() => { stagger(box.current!.children, { gap: 45 }); }, []);
  const choose = (index: number, button: HTMLButtonElement) => {
    if (mine !== null) return;
    setTapped(index);
    send({ t: "answer", question: q.id, choice: index });
    cue.lock();
    cue.clink(index);
    haptic([12, 30, 24]);
    pop(button, { scale: 1.04 });
    void spark(button.querySelector(".cap-seat")!, { count: 18, spread: 110 });
  };
  return (
    <div className="phone-body answer">
      <Fuse clock={clockOf(view)} sound={view.screens === 0} nudge={mine === null} />
      <h1 className="phone-prompt" data-long={q.prompt.length > 110 || undefined}>{q.prompt}</h1>
      <div className="thumbs" ref={box} data-locked={mine !== null || undefined}>
        {q.choices.map((choice, index) => (
          <button key={index} type="button" className="thumb" data-press="" style={{ "--ink": CHOICE_INKS[index] } as CSSProperties}
            data-mine={mine === index || undefined} data-long={choice.length > 30 || undefined} aria-pressed={mine === index} disabled={mine !== null && mine !== index}
            onClick={(event) => choose(index, event.currentTarget)}>
            <span className="cap-seat"><Cap ink={CHOICE_INKS[index]!} mark={LETTERS[index]!} /></span><span className="thumb-text">{choice}</span>
            {mine === index && <span className="sealed"><Icon name="lock" size={15} />Locked</span>}
          </button>
        ))}
      </div>
      <div className="lock-note" role="status">
        {mine === null ? <p>Tap to lock it in. No take-backs.</p>
          : <><ul className="wait-caps" aria-hidden="true">{view.players.slice(0, 9).map((player) => <li key={player.id} data-locked={player.locked || player.id === you.id || undefined}><PlayerCap player={player} size={24} /></li>)}</ul><p>{waitingOn(view)}</p></>}
      </div>
    </div>
  );
}

export function WagerPanel({ view, send, me }: Mine) {
  const [percent, setPercent] = useState(50), locked = view.you.wager !== null, bet = Math.round((me.score * percent) / 100);
  const notch = useRef(5);
  const pour = (next: number) => {
    setPercent(next);
    // The room fizzes with the size of the bet, and every tenth is a click under the thumb.
    fx.fizz(0.2 + next / 125);
    const now = Math.round(next / 10);
    if (now !== notch.current) { notch.current = now; cue.climb(now); haptic(5); }
  };
  if (me.score === 0) return <p className="wager-note">Nothing in the glass, so nothing to lose. A right answer still scores.</p>;
  if (locked) return <div className="wager-locked"><p className="wager-big">{view.you.wager!.toLocaleString("en-US")}</p><p className="lede">{view.you.wager === 0 ? "Keeping the cork in. Sensible." : view.you.wager === me.score ? "All of it. Respect." : "Poured. No take-backs."}</p><p className="fine">{waitingOn(view)}</p></div>;
  return (
    <div className="wager" data-all={percent === 100 || undefined}>
      <p className="wager-big" aria-live="off" style={{ "--heat": percent / 100 } as CSSProperties}>{bet.toLocaleString("en-US")}</p>
      <p className="wager-of">of your {me.score.toLocaleString("en-US")} points</p>
      <Range value={percent} min={0} max={100} step={5} aria-label="How much to bet" aria-valuetext={`${bet} points`}
        onChange={pour} />
      <div className="wager-quick">{[0, 25, 50, 100].map((value) => <button key={value} type="button" data-mb-press="" className="mb-pill mb-pill-secondary" aria-pressed={percent === value} onClick={() => pour(value)}>{value === 0 ? "None" : value === 100 ? "All in" : `${value}%`}</button>)}</div>
      <p className="wager-odds"><span>Get it right <b>{(me.score + bet).toLocaleString("en-US")} and up</b></span><span>Get it wrong <b>{(me.score - bet).toLocaleString("en-US")}</b></span></p>
      <Button kind="gold" big onClick={() => { send({ t: "wager", question: view.question!.id, percent }); cue.lock(); cue.clink(5); haptic([12, 30, 24]); }}>{percent === 100 ? "Bet the lot" : percent === 0 ? "Bet nothing" : `Bet ${bet.toLocaleString("en-US")}`}</Button>
      <p className="fine">Run out of time and you bet nothing.</p>
    </div>
  );
}

function Result({ view, send, me }: Mine) {
  const { result } = view.you, reveal = view.reveal!, q = view.question!, art = useRef<HTMLImageElement>(null), lines = useRef<HTMLUListElement>(null);
  const quickest = reveal.fastestId === me.id && view.players.length > 1;
  const run = runForYou(me.streak);
  const right = result?.correct === true;
  useEffect(() => {
    if (!result) return;
    if (right) {
      cue.right();
      haptic([20, 40, 60]);
      pop(art.current!, { scale: 1.16 });
      fx.pop(innerWidth / 2, innerHeight * 0.34, 0.8);
      fx.gold(innerWidth / 2, innerHeight * 0.26, 44, 0.7);
      if (me.streak >= 3) fx.confetti(50);
    } else { cue.wrong(); shake(art.current!); haptic(70); }
    stagger(lines.current?.children ?? [], { gap: 80 });
  }, []);
  const parts = result && ([["Right answer", result.base], ["Speed", result.speed], [`Streak bonus, ×${streakMultiplier(me.streak).toFixed(1)}`, result.streakBonus], ["Bet", result.wager]] as const).filter(([, n]) => n !== 0);
  return (
    <div className="phone-body result" data-right={right || undefined}>
      <img ref={art} src={right ? corkerToast : corkerFlat} alt="" width="420" height="540" />
      <h1 className="headline huge">{!result ? "You’re in from the next one." : right ? cheerFor(q.number) : result.answered ? sighFor(q.number) : "The cork beat you."}</h1>
      {result && (result.delta !== 0 || right) && <p className="result-points" data-bad={result.delta < 0 || undefined}><Count value={result.delta} from={0} signed /></p>}
      {right && (quickest || run) && <p className="shout">{run ? <Streak n={me.streak}>{run}</Streak> : null}{quickest && <span className="quickest">First to pop it{reveal.fastestMs !== null && `, in ${(reveal.fastestMs / 1_000).toFixed(1)}s`}</span>}</p>}
      {parts && parts.length > 0 && <ul ref={lines} className="result-parts">{parts.map(([name, n]) => <li key={name}><span>{name}</span><b>{points(n)}</b></li>)}</ul>}
      {!right && <p className="result-answer"><Cap ink={CHOICE_INKS[reveal.answer]!} mark={LETTERS[reveal.answer]!} size={40} /><b>{q.choices[reveal.answer]}</b></p>}
      <p className="result-blurb">{reveal.blurb}</p>
      <CheerBar send={send} />
    </div>
  );
}

function PhoneStandings({ view, send, me }: Mine) {
  const team = view.teams.find(({ id }) => id === me.teamId);
  const rank = team?.rank ?? me.rank, last = team?.lastRank ?? me.lastRank, score = team?.score ?? me.score;
  const ahead = [...(team ? view.teams : view.players)].filter((row) => row.score > score).sort((a, b) => a.score - b.score)[0];
  const chasing = [...(team ? view.teams : view.players)].filter((row) => row.score <= score && row.id !== (team?.id ?? me.id)).sort((a, b) => b.score - a.score)[0];
  return (
    <div className="phone-body center standing">
      <p className="lede">{team ? team.name : rank < last ? `Up ${last - rank}. Keep pouring.` : rank > last ? `Down ${rank - last}. Shake it off.` : rank === 1 ? "Still on top" : "Holding at"}</p>
      <p className="giant">{ordinal(rank)}</p>
      <p className="standing-score"><Count value={score} /> points</p>
      <p className="lede">{ahead ? <><b>{(ahead.score - score).toLocaleString("en-US")}</b> behind {ahead.name}.{ahead.score - score < 900 && " One fast answer could do it."}</> : chasing ? <>{score === chasing.score ? <>Dead level with <b>{chasing.name}</b></> : <><b>{(score - chasing.score).toLocaleString("en-US")}</b> clear of {chasing.name}</>}</> : "Out in front"}</p>
      {team && team.mvpId && <p className="mvp"><CrownIcon size={18} />{team.mvpId === me.id ? "You’re" : `${view.players.find(({ id }) => id === team.mvpId)?.name} is`} your team’s MVP</p>}
      <CheerBar send={send} />
    </div>
  );
}

function PhonePodium({ view, send, me }: Mine) {
  const team = view.teams.find(({ id }) => id === me.teamId), rank = team?.rank ?? me.rank;
  const mvp = [...view.players].sort((a, b) => b.score - a.score)[0];
  useEffect(() => {
    // Wait for the TV's drumroll, so phones don't give it away.
    const timer = window.setTimeout(() => { if (rank === 1) { fx.confetti(110); fx.gold(innerWidth / 2, innerHeight * 0.3, 90); cue.right(); haptic([40, 60, 40, 60, 120]); } }, 2_700);
    return () => clearTimeout(timer);
  }, []);
  const [shown, setShown] = useState(quiet);
  useEffect(() => { const timer = window.setTimeout(() => setShown(true), 2_700); return () => clearTimeout(timer); }, []);
  return (
    <div className="phone-body result podium-phone">
      {!shown ? <p className="headline huge drumroll">{view.screens > 0 ? "Eyes on the TV…" : "And 2026 belongs to…"}</p> : (
        <>
          <img src={rank <= 3 ? corkerToast : corkerFlat} alt="" width="420" height="540" />
          <h1 className="headline huge">{rank === 1 ? "2026 is yours!" : `You finished ${ordinal(rank)}.`}</h1>
          <p className="lede">{team ? <><b>{team.name}</b> with {team.score.toLocaleString("en-US")}. You scored {me.score.toLocaleString("en-US")}.</> : <><b>{me.score.toLocaleString("en-US")}</b> points</>}</p>
          {team && mvp?.id === me.id && me.score > 0 && <p className="mvp"><CrownIcon size={18} />You outscored the whole room</p>}
          <ul className="result-parts"><li><span>Right answers</span><b>{me.correct} of {view.question!.total}</b></li><li><span>Best run</span><b>{me.bestStreak} straight</b></li></ul>
          <CheerBar send={send} />
          {view.you.isHost ? <Again view={view} send={send} /> : <p className="waiting"><b>{view.hostName ?? "The TV"}</b> can run it back. {plural(view.freshTotal, "fresh question")} still on ice.</p>}
        </>
      )}
    </div>
  );
}
