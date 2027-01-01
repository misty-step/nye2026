# NYE 2026 Trivia (`nye2026.mistystep.io`)

Accountless, phone-first **2026 New Year's Eve Trivia Party Game** built for living-room game night.

- **Design System:** 100% `@misty-step/manaburn` (`github:misty-step/manaburn#master`) with its own celebratory NYE 2026 aesthetic (TV/Host big-screen view + phone controller).
- **Multiplayer Engine:** `misty-step/parlor` (`@parlor/core`, `@parlor/auth`, `@parlor/react`, `@parlor/web`, `@parlor/cloudflare`) on Cloudflare Workers + Durable Objects (`account_id: b069014f6a46558ea9146fb6c4ff8f6c`, route `nye2026.mistystep.io`).
- **Modes:** Free-for-All & Team Play + unlimited zero-repeat **Run It Back** rematches.
- **Question Packs:** Pluggable verified 2026 packs under `data/questions/*.json` validated by `node scripts/validate-questions.mjs`.
