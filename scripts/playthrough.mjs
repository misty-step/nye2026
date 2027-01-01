// Run with pnpm dev in another terminal. No fake clock, mocked sockets or backend shortcuts.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
const base = process.env.GAME_URL || "http://127.0.0.1:8793";
const bank = JSON.parse(readFileSync("worker/bank.json")).flatMap((p) => p.questions);
const browser = await chromium.launch({ channel: "chrome" });
const pages = [],
  seen = new Set(),
  errors = [];
async function device(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 500 });
  pages.push(page);
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(base);
  return page;
}
const btn = (page, name) => page.getByRole("button", { name, exact: true });
const click = (page, name) => btn(page, name).click();
const theme = async (p, t) => {
  await click(p, "Theme");
  await click(p, t);
};
async function shot(page, name) {
  await page.waitForTimeout(800);
  await page.evaluate(() => document.fonts.ready);
  const size = await page.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight]);
  console.log(name, ...size);
  await page.screenshot({ path: "evidence/" + name + ".png" });
}
const group = (fn) => Promise.all(pages.map(fn));
const wait = (selector) => group((p) => p.waitForSelector(selector));
async function scores() {
  await wait(".ranking");
  const results = await group((p) => p.locator(".ranking").allTextContents());
  for (const rows of results) assert.deepEqual(rows, results[0]);
  console.log("synced", results[0].join(" / "));
}
async function question() {
  await wait(".question .answer");
  const ids = await group((p) => p.locator(".board").getAttribute("data-question"));
  assert.equal(new Set(ids).size, 1);
  const id = ids[0];
  assert(!seen.has(id), "repeated " + id);
  seen.add(id);
  console.log("fresh", seen.size, id);
  return bank.find((q) => q.id === id);
}
try {
  mkdirSync("evidence", { recursive: true });
  const host = await device(1440, 900);
  await shot(host, "title-dark");
  await click(host, "Host a party");
  await click(host, "TV only");
  await click(host, "Create room");
  const code = await host.locator(".invite h1").innerText();
  assert.match(code, /^[A-Z]{4}$/);
  console.log("Room", code);
  for (const name of ["Maya", "Theo", "Jules"]) {
    const p = await device(390, 844);
    await click(p, "Join a party");
    await p.locator(".letters").fill(code);
    await p.getByPlaceholder("Party name").fill(name);
    await click(p, "Join room");
    await p.waitForSelector(".roster");
  }
  const phones = pages.slice(1);
  const [maya, theo, jules] = phones;
  await theme(theo, "Light");
  await shot(host, "host-lobby-dark");
  await click(host, "Start game");
  async function match(team) {
    for (let round = 1; round <= 10; round++) {
      if (round === 10) {
        await wait(".wager");
        for (const [i, p] of phones.entries()) {
          await p.locator("input[type=range]").fill(String([50, 0, 100][i]));
          await click(p, "Lock wager");
        }
      }
      const q = await question();
      if (!team && round === 2) {
        await Promise.all([
          shot(host, "host-question-dark"),
          shot(maya, "phone-controller-dark"),
          shot(theo, "phone-controller-light"),
        ]);
        await theme(host, "Light");
      }
      for (const [i, p] of phones.entries()) {
        const choice = (q.answerIndex + (i === 0 || round % (i + 1) === 0 ? 0 : 1)) % 4;
        await p.locator(".answer").nth(choice).click();
        if (!team && round === 1 && i === 0) {
          await p.waitForSelector(".mine");
          await p.reload();
          await p.waitForSelector(".mine");
          assert.match(await p.locator(".personal").innerText(), /Maya/);
          console.log("reloaded with pick intact");
        }
      }
      await wait(".reveal");
      if (round === 10)
        assert.equal(await jules.locator(".personal span:last-child").last().innerText(), "0");
      if (!team && round === 2) {
        await shot(host, "host-reveal-light");
        await theme(host, "Dark");
      }
      await click(host, round === 10 ? "See podium" : "Leaderboard");
      if (round === 10) {
        if (!team) await shot(host, "podium-dark");
        await group((p) => click(p, "Standings"));
      }
      await scores();
      if (round === 10) await group((p) => click(p, "Close"));
      if (round !== 10) await click(host, round === 9 ? "Final Countdown" : "Next question");
    }
  }
  await match(false);
  await click(host, "Run It Back");
  await question();
  await click(host, "Room menu");
  await click(host, "End game & return to lobby");
  await click(host, "Teams");
  await maya
    .locator(".team")
    .first()
    .getByRole("button", { name: /Rename/ })
    .click();
  await maya.getByLabel("Team name").fill("Moonwalkers");
  await click(maya, "Save team");
  await host.getByText("Moonwalkers").waitFor();
  await click(jules, "Create team");
  await jules.getByLabel("Team name").fill("Fireflies");
  await click(jules, "Save team");
  await host.getByText("Fireflies").waitFor();
  await jules.getByText("Join team", { exact: true }).first().click();
  await click(host, "Auto-Balance");
  await host.locator(".team").nth(2).locator(".player").waitFor();
  const spare = await host.locator(".team").nth(2).locator(".player strong").innerText();
  await [maya, theo, jules][["Maya", "Theo", "Jules"].indexOf(spare)]
    .locator(".team")
    .first()
    .getByText("Join team", { exact: true })
    .click();
  await host.locator(".team").first().locator(".player").nth(1).waitFor();
  await click(host, "Start game");
  await match(true);
  await shot(host, "team-podium-dark");
  assert.equal(seen.size, 21);
  assert.match(await host.locator(".rematch").innerText(), new RegExp(bank.length - 21 + " fresh"));
  await click(host, "Back to lobby");
  await wait(".roster");
  await host.close();
  await maya.waitForSelector(".setup", { timeout: 26000 });
  console.log("host handed to Maya");
  assert.deepEqual(errors, []);
  console.log("PASS 2 matches + rematch, 21 unique questions, four synchronized devices");
} catch (err) {
  for (const [i, p] of pages.entries())
    if (!p.isClosed()) await p.screenshot({ path: "/tmp/fail" + i + ".png" });
  console.error(errors);
  throw err;
} finally {
  await browser.close();
}
