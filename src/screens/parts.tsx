import { cancelSpringTask, runSprings, snapSpring, springFromRatio, stepSpring, type Spring } from "@misty-step/manaburn";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  CHEER_FACES, CHEERS, MAX_TEAMS, NAME_LENGTH, QUESTION_COUNTS, TEAM_NAME_LENGTH, TIMERS,
  type PlayerView, type QuestionView, type RoomView, type TeamView, type TimerPreset,
} from "../../shared/protocol";
import { saveName, savedName } from "../api";
import { POURS, roundLength } from "../copy";
import { haptic, useShuffle } from "../feel";
import { cue, quiet } from "../kit";
import { Cap, CHOICE_INKS, initials, seatInk, teamInk } from "../ui/Cap";
import { Button, Count, Icon, plural, points, Segment } from "../ui/controls";
import { CategoryIcon, CrownIcon, FlameIcon, RemoveIcon, ShuffleIcon } from "../ui/icons";
import type { Clock } from "../ui/Bottle";
import type { Send } from "../useRoom";

export interface RoomProps { view: RoomView; send: Send }

export const clockOf = (view: RoomView): Clock => ({
  start: view.phaseStartedAt, deadline: view.deadline, held: view.paused ? view.remaining : null,
});
export const PlayerCap = ({ player, size }: { player: PlayerView; size?: number }) =>
  <Cap ink={seatInk(player.seat)} mark={initials(player.name)} size={size} dim={player.presence !== "present"} />;

/** The strength of a question, in measures. */
export const Pour = ({ difficulty }: { difficulty: QuestionView["difficulty"] }) => {
  const { label, level } = POURS[difficulty];
  return <span className="pour"><i aria-hidden="true">{[1, 2, 3].map((n) => <s key={n} data-full={n <= level || undefined} />)}</i>{label}</span>;
};
/** A run of right answers. It burns brighter the longer it gets. */
export const Streak = ({ n, children }: { n: number; children?: ReactNode }) =>
  <span className="streak" data-heat={n >= 5 ? 3 : n >= 3 ? 2 : 1}><span className="ember"><FlameIcon size={16} /></span>{children ?? n}</span>;

export function NameForm({ action, onSubmit }: { action: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(savedName);
  return (
    <form className="name-form" onSubmit={(event) => {
      event.preventDefault();
      const clean = name.trim();
      if (!clean) return;
      saveName(clean);
      cue.clink();
      onSubmit(clean);
    }}>
      <label htmlFor="name">Your name</label>
      <input id="name" className="mb-input" value={name} maxLength={NAME_LENGTH} autoComplete="given-name" enterKeyHint="go"
        placeholder="Who’s playing?" onChange={(event) => setName(event.currentTarget.value)} />
      <Button type="submit" kind="gold" big disabled={!name.trim()}>{action}</Button>
    </form>
  );
}

/* ---- Who's here ---- */

const PRESENCE_WORDS = { present: "", away: "Stepped out", stale: "Gone" } as const;

export function PlayerChip({ player, view, send }: RoomProps & { player: PlayerView }) {
  const mine = player.id === view.you.id;
  return (
    <li className="chip" data-piece={player.id} data-presence={player.presence}>
      <PlayerCap player={player} />
      <span className="chip-name"><span>{player.name}</span>{mine && <small>You</small>}{player.isHost && <small>Host</small>}
        {player.presence !== "present" && <small>{PRESENCE_WORDS[player.presence]}</small>}</span>
      {view.you.isHost && !mine && view.phase === "lobby" && (
        <span className="chip-tools">
          <button type="button" className="mb-icon tool" title={`Make ${player.name} the host`} aria-label={`Make ${player.name} the host`} onClick={() => send({ t: "host", id: player.id })}><CrownIcon size={16} /></button>
          <button type="button" className="mb-icon tool" title={`Remove ${player.name}`} aria-label={`Remove ${player.name}`} onClick={() => send({ t: "remove", id: player.id })}><RemoveIcon size={16} /></button>
        </span>
      )}
    </li>
  );
}

/** Set by the tap that starts a team, and spent by the card that answers it. */
let namingNext = false;

export function TeamCard({ team, view, send }: RoomProps & { team: TeamView }) {
  const [draft, setDraft] = useState<string | null>(null);
  const me = view.players.find(({ id }) => id === view.you.id), mine = me?.teamId === team.id;
  const members = view.players.filter(({ teamId }) => teamId === team.id);
  const save = () => {
    if (draft?.trim() && draft !== team.name) send({ t: "team.rename", id: team.id, name: draft });
    setDraft(null);
  };
  // Start a team and its name is ready to type over. Ignore it and the name stays.
  useEffect(() => { if (mine && namingNext) { namingNext = false; setDraft(team.name); } }, [mine]);
  const joinable = me !== undefined && !mine;
  return (
    <section className="team" data-mine={mine || undefined} data-press={joinable || undefined} style={{ "--team": teamInk(team.hue) } as CSSProperties}>
      <header>
        {draft === null
          ? <h3>{team.name}</h3>
          : <form onSubmit={(event) => { event.preventDefault(); save(); }}>
              <input className="mb-input" aria-label="Team name" value={draft} maxLength={TEAM_NAME_LENGTH} autoFocus enterKeyHint="done"
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => setDraft(event.currentTarget.value)} onBlur={save} />
              <Button type="submit" onPointerDown={(event) => event.preventDefault()}>Save</Button>
            </form>}
        {draft === null && (mine || view.you.isHost) && (
          <button type="button" className="mb-icon tool" title="Rename" aria-label={`Rename ${team.name}`} onClick={() => setDraft(team.name)}><Icon name="edit" size={16} /></button>
        )}
        {draft === null && view.you.isHost && view.teams.length > 2 && (
          <button type="button" className="mb-icon tool" title="Remove" aria-label={`Remove ${team.name}`} onClick={() => send({ t: "team.remove", id: team.id })}><Icon name="x" size={16} /></button>
        )}
      </header>
      {members.length > 0
        ? <ul>{members.map((player) => <PlayerChip key={player.id} player={player} view={view} send={send} />)}</ul>
        : <p className="team-empty">Nobody yet. First one in picks the name.</p>}
      {/* The button covers the card, so the whole team is the target. */}
      {joinable && <button type="button" className="team-join" aria-label={`Join ${team.name}`} onClick={() => { namingNext = false; cue.clink(team.hue); send({ t: "team.join", id: team.id }); }}><span>{me.teamId ? "Switch" : "Join"}</span></button>}
    </section>
  );
}

