import { stagger } from "@misty-step/manaburn";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  CHEER_FACES, CHEERS, MAX_TEAMS, NAME_LENGTH, QUESTION_COUNTS, TEAM_NAME_LENGTH, TIMERS,
  type PlayerView, type RoomView, type TeamView, type TimerPreset,
} from "../../shared/protocol";
import { saveName, savedName } from "../api";
import { cue, quiet } from "../kit";
import { Cap, initials, seatInk, teamInk } from "../ui/Cap";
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

export function NameForm({ action, onSubmit }: { action: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(savedName);
  return (
    <form className="name-form" onSubmit={(event) => {
      event.preventDefault();
      const clean = name.trim();
      if (!clean) return;
      saveName(clean);
      cue.lock();
      onSubmit(clean);
    }}>
      <label htmlFor="name">Your name</label>
      <input id="name" className="mb-input" value={name} maxLength={NAME_LENGTH} autoComplete="given-name" enterKeyHint="go"
        placeholder="What should we call you?" onChange={(event) => setName(event.currentTarget.value)} />
      <Button type="submit" kind="gold" big disabled={!name.trim()}>{action}</Button>
    </form>
  );
}

const PRESENCE_WORDS = { present: "", away: "Away", stale: "Gone" } as const;

export function PlayerChip({ player, view, send }: RoomProps & { player: PlayerView }) {
  const mine = player.id === view.you.id;
  return (
    <li className="chip" data-presence={player.presence}>
      <PlayerCap player={player} />
      <span className="chip-name">{player.name}{mine && <small>You</small>}{player.isHost && <small>Host</small>}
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

/** Deals in whatever is new, and leaves the rest still. */
export function useDeal(count: number) {
  const list = useRef<HTMLUListElement>(null), before = useRef(0);
  useLayoutEffect(() => {
    const items = [...(list.current?.children ?? [])];
    if (items.length > before.current) stagger(items.slice(before.current));
    before.current = items.length;
  }, [count]);
  return list;
}

export function TeamCard({ team, view, send }: RoomProps & { team: TeamView }) {
  const [draft, setDraft] = useState<string | null>(null);
  const me = view.players.find(({ id }) => id === view.you.id), mine = me?.teamId === team.id;
  const members = view.players.filter(({ teamId }) => teamId === team.id);
  const list = useDeal(members.length);
  const save = () => {
    if (draft?.trim()) send({ t: "team.rename", id: team.id, name: draft });
    setDraft(null);
  };
  return (
    <section className="team" data-mine={mine || undefined} style={{ "--team": teamInk(team.hue) } as CSSProperties}>
      <header>
        {draft === null
          ? <h3>{team.name}</h3>
          : <form onSubmit={(event) => { event.preventDefault(); save(); }}>
              <input className="mb-input" aria-label="Team name" value={draft} maxLength={TEAM_NAME_LENGTH} autoFocus
                onChange={(event) => setDraft(event.currentTarget.value)} onBlur={save} />
            </form>}
        {draft === null && (mine || view.you.isHost) && (
          <button type="button" className="mb-icon tool" aria-label={`Rename ${team.name}`} onClick={() => setDraft(team.name)}><Icon name="edit" size={16} /></button>
        )}
        {draft === null && view.you.isHost && view.teams.length > 2 && (
          <button type="button" className="mb-icon tool" aria-label={`Remove ${team.name}`} onClick={() => send({ t: "team.remove", id: team.id })}><Icon name="x" size={16} /></button>
        )}
      </header>
      {members.length === 0 && <p className="team-empty">Nobody yet</p>}
      <ul ref={list}>{members.map((player) => <PlayerChip key={player.id} player={player} view={view} send={send} />)}</ul>
      {me && !mine && <Button kind="secondary" className="team-join" onClick={() => send({ t: "team.join", id: team.id })}>Join this team</Button>}
    </section>
  );
}

export function TeamActions({ view, send }: RoomProps) {
  if (view.settings.mode !== "teams") return null;
  return (
    <div className="team-actions">
      {view.you.isHost && <Button kind="secondary" disabled={view.players.length < 2} onClick={() => send({ t: "team.balance" })}><ShuffleIcon />Auto-balance teams</Button>}
      {(view.you.isHost || view.you.isPlayer) && view.teams.length < MAX_TEAMS && (
        <Button kind="ghost" onClick={() => send({ t: "team.create" })}><Icon name="plus" />{view.you.isHost ? "Add a team" : "Start a new team"}</Button>
      )}
    </div>
  );
}

export function Roster({ view, send }: RoomProps) {
  const teams = view.settings.mode === "teams";
  const loose = teams ? view.players.filter((player) => !view.teams.some(({ id }) => id === player.teamId)) : view.players;
  const list = useDeal(loose.length);
  return (
    <div className="roster" data-full={view.players.length > 12 || undefined}>
      {teams && <div className="teams" data-count={view.teams.length}>{view.teams.map((team) => <TeamCard key={team.id} team={team} view={view} send={send} />)}</div>}
      {teams && loose.length > 0 && <p className="fine">Still picking a team. Anyone left over joins the smallest one.</p>}
      <ul ref={list} className="chips">{loose.map((player) => <PlayerChip key={player.id} player={player} view={view} send={send} />)}</ul>
    </div>
  );
}

const timerOptions = (Object.keys(TIMERS) as TimerPreset[]).map((value) => ({ value, label: `${TIMERS[value].label} ${TIMERS[value].seconds}s` }));
const countOptions = QUESTION_COUNTS.map((value) => ({ value, label: String(value) }));

export function Setup({ view, send }: RoomProps) {
  const { settings } = view, all = settings.categories.length === 0;
  const set = (patch: Partial<typeof settings>) => send({ t: "settings", patch });
  return (
    <div className="setup">
      <div className="setup-row"><span>Play as</span>
        <Segment label="Play as" value={settings.mode} onChange={(mode) => set({ mode })}
          options={[{ value: "solo", label: "Free-for-all" }, { value: "teams", label: "Teams" }]} /></div>
      <div className="setup-row"><span>Questions</span>
        <Segment label="Questions" value={settings.count} options={countOptions} onChange={(count) => set({ count })} /></div>
      <div className="setup-row"><span>Timer</span>
        <Segment label="Timer" value={settings.timer} options={timerOptions} onChange={(timer) => set({ timer })} /></div>
      {view.categories.length > 1 && (
        <fieldset className="categories">
          <legend>Categories</legend>
          <button type="button" className="category" aria-pressed={all} onClick={() => set({ categories: [] })}>
            <CategoryIcon icon="sparkles" size={18} />All 2026 Mix</button>
          {view.categories.map((category) => {
            const on = settings.categories.includes(category.id);
            return (
              <button key={category.id} type="button" className="category" aria-pressed={on} disabled={category.fresh === 0 && !on} title={category.tagline}
                onClick={() => set({ categories: on ? settings.categories.filter((id) => id !== category.id) : [...settings.categories, category.id] })}>
                <CategoryIcon icon={category.icon} size={18} />{category.name}<small>{category.fresh}</small>
              </button>
            );
          })}
        </fieldset>
      )}
      <Fresh view={view} send={send} />
    </div>
  );
}

export function Fresh({ view, send }: RoomProps) {
  const short = view.freshSelected < view.settings.count;
  return (
    <p className="fresh">
      <b>{plural(view.freshSelected, "fresh 2026 question")}</b> left{view.seenTotal > 0 ? ". No repeats all night." : "."}
      {view.freshSelected === 0 && view.you.isHost
        ? <> <button type="button" className="text-button" onClick={() => send({ t: "refill" })}>Refill the deck</button> to allow repeats.</>
        : short && <> This game will stop at {view.freshSelected}.</>}
    </p>
  );
}

export const startBlock = (view: RoomView): string | null =>
  view.players.length === 0 ? "Waiting for the first player"
    : view.freshSelected === 0 ? "No fresh questions left"
      : view.settings.mode === "teams" && view.players.length < 2 ? "Teams need two players"
        : null;

export function CheerBar({ send }: { send: Send }) {
  return (
    <div className="cheer-bar" role="group" aria-label="Send a cheer to the TV">
      {CHEERS.map((kind) => (
        <button key={kind} type="button" className="mb-squish" aria-label={CHEER_FACES[kind].label} onClick={() => { navigator.vibrate?.(12); send({ t: "cheer", kind }); }}>{CHEER_FACES[kind].face}</button>
      ))}
    </div>
  );
}

interface Row { id: string; name: string; score: number; before: number; rank: number; lastRank: number; delta: number; cap: React.ReactNode; note?: React.ReactNode; ink: string }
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
    note: player.streak > 1 && <span className="streak"><FlameIcon size={16} />{player.streak}</span>,
  }));
}

