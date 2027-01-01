# Midnight Rush · New Year’s Eve Trivia 2026

![Midnight Rush party menu](evidence/title-dark.png)

## Party guide

- **Host a party** on a phone or laptop. Choose playing host, or **TV only** if the big screen should never vote. The host can switch in the lobby. Up to 12 seats including the host.
- Share the four-letter code, copy the link, or scan the QR code. New guests join in the lobby; returning guests can resume mid-game in the same browser. Use separate browsers/devices for different players.
- Choose Free-for-All or Teams, categories, 10/15/20 questions and a 15/25/40 second clock. Team members answer independently. The team score is the rounded average of members’ totals. Highest individual score gets MVP.
- Each correct answer earns 500 + up to 500 for speed, multiplied by 1 + 0.1 per prior consecutive hit (max 1.5×). A miss resets the streak. Before the last question, bet 0–100% of your points. A hit adds the stake on top of normal points; a miss or timeout loses the stake. No wager submitted means zero risk.
- Everyone locking in, the deadline, or the host's manual close ends a vote. The host advances the reveal and standings at the room’s pace. The room code button opens the room menu. Return to the lobby to invite more people or change modes. Sleeping phones appear away after 14 seconds; Parlor promotes the earliest eligible active seat after the host has been absent for 19 seconds.
- **Run It Back** keeps the roster and teams. In Teams, **Shuffle & replay** also redistributes seats. Only displayed prompts count as seen. The lobby and podium track the unused supply; change categories or shorten the game when the mix runs low. Rooms expire after 24 hours.

## Build and ship

Use Node 24, pnpm 10.34.5, Chrome for browser verification and access to the Manaburn and Parlor GitHub dependencies.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Wrangler runs the Vite build and serves the client and room Worker together on port 8793. For testing on real devices, use a reachable HTTPS origin so the QR link works on all phones. For a production release **only when approved**, run `pnpm deploy` with Wrangler authenticated for the configured Cloudflare account and zone. This single command builds the packs and static assets, applies the SQLite Durable Object migration and binds the custom domain in `wrangler.jsonc`. No Convex deployment, API keys, or other backend setup.

### Question packs

Drop files matching [the schema](schema/question-pack.schema.json) in `data/questions/`. Each pack contributes its category to the multi-select; an empty selection means All 2026 Mix. The included 24-question starter is one category, enough for two 10-question games. Add the rest of the party packs **before** launching for an all-night supply. Keep IDs stable, and do not remove active packs during a party. Each build validates IDs, normalized prompts, choices and metadata and bundles all packs **only in the Worker**.

### Verification

```sh
node scripts/validate-questions.mjs
pnpm exec tsc --noEmit
pnpm build
pnpm exec wrangler deploy --dry-run
pnpm exec manaburn-check src index.html
pnpm playthrough   # with pnpm dev running; GAME_URL can override the address
```

The [Playwright run](scripts/playthrough.mjs) drives a TV and three isolated phones through a full free-for-all, a Run It Back question, then a full team game in the same room. It checks matching scoreboards, locked picks across reload, wagers, no duplicates, and automatic handoff after closing the TV. [Screenshots](evidence/) cover both themes at 1440×900 and 390×844.

### Runtime

- React, Manaburn’s complete kit and its own Midnight Rush register. The parser-blocking bootstrap, CSS, Plex type, tactile springs, particles and game sounds run locally. First visit defaults to dark; Light, Dark and System and mute are saved per browser.
- The install script compiles the five Parlor packages from the locked source checkout into ignored `.parlor/` links. Parlor Core handles room policies, seats and presence; React/Web handle QR, heartbeat and wake lock. Parlor Auth signs 24-hour room-bound HttpOnly cookies with a per-room secret created inside the object.
- A Worker routes each code to one SQLite-backed PartyRoom with Parlor Cloudflare’s durable SQL driver, hibernating WebSockets and alarms. The server owns the deck, deadlines, scores, bets, host and seen IDs. Each client gets a seat-specific projection without other picks or an answer key. Convex is a local peer dependency of the adapter, not a service.
