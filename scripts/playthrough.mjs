#!/usr/bin/env node
// Plays real games: one TV, several phones, one room, against a running Worker.
//   pnpm dev                                  (in another terminal)
//   node scripts/playthrough.mjs solo         free-for-all, a mid-question refresh, Run It Back
//   node scripts/playthrough.mjs teams        make, join, rename, auto-balance, play, remix
//   node scripts/playthrough.mjs deck         run back until the deck is dry (small decks only)
//   node scripts/playthrough.mjs handoff      a phone sleeps, then the TV goes dark
//   node scripts/playthrough.mjs crowd        a full room of 24, and a host who plays along
//   node scripts/playthrough.mjs roster       2 to 24 players across 2 to 6 teams
//   node scripts/playthrough.mjs rack         pick categories on the TV and on a phone, by tap
//   node scripts/playthrough.mjs fit          lay out every question in the bank on TVs and phones, and measure it
// Each takes about a minute. Screenshots land in evidence/. PW_CHANNEL=chrome uses the installed Chrome.
// MOTION=reduce plays it with reduced motion, and EVIDENCE=dir saves the screenshots somewhere else.
import { readdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { curly } from "./curly.mjs";

const scenario = process.argv[2] ?? "solo";
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
// Nobody is looking at these, so nothing needs to animate.
const unseen = ["deck", "handoff"].includes(scenario) || process.env.MOTION === "reduce";
const EVIDENCE = process.env.EVIDENCE ?? "evidence";
const answers = new Map(readdirSync("data/questions").filter((f) => f.endsWith(".json"))
  .flatMap((f) => JSON.parse(readFileSync(`data/questions/${f}`, "utf8")).questions)
  .map((q) => [curly(q.prompt.trim()), curly(q.choices[q.answerIndex].trim())]));

const started = Date.now();
const log = (text) => console.log(`[${scenario} ${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s] ${text}`);
function check(ok, text) {
  if (!ok) throw new Error(`FAILED: ${text}`);
  log(`ok  ${text}`);
}
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
const problems = [];
async function open(name, { width, height, scheme, touch }) {
  const context = await browser.newContext({
    viewport: { width, height }, colorScheme: scheme, reducedMotion: unseen ? "reduce" : "no-preference", hasTouch: touch, isMobile: touch,
    deviceScaleFactor: touch ? 2 : 1,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") problems.push(`${name}: ${message.text()}`); });
  return page;
}
const tv = (scheme) => open("tv", { width: 1440, height: 900, scheme });
const shot = async (page, name, wait = 900) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${EVIDENCE}/${name}.png` });
};
const number = (text) => Number(text.replace(/[^\d]/g, ""));

async function createRoom(page) {
  await page.goto(BASE);
  await page.getByRole("button", { name: "Host on this screen" }).click();
  await page.waitForURL(/\/tv\/[A-Z]{4}$/);
  return page.url().slice(-4);
}
/** Types the four letters at the front door, like someone without a camera. */
async function join(name, code, scheme) {
  const page = await open(name, { width: 390, height: 844, scheme, touch: true });
  await page.goto(BASE);
  await page.getByLabel("Got a room code?").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Join the party" }).click();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: /I’m in|Jump in/ }).click();
  await page.getByText(`You’re in, ${name}.`).waitFor();
  return { name, page };
}
const skip = (host, label) => host.getByRole("button", { name: label, exact: true }).click();

/** The same moment in both themes. */
async function pair(page, name, wait = 900) {
  await page.waitForTimeout(wait);
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(260);
    // A busy machine fades slowly. Wait until no colour is still on its way.
    await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === "running"), null, { timeout: 2_000 }).catch(() => {});
    await page.screenshot({ path: `${EVIDENCE}/${name}-${colorScheme}.png` });
  }
}

/** One whole game. Returns every prompt it asked. */
async function playGame(host, phones, seen, { length, accuracy, on = {} }) {
  const prompts = [];
  await skip(host, "Skip");
  for (let n = 1; n <= length; n++) {
    await host.locator('.stage[data-phase="ready"]').waitFor();
    if (n === length) await on.final?.();
    await skip(host, "Skip");
    if (n === length && length > 1) {
      // With no points on the board there is nothing to bet, and the room moves straight on.
      await host.locator('.stage:is([data-phase="wager"], [data-phase="question"])').waitFor();
      if (await host.locator('.stage[data-phase="wager"]').count()) await on.wager?.();
      for (const [i, { page }] of phones.entries()) {
        if (!(await page.locator(".wager").count())) continue;
        await page.getByRole("button", { name: i === 0 ? "All in" : "50%", exact: true }).click();
        await page.locator(".wager .pill-gold").click();
      }
    }
    await host.locator('.stage[data-phase="question"]').waitFor();
    const prompt = await host.locator(".prompt").innerText();
    if (!answers.has(prompt)) throw new Error(`Unknown prompt: ${prompt}`);
    if (seen.has(prompt)) throw new Error(`FAILED: repeated "${prompt}"`);
    seen.add(prompt);
    prompts.push(prompt);
    await on.question?.(n);
    const right = answers.get(prompt);
    await Promise.all(phones.map(async ({ page }, i) => {
      const thumbs = page.locator(".thumb");
      await thumbs.first().waitFor();
      const texts = await thumbs.locator(".thumb-text").allInnerTexts(), good = texts.indexOf(right);
      if (await page.locator(".thumb[data-mine]").count()) return;
      await thumbs.nth(accuracy(i, n) ? good : (good + 1 + (i % 3)) % 4).click();
    }));
    await host.locator('.ask[data-open]').waitFor();
    if ((await host.locator(".choice[data-right] .choice-text").innerText()) !== right) throw new Error("FAILED: wrong answer lit up");
    await on.reveal?.(n);
    await host.getByRole("button", { name: n === length ? "See the podium" : "Scores" }).click();
    if (n < length) {
      await host.locator('.stage[data-phase="standings"]').waitFor();
      await on.standings?.(n);
      await skip(host, "Next question");
    }
  }
  await host.locator('.stage[data-phase="podium"]').waitFor();
  return prompts;
}
/**
 * The TV's board and every phone must show exactly what the room holds. Scores
 * count up on screen, so wait for them to land. A real mismatch never lands.
 */
async function compare(host, phones, room) {
  const truth = Object.fromEntries(room.view.players.map(({ name, score }) => [name, score]));
  const read = async () => {
    const board = Object.fromEntries(await host.locator(".board-row").evaluateAll((rows) => rows.map((row) => [
      row.querySelector(".board-name").firstChild.textContent, Number(row.querySelector(".board-score").textContent.replace(/[^\d]/g, "")),
    ])));
    const wrong = [];
    for (const { name, page } of phones) {
      const mine = number(await page.locator(".phone-score").innerText());
      if (mine !== truth[name] || board[name] !== truth[name]) wrong.push(`${name}: room ${truth[name]}, TV ${board[name]}, phone ${mine}`);
    }
    return wrong;
  };
  let wrong = await read();
  for (let i = 0; i < 20 && wrong.length; i++) { await host.waitForTimeout(300); wrong = await read(); }
  if (wrong.length) throw new Error(`FAILED: scores disagree. ${wrong.join("; ")}`);
  return truth;
}

const joinAll = (names, code) => Promise.all(names.map((name, i) => join(name, code, i % 2 ? "light" : "dark")));
const fresh = async (page) => parseInt(await page.locator(".fresh b").innerText(), 10);
const start = (host) => host.getByRole("button", { name: "Pop the cork" }).click();

/** A player with no screen: the same pass and the same socket as a phone. With no name, it only watches. */
async function bot(name, code) {
  const post = await fetch(`${BASE}/api/guest`, { method: "POST", body: "{}" });
  const { token } = await post.json();
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/api/rooms/${code}/ws`);
  const me = { name, ws, view: null, notice: null, send: (message) => ws.send(JSON.stringify(message)) };
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.t === "state") me.view = m.view; else me.notice ??= m.message; };
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  me.send({ t: "hello", token, screen: !name });
  if (name) me.send({ t: "join", name });
  for (let i = 0; i < 100 && !(name ? me.view?.you.isPlayer : me.view) && !me.notice; i++) await new Promise((done) => setTimeout(done, 50));
  return me;
}