export function TeamActions({ view, send }: RoomProps) {
  if (view.settings.mode !== "teams") return null;
  const { isHost, isPlayer } = view.you;
  return (
    <div className="team-actions">
      {isHost && <Button kind="secondary" disabled={view.players.length < 2} onClick={() => send({ t: "team.balance" })}><ShuffleIcon />Shuffle teams</Button>}
      {(isHost || isPlayer) && view.teams.length < MAX_TEAMS && (
        <Button kind={isHost ? "ghost" : "secondary"} onClick={() => { namingNext = !isHost; send({ t: "team.create" }); }}><Icon name="plus" />{isHost ? "Add a team" : "Start a new team"}</Button>
      )}
    </div>
  );
}

export function Roster({ view, send }: RoomProps) {
  const teams = view.settings.mode === "teams", root = useRef<HTMLDivElement>(null);
  const loose = teams ? view.players.filter((player) => !view.teams.some(({ id }) => id === player.teamId)) : view.players;
  // Names stay as big as the TV has room for, and step down only when someone would fall off it.
  useLayoutEffect(() => {
    const node = root.current!;
    for (const size of ["roomy", "snug", "packed", "packed crammed"]) { node.dataset.fit = size; if (node.scrollHeight <= node.clientHeight + 1) break; }
  });
  useShuffle(root);
  return (
    <div ref={root} className="roster">
      {teams && <div className="teams" data-count={view.teams.length}>{view.teams.map((team) => <TeamCard key={team.id} team={team} view={view} send={send} />)}</div>}
      {loose.length > 0 && (
        <div className="loose">
          {teams && <p className="fine">Still choosing. Stragglers join the smallest team.</p>}
          <ul className="chips">{loose.map((player) => <PlayerChip key={player.id} player={player} view={view} send={send} />)}</ul>
        </div>
      )}
    </div>
  );
}

/* ---- Setting up a round ---- */

export interface Picks { on: string[]; every: string[]; fresh: number; set: (next: string[]) => void; tap: (id: string) => void }
/**
 * Which categories are in play. A tap counts here at once and the room catches up,
 * so a fast run of taps never loses one. An empty rack stays on this screen: the
 * room always has something to pour.
 */
