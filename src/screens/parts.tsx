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
import { useSpringStyle } from "../ui/useSpringStyle";
import type { Clock } from "../ui/Bottle";
import type { Send } from "../useRoom";

export const SPICE = { easy: "Easy pour", medium: "Half bottle", spicy: "Vintage reserve" } as const;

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
        placeholder="Name or nickname" onChange={(event) => setName(event.currentTarget.value)} />
      <Button type="submit" data-mb-sound="lock" kind="gold" big disabled={!name.trim()}>{action}</Button>
    </form>
  );
}

const PRESENCE_WORDS = { present: "", away: "Away", stale: "Gone" } as const;

export function PlayerChip({ player, view, send }: RoomProps & { player: PlayerView }) {
  const mine = player.id === view.you.id;
  const [tools, showTools] = useState(false);
  return (
    <li className="chip" data-presence={player.presence}>
      <PlayerCap player={player} />
      <span className="chip-name">{player.name}{mine && <small>You</small>}{player.isHost && <small>Host</small>}
        {player.presence !== "present" && <small>{PRESENCE_WORDS[player.presence]}</small>}</span>
      {view.you.isHost && !mine && view.phase === "lobby" && (
        <>
          <button data-mb-press="" type="button" className="mb-icon tool manage" aria-label={`Manage ${player.name}`}
            aria-expanded={tools} onClick={() => showTools(!tools)}><Icon name={tools ? "x" : "more"} /></button>
          <span className="chip-tools">
            <button data-mb-press="" type="button" className="mb-icon tool" title={`Make ${player.name} the host`} aria-label={`Make ${player.name} the host`} onClick={() => send({ t: "host", id: player.id })}><CrownIcon size={16} /></button>
            <button data-mb-press="" type="button" className="mb-icon tool" title={`Remove ${player.name}`} aria-label={`Remove ${player.name}`} onClick={() => send({ t: "remove", id: player.id })}><RemoveIcon size={16} /></button>
          </span>
        </>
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
  const card = useSpringStyle<HTMLElement>("--joined", mine ? 1 : 0, { from: 0, stiffness: 420, damping: .58 });
  const save = () => {
    if (draft?.trim()) send({ t: "team.rename", id: team.id, name: draft });
    setDraft(null);
  };
  return (
    <section ref={card} className="team" data-switchable={me && !mine && !view.you.isHost || undefined} data-mine={mine || undefined} style={{ "--team": teamInk(team.hue) } as CSSProperties}>
      <header>
        {draft === null
          ? <h3>{team.name}</h3>
          : <form onSubmit={(event) => { event.preventDefault(); save(); }}>
              <input className="mb-input" aria-label="Team name" value={draft} maxLength={TEAM_NAME_LENGTH} autoFocus enterKeyHint="done" onFocus={event => event.currentTarget.select()}
                onKeyDown={event => { if (event.key === "Escape") setDraft(null); }}
                onChange={(event) => setDraft(event.currentTarget.value)} onBlur={save} />
            </form>}
        {draft === null && (mine || view.you.isHost) && (
          <button data-mb-press="" type="button" className="mb-icon tool" aria-label={`Rename ${team.name}`} onClick={() => setDraft(team.name)}><Icon name="edit" size={16} /></button>
        )}
        {draft === null && view.you.isHost && view.teams.length > 2 && (
          <button data-mb-press="" type="button" className="mb-icon tool" aria-label={`Remove ${team.name}`} onClick={() => send({ t: "team.remove", id: team.id })}><Icon name="x" size={16} /></button>
        )}
        {mine && draft === null && <span className="my-team"><Icon name="check" size={16} /> Yours</span>}
      </header>
      {members.length === 0 && <p className="team-empty">First seat’s yours.</p>}
      <ul ref={list}>{members.map((player) => <PlayerChip key={player.id} player={player} view={view} send={send} />)}</ul>
      {me && !mine && <Button kind="secondary" className="team-join" aria-label={`Join this team: ${team.name}`} onClick={() => send({ t: "team.join", id: team.id })}><span>Join <Icon name="arrow" /></span></Button>}
    </section>
  );
}

export function TeamActions({ view, send }: RoomProps) {
  const adding = useRef(false);
  useEffect(() => {
    if (!adding.current) return;
    adding.current = false;
    document.querySelector(".team:last-child")?.scrollIntoView({ block: "nearest", behavior: quiet() ? "instant" : "smooth" });
  }, [view.teams.length]);
  if (view.settings.mode !== "teams") return null;
  return (
    <div className="team-actions">
      {view.you.isHost && <Button kind="secondary" disabled={view.players.length < 2} onClick={() => send({ t: "team.balance" })}><ShuffleIcon />Auto-balance teams</Button>}
      {(view.you.isHost || view.you.isPlayer) && view.teams.length < MAX_TEAMS && (
        <Button kind="ghost" onClick={() => { adding.current = true; send({ t: "team.create" }); }}><Icon name="plus" />{view.you.isHost ? "Add a team" : "Start a new team"}</Button>
      )}
    </div>
  );
}

export function Roster({ view, send }: RoomProps) {
  const teams = view.settings.mode === "teams";
  const loose = teams ? view.players.filter((player) => !view.teams.some(({ id }) => id === player.teamId)) : view.players;
  const list = useDeal(loose.length);
  return (
    <div className="roster" data-dense={view.players.length > 6 || undefined} data-full={view.players.length > 12 || undefined}>
      {teams && <div className="teams" data-count={view.teams.length}>{view.teams.map((team) => <TeamCard key={team.id} team={team} view={view} send={send} />)}</div>}
      {teams && loose.length > 0 && <p className="fine">Still undecided? You’ll join the smallest team.</p>}
      <ul ref={list} className="chips">{loose.map((player) => <PlayerChip key={player.id} player={player} view={view} send={send} />)}</ul>
    </div>
  );
}

const timerOptions = (Object.keys(TIMERS) as TimerPreset[]).map((value) => ({ value, label: `${TIMERS[value].label} ${TIMERS[value].seconds}s` }));
const countOptions = QUESTION_COUNTS.map((value) => ({ value, label: String(value) }));

// On the wire [] has always meant "all". Keep an empty draft local until
// the host picks a category; never accidentally deal the entire bank.
export function useMix({ view, send }: RoomProps) {
  const [draft, setDraft] = useState<string[] | "clear" | null>(null);
  const saved = view.settings.categories;
  useEffect(() => {
    if (draft === null || draft === "clear") return;
    if (draft.join() === saved.join() || !view.you.isHost) setDraft(null);
  }, [draft, saved, view.you.isHost]);
  useEffect(() => {
    if (draft === null || draft === "clear") return;
    // Revert to the last confirmed mix if we lost the socket before its echo.
    const expiry = setTimeout(() => setDraft(null), 3000);
    return () => clearTimeout(expiry);
  }, [draft]);
  const all = draft !== "clear" && !(draft ?? saved).length;
  const ids = draft === "clear" ? [] : draft ?? saved;
  const fresh = view.categories.reduce((sum, c) => sum + (all || ids.includes(c.id) ? c.fresh : 0), 0);
  const choose = (next: string[] | "all") => {
    if (next !== "all" && !next.length) return setDraft("clear");
    const categories = next === "all" || next.length === view.categories.length
      ? [] : view.categories.filter(c => next.includes(c.id)).map(c => c.id);
    setDraft(categories);
    send({ t: "settings", patch: { categories } });
  };
  return { all, ids, choose, fresh, clear: draft === "clear", pending: Array.isArray(draft) };
}

type SetupProps = RoomProps & { mix: ReturnType<typeof useMix> };

const shortNames: Record<string, string> = {
  "books-art-stage-2026": "Books & Art", "business-markets-2026": "Business",
  "film-tv-streaming": "Film & TV", "food-style-travel-2026": "Food & Style",
  "gaming-internet-2026": "Gaming", "numbers-records-2026": "Numbers",
  "pop-culture-music": "Pop & Music", "quotes-viral-2026": "Viral Quotes",
  "science-space-2026": "Science", "sports-2026": "Sports",
  "wild-weird-2026": "Wild & Weird", "world-headlines-2026": "Headlines",
};

export function Setup({ view, send, mix }: SetupProps) {
  const { settings } = view, { ids, all, choose } = mix;
  const set = (patch: Partial<typeof settings>) => send({ t: "settings", patch });
  return (
    <div className="setup">
      <div className="setup-row"><span>Game mode</span>
        <Segment label="Game mode" value={settings.mode} onChange={(mode) => set({ mode })}
          options={[{ value: "solo", label: "Free-for-all" }, { value: "teams", label: "Teams" }]} /></div>
      <div className="setup-row"><span>Questions</span>
        <Segment label="Questions" value={settings.count} options={countOptions} onChange={(count) => set({ count })} /></div>
      <div className="setup-row"><span>Timer</span>
        <Segment label="Timer" value={settings.timer} options={timerOptions} onChange={(timer) => set({ timer })} /></div>
      {view.categories.length > 1 && (
        <div className="categories" role="group" aria-label="Categories">
          <div className="mix-head">
            <b>Categories</b>
            <span>{all ? "Tap one to focus" : `${ids.length} of ${view.categories.length}`}</span>
            <Button kind="ghost" disabled={all} onClick={() => choose("all")}>Select all</Button>
            <Button kind="ghost" disabled={mix.clear} onClick={() => choose([])}>Clear</Button>
          </div>
          <div className="mix-grid" data-all={all || undefined} data-count={view.categories.length}>
            {view.categories.map((category) => {
              const on = all || ids.includes(category.id);
              return (
                <button key={category.id} type="button" className="category" aria-pressed={on}
                  disabled={category.fresh === 0 && (all || !on)} title={`${category.name}: ${category.tagline}`}
                  aria-label={`${category.name}, ${category.fresh} fresh`} data-mb-press=""
                  onClick={() => choose(all ? [category.id] : on ? ids.filter(id => id !== category.id) : [...ids, category.id])}>
                  {on && !all ? <Icon name="check" size={17} /> : <CategoryIcon icon={category.icon} size={17} />}
                  {shortNames[category.id] ?? category.name}
                  <small>{category.fresh}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function Start({ view, send, mix }: SetupProps) {
  const block = mix.clear ? "Pick a category"
    : !mix.fresh ? "Out of questions"
    : !view.players.length ? "Waiting for players"
    : view.settings.mode === "teams" && view.players.length < 2 ? "Teams need two players"
    : view.settings.mode === "teams" && view.players.every(p => p.teamId && p.teamId === view.players[0]?.teamId) ? "Split into two teams"
    : null;
  return (
    <div className="start-dock">
      <Fresh view={view} send={send} count={mix.fresh} cleared={mix.clear} />
      <Button kind="gold" big className="start" disabled={!!block || mix.pending} onClick={() => send({ t: "start" })}>{block ?? "Pop the cork"}</Button>
    </div>
  );
}

export function Fresh({ view, send, count = view.freshSelected, cleared }: RoomProps & { count?: number; cleared?: boolean }) {
  return (
    <p className="fresh" role="status">
      <b>{plural(count, "fresh question")}</b>
      {cleared ? " · Pick at least one category"
        : !count ? <> · <button data-mb-press="" type="button" className="text-button" onClick={() => send({ t: "refill" })}>Refill the deck</button> to allow repeats</>
        : count < view.settings.count ? ` · This game stops at ${count}`
        : view.seenTotal > 0 ? " · No repeats" : null}
    </p>
  );
}

export function CheerBar({ send }: { send: Send }) {
  return (
    <div className="cheer-bar" role="group" aria-label="Send a cheer to the TV">
      {CHEERS.map((kind) => (
        <button key={kind} type="button" data-mb-press="" aria-label={CHEER_FACES[kind].label} onClick={() => send({ t: "cheer", kind })}>{CHEER_FACES[kind].face}</button>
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
    note: player.streak > 1 && <span className="streak"><FlameIcon size={20} />{player.streak} straight</span>,
  }));
}

/** Opens on the old order, then everyone climbs to where they belong. */
export function Leaderboard({ view, limit = 8 }: { view: RoomView; limit?: number }) {
  const rows = rowsOf(view), [settled, setSettled] = useState(quiet);
  useEffect(() => {
    if (settled) return;
    const timers = [window.setTimeout(() => setSettled(true), 480),
      ...rows.slice(0, 5).map((_, i) => window.setTimeout(() => cue.climb(i), 480 + i * 65))];
    return () => timers.forEach(clearTimeout);
  }, []);
  const order = [...rows].sort((a, b) => settled ? a.rank - b.rank || b.score - a.score : a.lastRank - b.lastRank || b.before - a.before);
  const top = Math.max(1, ...rows.map(({ score, before }) => Math.max(score, before)));
  const shown = Math.min(limit, rows.length);
  return (
    <ol className="board" style={{ "--rows": shown } as CSSProperties}>
      {order.map((row, at) => <BoardRow key={row.id} row={row} at={at} top={top} limit={limit} settled={settled} />)}
      {rows.length > limit && <li className="board-more" style={{ "--at": shown } as CSSProperties}>and {rows.length - limit} more, on their phones</li>}
    </ol>
  );
}

function BoardRow({ row, at, top, limit, settled }: { row: Row; at: number; top: number; limit: number; settled: boolean }) {
  // Rows off the bottom enter from just outside the board, even in a 24-player game.
  const ref = useSpringStyle<HTMLLIElement>("--at", Math.min(at, limit), { stiffness: 158, damping: .8 });
  const climbed = settled && row.rank < row.lastRank;
  const score = settled ? row.score : row.before;
  return (
    <li ref={ref} className="board-row" data-hidden={at >= limit || undefined} data-climbed={climbed || undefined}
      style={{ "--ink": row.ink, zIndex: climbed ? 2 : 1 } as CSSProperties}>
      <span className="board-progress" style={{ transform: `scaleX(${Math.max(0, score) / top})` }} />
      <b className="board-rank">{settled ? row.rank : row.lastRank}</b>
      {row.cap}
      <span className="board-name">{row.name}{row.note}</span>
      <span className="board-delta" data-bad={row.delta < 0 || undefined}>{settled && row.delta !== 0 ? points(row.delta) : ""}</span>
      <span className="board-score"><Count value={score} from={row.before} /></span>
    </li>
  );
}

/** Rematch controls for whoever holds the host seat. */
export function Again({ view, send }: RoomProps) {
  const dry = view.freshSelected === 0;
  return (
    <div className="again">
      <Button kind="gold" big disabled={dry || view.players.length === 0} onClick={() => send({ t: "again", remix: false })}>Run It Back</Button>
      {view.settings.mode === "teams" && <Button kind="secondary" big disabled={dry} onClick={() => send({ t: "again", remix: true })}><ShuffleIcon />Remix teams</Button>}
      <Button kind="secondary" big onClick={() => send({ t: "lobby" })}>Back to the lobby</Button>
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