/** Opens on the old order, then everyone climbs to where they belong. */
export function Leaderboard({ view, limit = 8 }: { view: RoomView; limit?: number }) {
  const rows = rowsOf(view), [settled, setSettled] = useState(quiet);
  useEffect(() => {
    if (settled) return;
    const timer = window.setTimeout(() => {
      setSettled(true);
      rows.slice(0, 5).forEach((_, i) => window.setTimeout(() => cue.climb(i), i * 70));
    }, 900);
    return () => clearTimeout(timer);
  }, []);
  const order = [...rows].sort((a, b) => settled ? a.rank - b.rank || b.score - a.score : a.lastRank - b.lastRank || b.before - a.before);
  const top = Math.max(1, ...rows.map(({ score, before }) => Math.max(score, before)));
  const shown = Math.min(limit, rows.length);
  return (
    <ol className="board" style={{ "--rows": shown } as CSSProperties}>
      {rows.map((row) => {
        const at = order.indexOf(row), climbed = settled && row.rank < row.lastRank, score = settled ? row.score : row.before;
        return (
          <li key={row.id} className="board-row" data-hidden={at >= limit || undefined} data-climbed={climbed || undefined}
            style={{ "--at": at, "--ink": row.ink, "--share": Math.max(0, score) / top, zIndex: climbed ? 2 : 1 } as CSSProperties}>
            <b className="board-rank">{settled ? row.rank : row.lastRank}</b>
            {row.cap}
            <span className="board-name">{row.name}{row.note}</span>
            <span className="board-delta" data-bad={row.delta < 0 || undefined}>{settled && row.delta !== 0 ? points(row.delta) : ""}</span>
            <span className="board-score"><Count value={score} from={row.before} /></span>
          </li>
        );
      })}
      {rows.length > limit && <li className="board-more" style={{ "--at": shown } as CSSProperties}>and {rows.length - limit} more, on their phones</li>}
    </ol>
  );
}

