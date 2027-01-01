#!/usr/bin/env node
// Gathers every data/questions/*.json into the one file the Worker carries.
// Drop a pack in and build: nothing else changes. A broken pack stops the
// build here, before it can reach a party.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { curly } from "./curly.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "data/questions");
const STARTER = "starter-2026.json";
// The starter deck stands in until the real packs arrive. It covers the year's
// headlines, so dealing it beside them would ask the same thing twice.
const ENOUGH_WITHOUT_STARTER = 60;

execFileSync(process.execPath, [join(root, "scripts/validate-questions.mjs"), dir], { stdio: "inherit" });

const read = (file) => ({ file, pack: JSON.parse(readFileSync(join(dir, file), "utf8")) });
let packs = readdirSync(dir).filter((file) => file.endsWith(".json")).sort().map(read);
const others = packs.filter(({ file }) => file !== STARTER);
if (others.reduce((sum, { pack }) => sum + pack.questions.length, 0) >= ENOUGH_WITHOUT_STARTER) packs = others;

/** A couch can't click a link, so name the site instead. */
const credit = (note) => [...new Set(note.trim().replace(/https?:\/\/(?:www\.)?([^/\s,;)]+)[^\s,;)]*/g, "$1").split(/\s*;\s*/))].join("; ");

const categories = new Map();
const questions = [];
for (const { pack } of packs) {
  if (!categories.has(pack.categoryId)) {
    categories.set(pack.categoryId, {
      id: pack.categoryId,
      name: pack.categoryName,
      icon: pack.accentIcon ?? "",
      tagline: pack.tagline ?? "",
    });
  }
  for (const q of pack.questions) {
    questions.push({
      id: q.id,
      categoryId: q.categoryId,
      difficulty: q.difficulty,
      month: q.month2026,
      prompt: curly(q.prompt.trim()),
      choices: q.choices.map((choice) => curly(String(choice).trim())),
      answerIndex: q.answerIndex,
      revealBlurb: curly(q.revealBlurb.trim()),
      sourceNote: curly(credit(q.sourceNote)),
    });
  }
}

const out = join(root, "worker/generated/bank.json");
const next = JSON.stringify({ categories: [...categories.values()], questions });
mkdirSync(dirname(out), { recursive: true });
// Leave an unchanged file alone, or `wrangler dev` would rebuild forever.
let before = "";
try { before = readFileSync(out, "utf8"); } catch { /* first build */ }
if (before !== next) writeFileSync(out, next);
console.log(`Deck: ${questions.length} questions in ${categories.size} ${categories.size === 1 ? "category" : "categories"} from ${packs.length} ${packs.length === 1 ? "pack" : "packs"}.`);
