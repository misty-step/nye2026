import { useState } from "react";
import { QRCodeDisplay } from "@parlor/react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Crown,
  MonitorPlay,
  Pencil,
  Plus,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { contestants, presets, selected, type Player, type Settings } from "./game";
import { Badge, Button, Logo, Sheet, type Props } from "./ui";

function Roster({ v, me, send, host }: Props) {
  const [edit, setEdit] = useState<number>();
  const [name, setName] = useState("");
  const people = contestants(v);
  function open(i: number) {
    setName(v.teams[i] ?? presets[i]);
    setEdit(i);
  }
  const player = (p: Player) => (
    <div
      title={p.online ? "Online" : "Away"}
      className={"player" + (p.online ? "" : " away")}
      key={p.playerId}
    >
      <Badge p={p} />
      <strong>
        {p.name}
        {p === me ? " (you)" : ""}
      </strong>
      {p.playerId === v.host && <Crown data-lucide="crown" size={18} />}
      {host && !p.online && p !== me && (
        <Button aria-label={"Remove " + p.name} onClick={() => send({ type: "remove", id: p.playerId })}>
          <X size={16} />
        </Button>
      )}
    </div>
  );
  return (
    <section className="stack roster">
      <div className="row">
        <h3>
          <Users data-lucide="users" />
          {people.length} {people.length === 1 ? "player" : "players"}
        </h3>
        {host && v.settings.teams ? (
          <Button className="mini" onClick={() => send({ type: "balance" })}>
            <Shuffle data-lucide="shuffle" />
            Auto-Balance
          </Button>
        ) : (
          <span className="live">
            <i className="online" />
            Live
          </span>
        )}
      </div>
      {v.settings.teams ? (
        <div className="teamgrid">
          {v.teams.map((team, i) => (
            <div className="team" key={i}>
              <div className="row">
                <b>{team}</b>
                {(host || (!me.tv && me.team === i)) && (
                  <Button aria-label={"Rename " + team} onClick={() => open(i)}>
                    <Pencil data-lucide="pencil" size={16} />
                  </Button>
                )}
              </div>
              {people.filter((p) => p.team === i).map(player)}
              {!me.tv && (
                <Button
                  className="mini"
                  aria-pressed={me.team === i}
                  onClick={() => send({ type: "team", team: i })}
                >
                  {me.team === i ? (
                    <>
                      <Check data-lucide="check" />
                      Your team
                    </>
                  ) : (
                    "Join team"
                  )}
                </Button>
              )}
            </div>
          ))}
          {!me.tv && v.teams.length < 6 && (
            <Button className="mini" onClick={() => open(v.teams.length)}>
              <Plus data-lucide="plus" />
              Create team
            </Button>
          )}
        </div>
      ) : people.length ? (
        <div className="teamgrid">{people.map(player)}</div>
      ) : (
        <p className="waiting">Waiting for the first party guest…</p>
      )}
      {edit !== undefined && (
        <Sheet title={v.teams[edit] ? "Rename team" : "Create team"} close={() => setEdit(undefined)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              send({ type: "team", team: edit, name });
              setEdit(undefined);
            }}
          >
            <label>
              Team name
              <input maxLength={16} required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="wrap">
              {presets
                .filter((t) => !v.teams.includes(t))
                .map((t) => (
                  <Button className="mini" key={t} onClick={() => setName(t)}>
                    {t}
                  </Button>
                ))}
            </div>
            <Button className="gold" type="submit">
              Save team <Check data-lucide="check" />
            </Button>
          </form>
        </Sheet>
      )}
    </section>
  );
}