/** Rematch controls for whoever holds the host seat. */
export function Again({ view, send }: RoomProps) {
  const dry = view.freshSelected === 0;
  return (
    <div className="again">
      <Button kind="gold" big disabled={dry || view.players.length === 0} onClick={() => send({ t: "again", remix: false })}>Run It Back</Button>
      {view.settings.mode === "teams" && <Button kind="secondary" big disabled={dry} onClick={() => send({ t: "again", remix: true })}><ShuffleIcon />Remix teams</Button>}
      <Button kind="secondary" big onClick={() => send({ t: "lobby" })}>Change the game</Button>
      <Fresh view={view} send={send} />
    </div>
  );
}

export function GameControls({ view, send }: RoomProps) {
  if (!view.you.isHost || view.phase === "lobby" || view.phase === "podium") return null;
  const next = { countdown: "Skip", ready: "Skip", wager: "Close bets", question: "Reveal now", reveal: view.question?.isFinal ? "See the podium" : "Scores", standings: "Next question" }[view.phase];
  return (
    <div className="game-controls">
      <Button kind="ghost" className="mb-icon" aria-label={view.paused ? "Resume the game" : "Pause the game"} title={view.paused ? "Resume" : "Pause"}
        onClick={() => send({ t: "pause", paused: !view.paused })}><Icon name={view.paused ? "play" : "pause"} size={20} /></Button>
      <Button kind="secondary" onClick={() => send({ t: "next", step: view.phaseStartedAt })}>{next}</Button>
    </div>
  );
}
