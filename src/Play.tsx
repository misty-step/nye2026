import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Check,
  Clock3,
  Crown,
  LockKeyhole,
  RotateCcw,
  Shuffle,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import confetti from "canvas-confetti";
import { contestants, selected, standings, type View } from "./game";
import { Badge, Button, Logo, Personal, Sheet, number, sound, type Props } from "./ui";

function Clock({ v }: { v: View }) {
  const duration = v.phase === "wager" ? 25 : v.settings.seconds;
  const [ms, set] = useState(0);
  useEffect(() => {
    function sync() {
      set(Math.max(0, Math.min(duration * 1000, v.deadline - Date.now() - v.now)));
    }
    sync();
    const id = setInterval(sync, 90);
    return () => clearInterval(id);
  }, [v.deadline, v.now, duration]);
  const sec = Math.ceil(ms / 1000);
  useEffect(() => {
    if (sec > 0 && sec <= 5) sound.play("tap", { i: 5 - sec });
  }, [sec]);
  return (
    <div className={"row countdown" + (sec <= 5 ? " hot" : "")}>
      <div>
        <i style={{ width: ms / (duration * 10) + "%" }} />
      </div>
      <b>
        <Clock3 data-lucide="clock-3" />
        {sec}
      </b>
    </div>
  );
}

function Next({ v, send, host }: Props) {
  if (!host) return null;
  const last = v.round === v.settings.count;
  const label = {
    wager: "Close bets",
    question: "Reveal now",
    reveal: last ? "See podium" : "Leaderboard",
    scores: v.round === v.settings.count - 1 ? "Final Countdown" : "Next question",
    lobby: "",
    podium: "",
  };
  return (
    <Button className={v.deadline ? "mini" : "gold"} onClick={() => send({ type: "next" })}>
      {label[v.phase]} <ArrowRight data-lucide="arrow-right" />
    </Button>
  );
}
function Locks(props: Props) {
  const people = contestants(props.v);
  return (
    <div className="row locks">
      <span>
        <Users data-lucide="users" />
        {people.filter((p) => p.locked).length} / {people.length} locked in
      </span>
      <Next {...props} />
    </div>
  );
}
function Wager(props: Props) {
  const { v, me, send } = props;
  const [bet, set] = useState(25);
  return (
    <main className="center stack">
      <Logo />
      <section className="panel stack">
        <h4>Question {v.round} · Place your wager</h4>
        <h1>Final Countdown</h1>
        <Clock v={v} />
        {me.tv ? (
          <p>
            Place your bets on your phones! Get the last question right to win your stake plus regular points.
          </p>
        ) : me.locked ? (
          <h2>
            <LockKeyhole data-lucide="lock-keyhole" /> {number(v.stake!)} points locked in
          </h2>
        ) : (
          <>
            <p>
              Win your wager plus regular points, or lose your stake if you miss. No bet? You can still score.
            </p>
            <div className="row">
              <h2>{bet}%</h2>
              <b>
                {number(Math.round((me.score * bet) / 100))} of {number(me.score)} pts
              </b>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              aria-label="Wager percentage"
              value={bet}
              onChange={(e) => set(+e.target.value)}
            />
            <Button
              className="gold"
              onClick={() => {
                sound.play("confirm");
                send({ type: "bet", value: bet });
              }}
            >
              <LockKeyhole data-lucide="lock-keyhole" />
              Lock wager
            </Button>
          </>
        )}
        <Locks {...props} />
      </section>
    </main>
  );
}

function Question(props: Props) {
  const { v, me, send } = props;
  const question = v.question!;
  const result = v.result;
  const correct = result?.answer === v.pick;
  const total = contestants(v).length;
  const final = v.round === v.settings.count;
  return (
    <main
      className={"board stack" + (question.prompt.length > 76 ? " long" : "")}
      data-question={question.id}
    >
      <div className="kicker">
        <span>{final ? "Final Countdown" : "Question " + v.round + " / " + v.settings.count}</span> <b>✦</b>{" "}
        {question.category}
      </div>
      <h1>{question.prompt}</h1>
      {!result && <Clock v={v} />}
      <div className="answers">
        {question.choices.map((choice, i) => {
          const mine = i === v.pick,
            win = i === result?.answer;
          const votes = result?.votes[i] || 0;
          return (
            <Button
              key={i}
              className={"answer a" + i + (win ? " winner" : "") + (mine ? " mine" : "")}
              disabled={!!result || me.tv || me.locked}
              onClick={() => {
                sound.play("confirm");
                send({ type: "vote", value: i });
              }}
            >
              <span className="letter">
                {win ? <Check data-lucide="check" /> : mine && result ? <X /> : "ABCD"[i]}
              </span>
              <span>{choice}</span>
              {result ? (
                <>
                  <b>
                    {votes} <Users data-lucide="users" />
                  </b>
                  <i style={{ width: (100 * votes) / total + "%" }} />
                </>
              ) : (
                mine && <LockKeyhole data-lucide="lock-keyhole" />
              )}
            </Button>
          );
        })}
      </div>
      {result ? (
        <>
          <div className="blurb">
            <strong>
              {me.tv
                ? "The reveal"
                : (correct ? "Correct! " : v.pick === undefined ? "Time’s up! " : "Not quite! ") +
                  (me.delta >= 0 ? "+" : "") +
                  number(me.delta) +
                  " pts"}
            </strong>
            <p>{result.blurb}</p>
          </div>
          <Next {...props} />
        </>
      ) : (
        <>
          <div className="status" role="status">
            {me.locked ? (
              <>
                <LockKeyhole data-lucide="lock-keyhole" />
                Locked in!
              </>
            ) : me.tv ? (
              "Pick an answer on your phone"
            ) : final ? (
              "Wager: " + number(v.stake ?? 0) + " pts"
            ) : (
              "Tap your answer"
            )}
          </div>
          <Locks {...props} />
        </>
      )}
      <Personal me={me} v={v} />
    </main>
  );
}