function Setup({ v, me, send }: Props) {
  const s = v.settings;
  const [chooser, setChooser] = useState(false);
  const update = (patch: Partial<Settings>) => send({ type: "settings", settings: { ...s, ...patch } });
  const chosen = v.categories.filter((c) => selected(s, c.id));
  const remaining = chosen.reduce((n, c) => n + c.remaining, 0);
  const people = contestants(v);
  const reason =
    remaining < s.count
      ? "Not enough fresh questions in this mix."
      : !people.some((p) => p.online)
        ? "Waiting for players…"
        : s.teams && new Set(people.map((p) => p.team)).size < 2
          ? "Fill two teams or try Auto-Balance."
          : "";
  return (
    <section className="panel stack setup">
      <div className="row">
        <h3>
          <SlidersHorizontal data-lucide="sliders-horizontal" />
          Game setup
        </h3>
        <Button className="mini" aria-pressed={me.tv} onClick={() => send({ type: "tv" })}>
          <MonitorPlay data-lucide="monitor-play" />
          {me.tv ? "TV only" : "Playing host"}
        </Button>
      </div>
      <div className="segments">
        {["Free-for-All", "Teams"].map((m, i) => (
          <Button key={m} aria-pressed={s.teams === !!i} onClick={() => update({ teams: !!i })}>
            {m}
          </Button>
        ))}
      </div>
      <div>
        <h4>Categories</h4>
        <Button className="option" onClick={() => setChooser(true)}>
          <Sparkles data-lucide="sparkles" />
          {!s.categories.length
            ? "All 2026 Mix"
            : chosen.length === 1
              ? chosen[0].name
              : chosen.length + " categories"}{" "}
          <ChevronDown data-lucide="chevron-down" />
        </Button>
      </div>
      {chooser && (
        <Sheet title="Categories" close={() => setChooser(false)}>
          <Button
            className="option"
            aria-pressed={!s.categories.length}
            onClick={() => update({ categories: [] })}
          >
            All 2026 Mix {!s.categories.length && <Check data-lucide="check" />}
          </Button>
          {v.categories.map((c) => (
            <Button
              key={c.id}
              aria-pressed={s.categories.includes(c.id)}
              className="option"
              onClick={() =>
                update({
                  categories: s.categories.includes(c.id)
                    ? s.categories.filter((k) => k !== c.id)
                    : [...s.categories, c.id],
                })
              }
            >
              {c.name} · {c.remaining}
              {s.categories.includes(c.id) && <Check data-lucide="check" />}
            </Button>
          ))}
          <Button className="gold" onClick={() => setChooser(false)}>
            Done <Check data-lucide="check" />
          </Button>
        </Sheet>
      )}
      <div>
        <h4>Questions</h4>
        <div className="segments">
          {[10, 15, 20].map((count) => (
            <Button aria-pressed={count === s.count} key={count} onClick={() => update({ count })}>
              {count}
            </Button>
          ))}
        </div>
      </div>
      <div>
        <h4>Time per question</h4>
        <div className="segments">
          {[15, 25, 40].map((seconds, i) => (
            <Button key={seconds} aria-pressed={seconds === s.seconds} onClick={() => update({ seconds })}>
              {["Blitz", "Classic", "Chill"][i]} {seconds}s
            </Button>
          ))}
        </div>
      </div>
      <Button className="gold" disabled={!!reason} onClick={() => send({ type: "start" })}>
        Start game <ArrowRight data-lucide="arrow-right" />
      </Button>
      <small>{reason || remaining + " fresh questions · Final wager included"}</small>
    </section>
  );
}

export function Lobby(props: Props) {
  const { v, host } = props;
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy invite link", location.href);
    }
  }
  return (
    <main className="lounge">
      <Logo />
      <div className={"lobbygrid" + (host ? "" : " guest")}>
        <section className="panel stack guests">
          <div className="invite row">
            <div>
              <h4>Room code</h4>
              <h1>{v.code}</h1>
              <Button className="mini" onClick={copy}>
                {copied ? (
                  <>
                    <Check data-lucide="check" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy data-lucide="copy" />
                    Copy invite
                  </>
                )}
              </Button>
            </div>
            <QRCodeDisplay value={location.href} size={172} label="Scan to join the room" />
          </div>
          <Roster {...props} />
          {host && (
            <div className="instructions">
              Scan the QR code or enter the room code at<b>nye2026.mistystep.io</b>
            </div>
          )}
          {!host && (
            <p className="waiting">
              {v.settings.count} questions · {v.settings.seconds}s each
              <br />
              Waiting for the host to start…
            </p>
          )}
        </section>
        {host && <Setup {...props} />}
      </div>
    </main>
  );
}