export function usePicks({ view, send }: RoomProps): Picks {
  const every = view.categories.map(({ id }) => id);
  const room = view.settings.categories.length ? view.settings.categories : every;
  const [draft, setDraft] = useState<string[] | null>(null);
  const agreed = draft !== null && draft.length > 0 && draft.join() === room.join();
  useEffect(() => {
    if (!draft?.length) return;
    if (agreed) return setDraft(null);
    // The line dropped, or someone else took over hosting. Follow the room.
    const timer = window.setTimeout(() => setDraft(null), 3_000);
    return () => clearTimeout(timer);
  }, [draft, agreed]);
  const on = draft ?? room;
  const set = (next: string[]) => {
    const ordered = every.filter((id) => next.includes(id));
    setDraft(ordered);
    if (ordered.length) send({ t: "settings", patch: { categories: ordered.length === every.length ? [] : ordered } });
  };
  return {
    on, every, set,
    fresh: view.categories.reduce((sum, { id, fresh }) => sum + (on.includes(id) ? fresh : 0), 0),
    // With everything on, a tap means "just this one". After that, taps add and remove.
    tap: (id) => set(on.length === every.length ? [id] : on.includes(id) ? on.filter((other) => other !== id) : [...on, id]),
  };
}

const timerOptions = (Object.keys(TIMERS) as TimerPreset[]).map((value) => ({ value, label: <>{TIMERS[value].label} <small>{TIMERS[value].seconds}s</small></> }));
const countOptions = QUESTION_COUNTS.map((value) => ({ value, label: String(value) }));

export function Setup({ view, send, picks, phone = false }: RoomProps & { picks: Picks; phone?: boolean }) {
  const { settings } = view, all = picks.on.length === picks.every.length;
  const set = (patch: Partial<typeof settings>) => send({ t: "settings", patch });
  const mode = (
    <div className="setup-row"><span>Play as</span>
      <Segment label="Play as" value={settings.mode} onChange={(mode) => set({ mode })}
        options={[{ value: "solo", label: "Free-for-all" }, { value: "teams", label: "Teams" }]} /></div>
  );
  return (
    <div className="setup">
      {!phone && mode}
      <div className="setup-row"><span>Questions</span>
        <Segment label="Questions" value={settings.count} options={countOptions} onChange={(count) => set({ count })} /></div>
      <div className="setup-row"><span>Time to answer</span>
        <Segment label="Time to answer" value={settings.timer} options={timerOptions} onChange={(timer) => set({ timer })} /></div>
      {view.categories.length > 1 && (
        <div className="categories" role="group" aria-label="Categories">
          <div className="rack-head">
            <span>Categories <small>{all ? `All ${picks.every.length}. Tap for just one.` : picks.on.length === 0 ? "None yet. Tap what you fancy." : `${picks.on.length} of ${picks.every.length}. Tap to add or drop.`}</small></span>
            <span className="rack-tools">
              <button type="button" disabled={all} onClick={() => picks.set(picks.every)}>Select all</button>
              <button type="button" disabled={picks.on.length === 0} onClick={() => picks.set([])}>Clear</button>
              <button type="button" disabled={all || picks.on.length === 0} title="Play everything except these" onClick={() => picks.set(picks.every.filter((id) => !picks.on.includes(id)))}>Flip</button>
            </span>
          </div>
          <div className="rack">
            {view.categories.map((category, index) => {
              const on = picks.on.includes(category.id);
              return (
                <button key={category.id} type="button" className="category" data-press="" aria-pressed={on} disabled={category.fresh === 0 && !on} title={category.tagline}
                  style={{ "--ink": CHOICE_INKS[(index + Math.floor(index / 4)) % 4] } as CSSProperties}
                  onClick={() => picks.tap(category.id)}>
                  <span className="category-cap"><CategoryIcon icon={category.icon} size={15} /></span><span className="category-name">{category.name}</span><small>{category.fresh || "Dry"}</small>
                </button>
              );
            })}
            <Fresh view={view} send={send} fresh={picks.fresh} empty={picks.on.length === 0} />
          </div>
        </div>
      )}
      {phone && mode}
    </div>
  );
}

/** The live count of questions nobody here has seen. */
export function Fresh({ view, send, fresh = view.freshSelected, empty = false }: RoomProps & { fresh?: number; empty?: boolean }) {
  return (
    <p className="fresh">
      <b><Count value={fresh} /></b>{" "}
      <span>
        {empty ? "questions. Pick a category."
          : fresh === 0 ? <>left. You drank it dry.{view.you.isHost && <> <button type="button" className="text-button" onClick={() => send({ t: "refill" })}>Refill the deck</button></>}</>
            : fresh < view.settings.count ? `fresh ${fresh === 1 ? "question" : "questions"}, so a short round.`
              : view.seenTotal > 0 ? "fresh questions. No repeats all night." : "fresh questions in play"}
      </span>
    </p>
  );
}