function Scores(props: Props) {
  const { v, me, host, send } = props;
  const [details, setDetails] = useState(false);
  const [individual, setIndividual] = useState(false);
  const teams = v.settings.teams;
  const rows = standings(v, teams && !individual);
  const podium = standings(v);
  const mvp = standings(v, false).filter((r) => r.rank === 1);
  const end = v.phase === "podium";
  const fresh = v.categories.filter((c) => selected(v.settings, c.id)).reduce((n, c) => n + c.remaining, 0);
  const more = fresh >= v.settings.count;
  const scorecard = (
    <div className="scorecard panel stack">
      {teams && (
        <div className="segments">
          <Button aria-pressed={!individual} onClick={() => setIndividual(false)}>
            Team averages
          </Button>
          <Button aria-pressed={individual} onClick={() => setIndividual(true)}>
            Players
          </Button>
        </div>
      )}
      {rows.map((r) => (
        <div
          key={r.name}
          className={"ranking row" + (r.members.includes(me) ? " own" : "")}
          style={{ "--shift": r.shift } as React.CSSProperties}
        >
          <b>#{r.rank}</b>
          {teams && !individual ? <Users data-lucide="users" /> : <Badge p={r.members[0]} />}
          <strong>
            {r.name}
            {teams && !individual && <small>{r.members.map((p) => p.name).join(", ")}</small>}
          </strong>
          {r.shift !== 0 && (
            <span className={r.shift > 0 ? "up" : "down"}>
              {r.shift > 0 ? <ArrowUp data-lucide="arrow-up" /> : <ArrowDown data-lucide="arrow-down" />}
              {Math.abs(r.shift)}
            </span>
          )}
          <b>{number(r.score)}</b>
        </div>
      ))}
    </div>
  );
  return (
    <main className="results stack">
      {end && <img className="champ" src="/champ.webp" alt="" />}
      <div className="kicker">
        {end ? "✦ Final scores ✦" : "After question " + v.round + " / " + v.settings.count}
      </div>
      <h1>
        {end
          ? podium.filter((r) => r.rank === 1).length > 1
            ? "It’s a tie!"
            : podium[0].name + (teams ? " on top!" : " wins!")
          : teams && !individual
            ? "Team standings"
            : "Leaderboard"}
      </h1>
      {end && (
        <div className="steps">
          {podium.slice(0, 3).map((r, i) => (
            <div className={"step place" + i} key={r.name}>
              {r.rank === 1 ? <Crown data-lucide="crown" /> : <b>#{r.rank}</b>}
              <strong>{r.name}</strong>
              <span>{number(r.score)}</span>
            </div>
          ))}
        </div>
      )}
      {teams && (
        <div className="mvp">
          <Sparkles data-lucide="sparkles" />
          MVP · {mvp.map((r) => r.name).join(" & ")} · {number(mvp[0].score)} pts
        </div>
      )}
      {end && (
        <div className="rematch stack">
          <div>{fresh} fresh questions left in this mix</div>
          {host && more && (
            <Button className="gold" onClick={() => send({ type: "start" })}>
              <RotateCcw data-lucide="rotate-ccw" />
              Run It Back
            </Button>
          )}
          <div className="wrap">
            <Button className="mini" onClick={() => setDetails(true)}>
              Standings
            </Button>
            {host && more && teams && (
              <Button className="mini" onClick={() => send({ type: "start", shuffle: true })}>
                <Shuffle data-lucide="shuffle" />
                Shuffle & replay
              </Button>
            )}
            {host && (
              <Button className="mini" onClick={() => send({ type: "lobby" })}>
                Back to lobby
              </Button>
            )}
          </div>
        </div>
      )}
      {end
        ? details && (
            <Sheet title="Final standings" close={() => setDetails(false)}>
              {scorecard}
            </Sheet>
          )
        : scorecard}
      {!end && (host ? <Next {...props} /> : <div className="status">Waiting for the next question…</div>)}
    </main>
  );
}

export function Play(props: Props) {
  const { v, me } = props;
  useEffect(() => {
    const end = v.phase === "podium";
    const win = v.result && (me.tv || v.result.answer === v.pick);
    if (end || win) {
      sound.play("chime");
      const burst = () => {
        for (const x of [0, 1])
          void confetti({
            particleCount: end ? 100 : 38,
            angle: x ? 125 : 55,
            spread: 65,
            origin: { x, y: 0.68 },
            disableForReducedMotion: true,
            gravity: 0.85,
          });
      };
      burst();
      const t = end ? setTimeout(burst, 1050) : undefined;
      return () => {
        clearTimeout(t);
        confetti.reset();
      };
    } else if (v.result) sound.play("error");
    else sound.play(v.phase === "wager" ? "chime" : "settle");
  }, []);
  if (v.phase === "wager") return <Wager {...props} />;
  if (v.phase === "scores" || v.phase === "podium") return <Scores {...props} />;
  return <Question {...props} />;
}