const scenarios = {
  async solo() {
    const host = await tv("dark");
    await host.goto(BASE);
    await pair(host, "home", 900);
    const door = await open("door", { width: 390, height: 844, scheme: "dark", touch: true });
    await door.goto(BASE);
    await pair(door, "phone-home", 600);
    await door.context().close();
    const code = await createRoom(host), deck = await fresh(host);
    const phones = await joinAll(["Maya", "Theo", "Priya"], code);
    await host.locator(".chip").nth(2).waitFor();
    check((await host.locator(".chip").count()) === 3, "three phones joined by typing the code");
    const seen = new Set(), watcher = await bot("", code);
    await start(host);
    await shot(host, "host-countdown-dark", 500);
    await playGame(host, phones, seen, {
      length: 10, accuracy: (i, n) => (n + i) % (i + 3) !== 0,
      on: {
        async question(n) {
          if (n === 2) {
            await Promise.all([shot(phones[0].page, "phone-controller-dark"), shot(phones[1].page, "phone-controller-light")]);
            await phones[0].page.locator(".thumb").first().click();
            await pair(phones[0].page, "phone-locked", 500);
            check(/Waiting on (Theo and Priya|Priya and Theo)/.test(await phones[0].page.locator(".lock-note").innerText()), "a locked phone names who it is waiting for");
          }
          if (n === 3) {
            await phones[2].page.reload();
            await phones[2].page.locator(".thumb").first().waitFor();
            check((await phones[2].page.locator(".rank-pill").count()) === 1, "a refresh mid-question brought the same player back");
          }
        },
        async reveal(n) { if (n === 2) await Promise.all([shot(phones[0].page, "phone-reveal-dark", 1_400), shot(phones[1].page, "phone-reveal-light", 1_400)]); },
        async standings(n) {
          if (n === 4 || n === 9) check(Object.values(await compare(host, phones, watcher)).some((score) => score > 0), `after question ${n}, the TV and all three phones match the room's scores`);
          if (n === 6) await Promise.all([pair(host, "host-standings", 2_300), pair(phones[0].page, "phone-standings", 1_500)]);
        },
        async final() { await shot(host, "host-final-dark", 700); },
        async wager() { await Promise.all([shot(phones[0].page, "phone-wager-dark"), shot(phones[1].page, "phone-wager-light"), pair(host, "host-wager")]); },
      },
    });
    check(seen.size === 10, "game 1 asked 10 different questions");
    await shot(host, "podium-dark", 4_600);
    await pair(host, "podium", 0);
    await shot(phones[0].page, "phone-podium-dark", 0);
    check((await fresh(host)) === deck - 10, `the podium says ${deck - 10} of ${deck} questions are still fresh`);
    await host.getByRole("button", { name: "Run It Back" }).click();
    await playGame(host, phones, seen, { length: 10, accuracy: () => true });
    check(seen.size === 20 && (await fresh(host)) === deck - 20, "Run It Back asked 10 more with zero repeats");
  },

  async deck() {
    const host = await tv("dark"), code = await createRoom(host), deck = await fresh(host);
    if (deck > 40) return log(`skipped: ${deck} questions would take all night`);
    const phones = await joinAll(["Maya", "Theo"], code), seen = new Set();
    for (let round = 1, left = deck; left > 0; round++) {
      await host.getByRole("button", { name: round === 1 ? "Pop the cork" : "Run It Back" }).click();
      const length = Math.min(10, left);
      await playGame(host, phones, seen, { length, accuracy: () => round % 2 === 1 });
      left -= length;
      check(seen.size === deck - left, `round ${round} asked ${length} fresh questions, ${left} left`);
    }
    check(await host.getByRole("button", { name: "Run It Back" }).isDisabled(), "a dry deck can't be run back by accident");
    await host.getByRole("button", { name: "Refill the deck" }).click();
    await host.waitForFunction((n) => document.querySelector(".fresh b").textContent.startsWith(String(n)), deck);
    check(true, "the host can refill it on purpose");
  },

  async teams() {
    const host = await tv("light"), code = await createRoom(host);
    const phones = await joinAll(["Maya", "Theo", "Priya", "Sam"], code);
    await host.getByRole("tab", { name: "Teams" }).click();
    await host.getByRole("button", { name: "Add a team" }).click();
    await host.locator(".team").nth(2).waitFor();
    const [maya, theo] = phones.map(({ page }) => page);
    await maya.locator(".team").nth(1).getByRole("button", { name: /^Join / }).click();
    await maya.getByRole("button", { name: "Rename Champagne Supernova" }).click();
    await maya.getByLabel("Team name").fill("The Corkscrews");
    await maya.getByLabel("Team name").press("Enter");
    await host.getByRole("heading", { name: "The Corkscrews" }).waitFor();
    check(true, "a player joined a team and renamed it, and the TV followed");
    await theo.getByRole("button", { name: "Start a new team" }).click();
    await host.locator(".team").nth(3).waitFor();
    await theo.getByLabel("Team name").fill("Brut Force");
    await theo.getByRole("button", { name: "Save" }).click();
    await host.getByRole("heading", { name: "Brut Force" }).waitFor();
    check((await theo.locator(".team[data-mine] h3").innerText()) === "Brut Force", "a player started a team and named it in one go");
    await Promise.all([shot(maya, "phone-teams-dark", 900), shot(theo, "phone-teams-light", 900)]);
    await host.locator(".team").nth(3).getByRole("button", { name: /^Remove (?!Maya|Theo|Priya|Sam)/ }).click();
    await host.locator(".team").nth(3).waitFor({ state: "detached" });
    await host.locator(".team").nth(2).getByRole("button", { name: /^Remove (?!Maya|Theo|Priya|Sam)/ }).click();
    await host.locator(".team").nth(2).waitFor({ state: "detached" });
    await host.getByRole("button", { name: "Shuffle teams" }).click();
    await host.waitForFunction(() => [...document.querySelectorAll(".team")].every((team) => team.querySelectorAll(".chip").length === 2));
    check(true, "a shuffle put two players on each team");
    await shot(host, "host-lobby-light", 900);
    await host.emulateMedia({ colorScheme: "dark" });
    await Promise.all([shot(host, "host-lobby-dark"), pair(maya, "phone-lobby")]);
    const seen = new Set();
    await start(host);
    await playGame(host, phones, seen, {
      length: 10, accuracy: (i, n) => (n * 7 + i * 3) % 5 > 1,
      on: {
        async question(n) { if (n === 3) await pair(host, "host-question", 1_500); if (n === 4) await host.emulateMedia({ colorScheme: "light" }); },
        async reveal(n) {
          if (n !== 4) return;
          await shot(host, "host-pop-light", 250);
          await shot(host, "host-reveal-light", 2_200);
        },
        async standings(n) {
          if (n !== 5) return;
          await shot(host, "host-teams-light", 2_300);
          check((await host.locator(".board-row").count()) === 2 && (await host.locator(".board-row .mvp").count()) > 0, "the board ranks the teams and names an MVP");
        },
      },
    });
    await Promise.all([shot(host, "podium-teams-light", 4_800), shot(theo, "phone-podium-light", 4_800)]);
    await host.getByRole("button", { name: "Shuffle teams and go again" }).click();
    await host.locator('.stage[data-phase="countdown"]').waitFor();
    await playGame(host, phones, seen, { length: 10, accuracy: (i) => i < 2 });
    check(seen.size === 20, "a reshuffled rematch asked 10 more with zero repeats");
  },

  async handoff() {
    const host = await tv("dark"), code = await createRoom(host);
    const phones = await joinAll(["Maya", "Theo"], code), [maya, theo] = phones.map(({ page }) => page);
    await start(host);
    await skip(host, "Skip");
    await theo.context().setOffline(true);
    await theo.evaluate(() => dispatchEvent(new Event("offline")));
    await host.locator('.stage[data-phase="question"]').waitFor();
    await theo.context().setOffline(false);
    await theo.evaluate(() => dispatchEvent(new Event("online")));
    await theo.locator(".thumb").first().click();
    await host.locator('.lock-row li[data-locked]').waitFor();
    check(true, "a phone that lost its signal came back in time to answer");
    await host.getByRole("button", { name: "Pause the game" }).click();
    await maya.locator(".paused").waitFor();
    await maya.waitForTimeout(1_500);
    await host.getByRole("button", { name: "Resume", exact: true }).click();
    await maya.locator(".paused").waitFor({ state: "detached" });
    check(true, "pause and resume reached the phones");
    const dark = Date.now();
    await host.context().close();
    const next = await Promise.race(phones.map(async ({ name, page }) => { await page.locator(".host-bar").waitFor({ timeout: 65_000 }); return name; }));
    check(true, `hosting moved to ${next}'s phone ${((Date.now() - dark) / 1000).toFixed(0)}s after the TV dropped`);
    const heir = phones.find(({ name }) => name === next).page;
    await heir.locator(".game-controls .mb-pill-secondary").last().click();
    check(true, "the new host can move the game on");
  },

  async crowd() {
    const host = await tv("dark"), code = await createRoom(host);
    const names = ["Alexandra", "Bo", "Carmen", "Dev", "Elena", "Farouk", "Grandma Jo", "Hiro", "Imani", "Jules", "Kit", "Lucía", "Mohammed", "Nia", "Oskar", "Pilar", "Quinn", "Ravi", "Svetlana", "Tomás", "Uma", "Vincent the Great", "Wren", "Xochitl"];
    const bots = [];
    for (const name of names) bots.push(await bot(name, code));
    await host.locator(".chip").nth(23).waitFor();
    check(bots.every(({ view }) => view?.you.isPlayer), "24 players fit in one room");
    check((await bot("Late", code)).notice !== null, "the 25th is told the room is full");
    await shot(host, "crowd-lobby-dark");
    await host.getByRole("tab", { name: "Teams" }).click();
    for (let i = 2; i < 4; i++) { await host.getByRole("button", { name: "Add a team" }).click(); await host.locator(".team").nth(i).waitFor(); }
    await host.getByRole("button", { name: "Shuffle teams" }).click();
    await shot(host, "crowd-teams-dark", 1_500);
    await host.getByRole("tab", { name: "Free-for-all" }).click();
    // One leaves, and the host takes the open seat to play along on the big screen.
    bots.pop().send({ t: "leave" });
    await host.locator(".chip").nth(23).waitFor({ state: "detached" });
    await host.getByRole("checkbox", { name: "Just the TV" }).click();
    await host.locator(".chip").nth(23).waitFor();
    check(true, "the host switched from TV to playing along");
    await start(host);
    await skip(host, "Skip");
    await host.locator('.stage[data-phase="ready"]').waitFor();
    await shot(host, "crowd-ready-dark", 800);
    await skip(host, "Skip");
    await host.locator('.stage[data-phase="question"]').waitFor();
    for (const [i, { send, view }] of bots.entries()) if (i < 17) send({ t: "answer", question: view.question.id, choice: (i * i) % 4 });
    await shot(host, "crowd-question-dark", 1_500);
    for (const [i, { send, view }] of bots.entries()) if (i >= 17) send({ t: "answer", question: view.question.id, choice: i % 4 });
    await host.locator("button.choice").first().click();
    await host.locator('.ask[data-open]').waitFor();
    check(true, "the question closed itself when all 24 had answered");
    await shot(host, "crowd-reveal-dark", 2_300);
    await host.getByRole("button", { name: "Scores" }).click();
    await shot(host, "crowd-standings-dark", 2_600);
    for (const { ws } of bots) ws.close();
  },

  /** Two friends or a full house, in two teams or six: the TV shows everyone without scrolling. */
  async roster() {
    await Promise.all([[2, 5, 8], [12], [24]].map((sizes) => scenarios.rosterOf(sizes)));
  },
  async rosterOf(sizes) {
    const host = await tv("dark"), code = await createRoom(host), names = ["Alexandra", "Bo", "Carmen", "Grandma Jo", "Mohammed", "Vincent the Grea", "Wren", "Svetlana", "Ravi", "Uma", "Tomás", "Kit"];
    const hidden = (page) => page.evaluate(() => {
      const box = document.querySelector(".lobby-main .roster"), edge = box.getBoundingClientRect().bottom;
      return [...box.querySelectorAll(".chip, .team")].filter((node) => node.getBoundingClientRect().bottom > edge - 1 || node.scrollWidth > node.clientWidth + 1).length;
    });
    const phone = await join("Maya", code, "dark"), bots = [];
    await host.getByRole("tab", { name: "Teams" }).click();
    await host.locator(".team").nth(1).waitFor();
    for (const players of sizes) {
      while (bots.length < players - 1) bots.push(await bot(names[bots.length % 12], code));
      await host.locator(".chip").nth(players - 1).waitFor();
      for (const teams of [2, 3, 4, 6]) {
        if (teams > players) continue;
        while (await host.locator(".team").count() > teams) { const n = await host.locator(".team").count(); await host.locator(".team header .tool:last-child").last().click({ force: true }); await host.locator(".team").nth(n - 1).waitFor({ state: "detached" }); }
        while (await host.locator(".team").count() < teams) { const n = await host.locator(".team").count(); await host.getByRole("button", { name: "Add a team" }).click(); await host.locator(".team").nth(n).waitFor(); }
        await host.getByRole("button", { name: "Shuffle teams" }).click();
        await host.waitForTimeout(750);
        if (players === 12) await shot(host, `host-12-in-${teams}-dark`, 0);
        const lost = await hidden(host);
        check(lost === 0, `${players} players in ${teams} teams: everyone is on the TV`);
      }
    }
    if (sizes.includes(12)) await shot(phone.page, "phone-12-in-6-dark", 300);
    check((await phone.page.evaluate(() => document.documentElement.scrollWidth)) <= 390, `${sizes.at(-1)} players: nothing runs off the side of a phone`);
    for (const { ws } of bots) ws.close();
  },

  async rack() {
    const host = await tv("dark"), code = await createRoom(host);
    await pair(host, "host-empty");
    const phone = await join("Maya", code, "dark"), watcher = await bot("", code);
    const ask = (page, name) => page.locator(".category", { hasText: name });
    const on = (page) => page.locator('.category[aria-pressed="true"]').count();
    const agree = async (count, text) => {
      for (let i = 0; i < 40 && (watcher.view.settings.categories.length || 13) !== count; i++) await host.waitForTimeout(50);
      check((watcher.view.settings.categories.length || 13) === count, text);
    };
    const drive = async (page, where) => {
      const all = watcher.view.freshTotal;
      check((await on(page)) === 13 && (await fresh(page)) === all, `${where}: all 13 categories start on, ${all} questions fresh`);
      await ask(page, "Sports").click();
      check((await on(page)) === 1, `${where}: one tap plays just that category`);
      await page.waitForFunction(() => document.querySelector(".fresh b").innerText === "90");
      // Faster than the room can answer. None of these may get lost.
      for (const name of ["Tech", "Film", "Wild", "Gaming"]) await ask(page, name).click({ delay: 0 });
      await agree(5, `${where}: four quick taps all landed in the room`);
      await page.waitForFunction(() => document.querySelector(".fresh b").innerText === "407");
      check(true, `${where}: the live count reads 407`);
      await pair(page, `${where}-rack`, 1_200);
      await page.getByRole("button", { name: "Flip", exact: true }).click();
      await agree(8, `${where}: flip plays the other eight`);
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      check((await on(page)) === 0 && (await page.getByRole("button", { name: "Pick a category" }).isDisabled()), `${where}: clear empties the rack and holds the start`);
      await ask(page, "Food").click();
      await agree(1, `${where}: the next tap starts from just that one`);
      await page.getByRole("button", { name: "Select all" }).click();
      await agree(13, `${where}: select all brings back all 13`);
    };
    await drive(host, "host");
    await host.getByRole("button", { name: "Make Maya the host" }).click({ force: true });
    await phone.page.locator(".rack").waitFor();
    await drive(phone.page, "phone");
    await phone.page.evaluate(() => scrollTo(0, 0));
    await pair(phone.page, "phone-host");
  },

  /** One real room, paused on a real question. Then every question in the bank is put through the same socket. */
  async fit() {
    const bank = JSON.parse(readFileSync("worker/generated/bank.json", "utf8"));
    const sizes = [["tv", 1440, 900], ["tv", 1280, 720], ["tv", 1920, 1080], ["phone", 390, 844], ["phone", 390, 664], ["phone", 375, 667], ["phone", 360, 640]];
    const host = await tv("dark"), code = await createRoom(host), pages = [];
    // Keep hold of the page's own socket handler, so a question can be handed to it as if the room had sent it.
    const listen = () => {
      const Real = window.WebSocket;
      window.WebSocket = class extends Real {
        constructor(...args) {
          super(...args);
          window.line = this;
          this.addEventListener("message", ({ data }) => { const m = data === "pong" ? {} : JSON.parse(data); if (m.t === "state") window.real = m.view; });
        }
      };
    };
    for (const [kind, width, height] of sizes) {
      const page = await open(`${kind}-${width}`, { width, height, scheme: "dark", touch: kind === "phone" });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(listen);
      await page.goto(`${BASE}/${kind === "tv" ? "tv/" : ""}${code}`);
      if (kind === "phone") { await page.getByLabel("Your name").fill(`P${width}x${height}`); await page.getByRole("button", { name: "I’m in" }).click(); await page.locator(".phone-lobby").waitFor(); }
      pages.push({ page, kind, label: `${kind} ${width}x${height}` });
    }
    await start(host);
    await skip(host, "Skip"); await skip(host, "Skip");
    await host.locator('.stage[data-phase="question"]').waitFor();
    await host.getByRole("button", { name: "Pause the game" }).click();
    await host.locator(".paused").waitFor();
    for (const { page } of pages) await page.waitForFunction(() => window.real?.paused);
    /** Runs in the page: every question, asked and then revealed, measured where it lands. */
    const sweep = async ({ kind, bank }) => {
     const hand = window.line.onmessage, { real } = window, problems = [];
     window.line.onmessage = null;
     const turn = () => new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = done; port2.postMessage(0); });
     const measure = () => {
      const bad = [], seen = (selector) => [...document.querySelectorAll(selector)];
      const inside = (node, box, slack = 1) => { const a = node.getBoundingClientRect(), b = box.getBoundingClientRect(); return a.top >= b.top - slack && a.left >= b.left - slack && a.right <= b.right + slack && a.bottom <= b.bottom + slack; };
      const view = { getBoundingClientRect: () => ({ top: 0, left: 0, right: innerWidth, bottom: innerHeight }) };
      if (document.documentElement.scrollWidth > innerWidth) bad.push("sideways scroll");
      if (kind === "tv") {
        for (const node of seen(".prompt")) if (!inside(node, node.parentElement, 2)) bad.push("prompt");
        for (const node of seen(".choice-text")) if (!inside(node, node.parentElement)) bad.push("choice");
        for (const node of seen(".blurb")) if (!inside(node, view) || node.offsetHeight > node.parentElement.clientHeight + 1) bad.push("blurb");
        const size = parseFloat(getComputedStyle(seen(".prompt")[0]).fontSize);
        return { bad, size };
      }
      for (const node of seen(".thumb-text")) if (!inside(node, node.closest(".thumb"))) bad.push("choice");
      if (seen(".thumb").length) for (const node of seen(".thumb, .phone-prompt, .lock-note")) if (!inside(node, view)) bad.push(`${node.className} off screen`);
      if (seen(".result-blurb").length) for (const node of seen(".result > *")) if (node.scrollWidth > node.clientWidth + 1) bad.push("result");
      return { bad, size: parseFloat(getComputedStyle(seen(".phone-prompt, .result-blurb")[0]).fontSize) };
     };
     let smallest = Infinity, tightest = null;
     const show = async (q, open) => {
      const category = bank.categories.find(({ id }) => id === q.categoryId), ids = real.players.map(({ id }) => id), pickers = [0, 1, 2, 3].map((i) => ids.filter((_, n) => n % 4 === i));
      const view = {
        ...real, paused: false, deadline: real.now + 9e6, remaining: null, phase: open ? "reveal" : "question",
        question: { ...real.question, id: q.id, categoryName: category.name, icon: category.icon, difficulty: q.difficulty, prompt: q.prompt, choices: q.choices },
        reveal: open ? { answer: q.answerIndex, counts: pickers.map((list) => list.length), pickers, blurb: q.revealBlurb, source: q.sourceNote, month: q.month, fastestId: ids[q.answerIndex % ids.length], fastestMs: 12_345 } : null,
        you: { ...real.you, result: open ? { correct: false, answered: true, base: 0, speed: 0, streakBonus: 0, wager: 0, delta: 0 } : null },
      };
      hand.call(window.line, { data: JSON.stringify({ t: "state", view }) });
      const landed = () => open ? document.querySelector(".blurb p, .result-blurb")?.textContent === q.revealBlurb : document.querySelector(".prompt, .phone-prompt")?.textContent === q.prompt && !document.querySelector(".ask[data-open]");
      for (let i = 0; i < 5_000 && !landed(); i++) await turn();
      if (!landed()) problems.push(`${q.id}: never appeared`);
     };
     for (const q of bank.questions) for (const open of [false, true]) {
      await show(q, open);
      const { bad, size } = measure();
      if (bad.length) problems.push(`${q.id} ${open ? "reveal" : "question"}: ${[...new Set(bad)].join(", ")}`);
      if (!open && size < smallest) { smallest = size; tightest = q; }
     }
     await show(tightest, false);
     return { problems, smallest, tightest: tightest.id, count: bank.questions.length };
    };
    await Promise.all(pages.map(async ({ page, kind, label }) => {
      await page.evaluate(() => document.fonts.ready);
      const { problems: bad, smallest, tightest, count } = await page.evaluate(sweep, { kind, bank });
      await page.screenshot({ path: `/tmp/fit-${label.replace(/\W/g, "-")}.png` });
      if (bad.length) console.log(`${label}\n${bad.slice(0, 12).join("\n")}`);
      check(bad.length === 0, `${label}: ${count} questions, asked and revealed, nothing clipped. Smallest question type ${smallest.toFixed(0)}px (${tightest})`);
    }));
  },
};

try {
  if (!scenarios[scenario]) throw new Error(`Pick one of: ${Object.keys(scenarios).join(", ")}`);
  await scenarios[scenario]();
  check(problems.length === 0, `no page errors${problems.length ? `: ${[...new Set(problems)].join(" | ")}` : ""}`);
  log("PASS");
} catch (error) {
  console.error(`[${scenario}] ${error.stack}`);
  console.error(problems.slice(0, 5).join("\n"));
  for (const [i, context] of browser.contexts().entries()) await context.pages()[0]?.screenshot({ path: `/tmp/fail-${scenario}-${i}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  process.exit();
}