/** Will this round finish before the ball drops? On the last night of the year, that matters. */
export function RoundNote({ view }: { view: RoomView }) {
  const { minutes, end, midnight } = roundLength(view.settings.count, TIMERS[view.settings.timer].seconds);
  return (
    <p className="round-note">
      {midnight
        ? <><b>That runs past midnight.</b> Go shorter, or toast mid-question.</>
        : <><b>About {plural(minutes, "minute")}.</b> Pop now, done by {end}.</>}
    </p>
  );
}

export const startBlock = (view: RoomView, picks: Picks): string | null =>
  view.players.length === 0 ? "Waiting for a player"
    : picks.on.length === 0 ? "Pick a category"
      : picks.fresh === 0 ? "Deck’s dry"
        : view.settings.mode === "teams" && view.players.length < 2 ? "Teams need two players"
          : null;

export function CheerBar({ send }: { send: Send }) {
  return (
    <div className="cheer-bar" role="group" aria-label="Send a cheer to the room">
      {CHEERS.map((kind) => (
        <button key={kind} type="button" data-press="" aria-label={CHEER_FACES[kind].label} onClick={() => { if (kind === "clink") cue.clink(); send({ t: "cheer", kind }); }}>{CHEER_FACES[kind].face}</button>
      ))}
    </div>
  );
}

/** Caps that hop when their owner locks in. On the TV each one rings, a note higher every time. */
export function LockRow({ view, size, names = false, sound = false }: { view: RoomView; size: number; names?: boolean; sound?: boolean }) {
  const heard = useRef(view.answered);
  useEffect(() => {
    if (sound && view.answered > heard.current) cue.clink(view.answered - 1);
    heard.current = view.answered;
  }, [view.answered, sound]);
  return (
    <ul className={`lock-row ${names ? "" : "small"}`}>
      {view.players.map((player) => (
        <li key={player.id} data-locked={player.locked || undefined} title={player.name}>
          <PlayerCap player={player} size={size} />{names && <span>{player.name}</span>}
        </li>
      ))}
    </ul>
  );
}

/* ---- Scores ---- */

interface Row { id: string; name: string; score: number; before: number; rank: number; lastRank: number; delta: number; cap: ReactNode; note?: ReactNode; ink: string }
export function rowsOf(view: RoomView): Row[] {
  if (view.settings.mode === "teams") {
    return view.teams.map((team) => {
      const mvp = view.players.find(({ id }) => id === team.mvpId);
      return {
        id: team.id, name: team.name, score: team.score, before: team.score - team.delta, rank: team.rank, lastRank: team.lastRank, delta: team.delta,
        ink: teamInk(team.hue), cap: <Cap ink={teamInk(team.hue)} mark={initials(team.name)} />,
        note: mvp && <span className="mvp"><CrownIcon size={16} />{mvp.name}</span>,
      };
    });
  }
  return view.players.map((player) => ({
    id: player.id, name: player.name, score: player.score, before: player.score - player.delta, rank: player.rank, lastRank: player.lastRank, delta: player.delta,
    ink: seatInk(player.seat), cap: <PlayerCap player={player} />,
    note: player.streak > 1 && <Streak n={player.streak} />,
  }));
}

/**
 * Opens on the old order, then everyone climbs to where they belong. Each row is on
 * its own Manaburn spring: last place moves first, and a climber lifts off the table
 * in proportion to how fast it is going.
 */
