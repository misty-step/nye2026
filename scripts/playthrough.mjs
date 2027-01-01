#!/usr/bin/env node
// Plays real games: one TV, several phones, one room, against a running Worker.
//   pnpm dev                                  (in another terminal)
//   node scripts/playthrough.mjs solo         free-for-all, a mid-question refresh, Run It Back
//   node scripts/playthrough.mjs teams        make, join, rename, auto-balance, play, remix
//   node scripts/playthrough.mjs picker       phone host, subset, reload and a dozen players
//   node scripts/playthrough.mjs deck         run back until the deck is dry (small decks only)
//   node scripts/playthrough.mjs handoff      a phone sleeps, then the TV goes dark
//   node scripts/playthrough.mjs crowd        a full room of 24, and a host who plays along
// Each takes about a minute. Screenshots land in evidence/. PW_CHANNEL=chrome uses the installed Chrome.
import { readdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { curly } from "./curly.mjs";

const scenario = process.argv[2] ?? "solo";
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
// Nobody is looking at these, so nothing needs to animate.
const unseen = ["deck", "handoff"].includes(scenario);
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
  await page.screenshot({ path: `evidence/${name}.png`, scale: "css" });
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
      if (await thumbs.first().isDisabled()) return;
      const texts = await thumbs.locator("span").allInnerTexts(), good = texts.indexOf(right);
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
async function pickMix(host) {
  const pills = host.locator(".category");
  await pills.first().waitFor();
  const total = await fresh(host);
  const a = number(await pills.first().locator("small").innerText());
  const b = number(await pills.nth(1).locator("small").innerText());
  const checkMix = async (count, questions) => {
    await host.waitForFunction(([n, q]) => document.querySelectorAll('.category[aria-pressed=true]').length === n &&
      parseInt(document.querySelector(".fresh b").innerText, 10) === q, [count, questions]);
  };
  await pills.first().click();
  await checkMix(1, a);
  await pills.nth(1).click();
  await checkMix(2, a + b);
  await skip(host, "Clear");
  await checkMix(0, 0);
  check(await host.locator(".start").isDisabled(), "clear blocks start instead of dealing the whole bank");
  await skip(host, "Select all");
  await checkMix(await pills.count(), total);
  check(true, `focus, add, clear and restore all ${total} questions`);
}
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
    await shot(host, "home-dark", 1_200);
    const code = await createRoom(host), deck = await fresh(host);
    const phones = await joinAll(["Maya", "Theo", "Priya"], code);
    await host.locator(".chip").nth(2).waitFor();
    check((await host.locator(".chip").count()) === 3, "three phones joined by typing the code");
    await pickMix(host);
    const seen = new Set(), watcher = await bot("", code);
    await start(host);
    await shot(host, "host-countdown-dark", 500);
    await playGame(host, phones, seen, {
      length: 10, accuracy: (i, n) => (n + i) % (i + 3) !== 0,
      on: {
        async question(n) {
          if (n === 2) await Promise.all([shot(phones[0].page, "phone-controller-dark"), shot(phones[1].page, "phone-controller-light")]);
          if (n === 2) {
            const first = phones[0].page;
            const correct = answers.get(await host.locator(".prompt").innerText());
            await first.getByRole("button", { name: correct, exact: true }).tap();
            await first.locator(".lock-note b").waitFor();
            check(await first.locator(".thumb:disabled").count() === 4, "a confirmed answer locks every button");
            await shot(first, "phone-locked-dark", 460);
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
          if (n === 6) await Promise.all([shot(host, "host-standings-dark", 2_300), shot(phones[0].page, "phone-standings-dark", 1_500)]);
        },
        async final() { await shot(host, "host-final-dark", 700); },
        async wager() { await Promise.all([shot(phones[0].page, "phone-wager-dark"), shot(phones[1].page, "phone-wager-light"), shot(host, "host-wager-dark")]); },
      },
    });
    check(seen.size === 10, "game 1 asked 10 different questions");
    await shot(host, "podium-dark", 4_600);
    await shot(phones[0].page, "phone-podium-dark", 0);
    check((await fresh(host)) === deck - 10, `the podium says ${deck - 10} of ${deck} questions are still fresh`);
    await host.getByRole("button", { name: "Run It Back" }).click();
    await playGame(host, phones, seen, { length: 10, accuracy: () => true });
    check(seen.size === 20 && (await fresh(host)) === deck - 20, "Run It Back asked 10 more with zero repeats");
  },

  async picker() {
    const phone = await open("phone host", { width: 390, height: 844, scheme: "light", touch: true });
    await phone.goto(BASE);
    await shot(phone, "phone-home-light");
    await skip(phone, "Host on my phone");
    await phone.getByLabel("Your name").fill("Maya");
    await skip(phone, "Open the room");
    await pickMix(phone);
    await phone.locator(".category").nth(2).tap();
    await phone.locator(".category").nth(9).tap();
    await phone.locator(".category").nth(10).tap();
    await shot(phone, "phone-mix-light");
    const count = await fresh(phone);
    await phone.reload();
    check(await fresh(phone) === count, "the phone's subset survived a reload");
    await phone.getByRole("tab", { name: "Teams" }).tap();
    const code = phone.url().slice(-4);
    const players = [];
    for (const name of ["Theo", "Sol", "Grandma Josephine", "Amelia", "Harriet", "Parker", "Dev", "Lee", "Katherine", "Jules", "Tomás"]) players.push(await bot(name, code));
    await phone.getByRole("button", { name: "Auto-balance teams" }).tap();
    await phone.locator(".team .chip").nth(11).waitFor();
    await phone.locator(".phone-players").evaluate(heading => heading.scrollIntoView({ block: "start" }));
    await shot(phone, "phone-roster-light");
    check(true, "phone host seated 12 players");
    for (const { ws } of players) ws.close();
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
    const phones = await joinAll(["Maya", "Theo", "Priya"], code);
    await host.getByRole("tab", { name: "Teams" }).click();
    await host.getByRole("button", { name: "Add a team" }).click();
    await host.locator(".team").nth(2).waitFor();
    const [maya, theo] = phones.map(({ page }) => page);
    await maya.locator(".team").nth(1).getByRole("button", { name: "Join this team" }).click();
    await maya.getByRole("button", { name: "Rename Champagne Supernova" }).click();
    await maya.getByLabel("Team name").fill("The Corkscrews");
    await maya.getByLabel("Team name").press("Enter");
    await host.getByRole("heading", { name: "The Corkscrews" }).waitFor();
    check(true, "a player joined a team and renamed it, and the TV followed");
    await theo.getByRole("button", { name: "Start a new team" }).click();
    await host.locator(".team").nth(3).waitFor();
    check(true, "a player started a team of their own");
    await host.locator(".team").nth(3).getByRole("button", { name: /^Remove (?!Maya|Theo|Priya|Sam)/ }).click();
    await host.locator(".team").nth(3).waitFor({ state: "detached" });
    await host.locator(".team").nth(2).getByRole("button", { name: /^Remove (?!Maya|Theo|Priya|Sam)/ }).click();
    await host.locator(".team").nth(2).waitFor({ state: "detached" });
    await host.getByRole("button", { name: "Auto-balance teams" }).click();
    await host.waitForFunction(() => [...document.querySelectorAll(".team")].map(team => team.querySelectorAll(".chip").length).join() === "2,1");
    check(true, "auto-balance seated all three players on two teams");
    await shot(host, "host-lobby-light", 900);
    await host.emulateMedia({ colorScheme: "dark" });
    await Promise.all([shot(host, "host-lobby-dark"), shot(maya, "phone-lobby-dark")]);
    const seen = new Set();
    await start(host);
    await playGame(host, phones, seen, {
      length: 10, accuracy: (i, n) => (n * 7 + i * 3) % 5 > 1,
      on: {
        async question(n) { if (n === 3) await shot(host, "host-question-dark", 2_500); },
        async reveal(n) {
          if (n !== 4) return;
          await host.emulateMedia({ colorScheme: "light" });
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
    await host.getByRole("button", { name: "Remix teams" }).click();
    await host.locator('.stage[data-phase="countdown"]').waitFor();
    await playGame(host, phones, seen, { length: 10, accuracy: (i) => i < 2 });
    check(seen.size === 20, "a remixed rematch asked 10 more with zero repeats");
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
    await host.getByRole("button", { name: "Auto-balance teams" }).click();
    await shot(host, "crowd-teams-dark", 1_500);
    await host.getByRole("tab", { name: "Free-for-all" }).click();
    // One leaves, and the host takes the open seat to play along on the big screen.
    bots.pop().send({ t: "leave" });
    await host.locator(".chip").nth(23).waitFor({ state: "detached" });
    await host.getByRole("checkbox", { name: "Play along" }).click();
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
