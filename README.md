# Corker: NYE 2026 Trivia (`nye2026.mistystep.io`)

A phone-first **2026 New Year's Eve trivia party game** for the living room. Put it on the TV, scan the label and play from your phones. There is no app and no account.

Corker is a champagne cork. The timer is the pressure in the bottle, a reveal pops the cork, and the room's answers fill four flutes. Players, teams and the A to D choices are all enamelled bottle caps.

## Run it

```bash
pnpm install
pnpm dev          # builds, then serves the real Worker on :8787
pnpm typecheck
pnpm deploy:check # bundles everything, ships nothing
pnpm run deploy   # one command: packs, client, Worker and Durable Objects
```

There are no secrets to set. The Worker makes its own signing key on first use and keeps it in a Durable Object.

## Questions

Drop any pack that fits `schema/question-pack.schema.json` into `data/questions/` and build. Its category, icon and questions show up with no code changes. `pnpm validate` checks the packs, and an invalid one stops the build.

`starter-2026.json` is a stand-in. Once the other packs hold 60 questions or more, the build leaves it out, because it covers the same headlines and would repeat them.

## How it plays

- **Thirteen categories.** All of them play until you tap one. Tap more to add them, or use Select all, Clear and Flip. The count of fresh questions follows every tap.
- **Free-for-all or teams.** A team scores the average of its members, so uneven teams stay fair.
- **Scoring.** 500 for a right answer, up to 500 more for speed, and 10% more for each right answer in a row, up to 50%.
- **The Final Countdown.** Bet up to every point you have on the last question.
- **Run It Back.** The room remembers every question it has asked, so a rematch never repeats one.
- **Up to 24 players.** The host can play along on the TV, run the game from a phone, or just watch.

## How it is built

| Where | What |
| --- | --- |
| `worker/room.ts` | One Durable Object per room: sockets, clock, scores, host handoff |
| `worker/keys.ts` | Signs and checks guest passes with `@parlor/auth` |
| `worker/bank.ts` | Deals questions nobody in the room has seen |
| `shared/` | The messages and scoring that both sides use |
| `src/screens/` | The TV (`Stage`), the phone (`Phone`) and the front door (`Home`) |
| `src/theme.ts` | Four inks per theme. Manaburn works out the rest |

The design system is `@misty-step/manaburn`. Room codes, presence, host handoff, guest passes and the QR code come from `misty-step/parlor`.

## Prove it

With `pnpm dev` running, these play real games in real browsers and save screenshots to `evidence/`:

```bash
pnpm playthrough solo      # free-for-all, a refresh mid-question, Run It Back
pnpm playthrough teams     # create, join, rename, auto-balance, remix
pnpm playthrough deck      # rematches until the deck is dry
pnpm playthrough handoff   # a phone drops out, then the TV goes dark
pnpm playthrough crowd     # a full room of 24
pnpm playthrough roster    # 2 to 24 players in 2 to 6 teams, all on the TV
pnpm playthrough rack      # picking categories, on the TV and on a phone
pnpm playthrough fit       # every question in the bank on seven screens, measured for clipping
```

`MOTION=reduce` plays with reduced motion. `EVIDENCE=some/dir` saves the screenshots elsewhere. Set `PW_CHANNEL=chrome` to use the Chrome you already have.