export function Leaderboard({ view, limit = 8 }: { view: RoomView; limit?: number }) {
  const rows = rowsOf(view), [settled, setSettled] = useState(quiet), list = useRef<HTMLOListElement>(null);
  const springs = useRef(new Map<string, Spring>());
  useEffect(() => {
    if (settled) return;
    const timer = window.setTimeout(() => setSettled(true), 900);
    return () => clearTimeout(timer);
  }, []);
  const order = [...rows].sort((a, b) => settled ? a.rank - b.rank || b.score - a.score : a.lastRank - b.lastRank || b.before - a.before);
  const top = Math.max(1, ...rows.map(({ score, before }) => Math.max(score, before)));
  const shown = Math.min(limit, rows.length), places = order.map(({ id }) => id).join();
  useLayoutEffect(() => {
    const nodes = new Map([...list.current!.querySelectorAll<HTMLElement>("[data-row]")].map((node) => [node.dataset.row!, node]));
    const moves = order.map(({ id }, at) => {
      const node = nodes.get(id)!, spring = springs.current.get(id) ?? springFromRatio(130, 0.74, at * 100);
      springs.current.set(id, spring);
      const from = spring.t;
      spring.t = at * 100;
      return { node, spring, at, climbs: spring.t < from, wait: spring.t === from ? 0 : Math.max(0, shown - 1 - at) * 0.085, begun: spring.t === from };
    });
    const place = ({ node, spring }: (typeof moves)[number]) => {
      node.style.setProperty("--at", (spring.x / 100).toFixed(4));
      node.style.setProperty("--lift", Math.min(1, Math.max(0, -spring.v) / 520).toFixed(3));
    };
    if (quiet()) { for (const move of moves) { snapSpring(move.spring, move.at * 100); place(move); } return; }
    moves.forEach(place);
    const run = (dt: number) => {
      let still = true;
      for (const move of moves) {
        move.wait -= dt;
        if (move.wait > 0) { still = false; continue; }
        if (!move.begun) { move.begun = true; if (move.climbs && move.at < 5) cue.climb(8 - move.at); }
        if (stepSpring(move.spring, dt)) snapSpring(move.spring, move.at * 100); else still = false;
        place(move);
      }
      return still;
    };
    runSprings(run);
    return () => cancelSpringTask(run);
  }, [places]);
  return (
    <ol ref={list} className="board" style={{ "--rows": shown } as CSSProperties}>
      {rows.map((row) => {
        const at = order.indexOf(row), climbed = settled ? row.lastRank - row.rank : 0, score = settled ? row.score : row.before;
        return (
          <li key={row.id} data-row={row.id} className="board-row" data-hidden={at >= limit || undefined} data-climbed={climbed > 0 || undefined} data-lead={settled && row.rank === 1 || undefined}
            style={{ "--ink": row.ink, "--share": Math.max(0, score) / top, zIndex: climbed > 0 ? 2 : 1 } as CSSProperties}>
            <b className="board-rank">{settled ? row.rank : row.lastRank}</b>
            {row.cap}
            <span className="board-name"><span className="board-who">{row.name}</span>{row.note}{climbed > 0 && <span className="climb" aria-label={`Up ${climbed}`}>↑{climbed}</span>}</span>
            <span className="board-delta" data-bad={row.delta < 0 || undefined}>{settled && row.delta !== 0 ? points(row.delta) : ""}</span>
            <span className="board-score"><Count value={score} from={row.before} /></span>
          </li>
        );
      })}
      {rows.length > limit && <li className="board-more" style={{ "--at": shown } as CSSProperties}>and {rows.length - limit} more, plotting on their phones</li>}
    </ol>
  );
}

/** Rematch controls for whoever holds the host seat. */
export function Again({ view, send }: RoomProps) {
  const dry = view.freshSelected === 0;
  return (
    <div className="again">
      <Button kind="gold" big disabled={dry || view.players.length === 0} onClick={() => { haptic([12, 40, 12]); send({ t: "again", remix: false }); }}>Run It Back</Button>
      {view.settings.mode === "teams" && <Button kind="secondary" big disabled={dry} onClick={() => send({ t: "again", remix: true })}><ShuffleIcon />Shuffle teams and go again</Button>}
      <Button kind="secondary" big onClick={() => send({ t: "lobby" })}>Change the game</Button>
      <Fresh view={view} send={send} />
    </div>
  );
}

export function GameControls({ view, send }: RoomProps) {
  if (!view.you.isHost || view.phase === "lobby" || view.phase === "podium") return null;
  const next = { countdown: "Skip", ready: "Skip", wager: "Close bets", question: "Pop it now", reveal: view.question?.isFinal ? "See the podium" : "Scores", standings: "Next question" }[view.phase];
  return (
    <div className="game-controls">
      <Button kind="ghost" className="mb-icon" aria-label={view.paused ? "Resume the game" : "Pause the game"} title={view.paused ? "Resume" : "Pause"}
        onClick={() => send({ t: "pause", paused: !view.paused })}><Icon name={view.paused ? "play" : "pause"} size={20} /></Button>
      <Button kind="secondary" onClick={() => send({ t: "next", step: view.phaseStartedAt })}>{next}</Button>
    </div>
  );
}

export function Paused({ view, send }: RoomProps) {
  if (!view.paused) return null;
  return (
    <div className="paused" role="status">
      <p className="headline">Paused</p>
      <p className="lede">{view.you.isHost ? "The clock’s on ice. Top up your glass." : `${view.hostName ?? "The host"} stopped the clock. Top up your glass.`}</p>
      {view.you.isHost && <Button kind="gold" big onClick={() => send({ t: "pause", paused: false })}>Resume</Button>}
    </div>
  );
}
