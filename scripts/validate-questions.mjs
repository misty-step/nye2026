#!/usr/bin/env node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] || "data/questions";
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
if (!files.length) {
  console.error(`No question pack JSON files found in ${dir}`);
  process.exit(1);
}

const seenIds = new Set();
const seenPrompts = new Set();
let total = 0;
let errors = 0;

function fail(msg) {
  console.error(`ERROR: ${msg}`);
  errors++;
}

for (const file of files) {
  const full = join(dir, file);
  let pack;
  try {
    pack = JSON.parse(readFileSync(full, "utf8"));
  } catch (e) {
    fail(`${file}: invalid JSON: ${e.message}`);
    continue;
  }
  if (!pack.categoryId || !pack.categoryName || !Array.isArray(pack.questions)) {
    fail(`${file}: missing categoryId, categoryName, or questions array`);
    continue;
  }
  for (const [i, q] of pack.questions.entries()) {
    const loc = `${file}[${i}] (${q?.id || "no-id"})`;
    if (!q.id || seenIds.has(q.id)) fail(`${loc}: missing or duplicate id`);
    else seenIds.add(q.id);
    if (q.categoryId !== pack.categoryId) fail(`${loc}: categoryId mismatch (${q.categoryId} != ${pack.categoryId})`);
    if (!Array.isArray(q.choices) || q.choices.length !== 4) fail(`${loc}: must have exactly 4 choices`);
    else if (new Set(q.choices.map((c) => String(c).trim().toLowerCase())).size !== 4) fail(`${loc}: duplicate choices`);
    if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 3) fail(`${loc}: invalid answerIndex`);
    if (!["easy", "medium", "spicy"].includes(q.difficulty)) fail(`${loc}: invalid difficulty ${q.difficulty}`);
    if (!/^2026-(0[1-9]|1[0-2]|Q[1-4]|ALL)$/.test(String(q.month2026 || ""))) fail(`${loc}: invalid month2026 ${q.month2026}`);
    const normPrompt = String(q.prompt || "").trim().toLowerCase();
    if (normPrompt.length < 12) fail(`${loc}: prompt too short`);
    else if (seenPrompts.has(normPrompt)) fail(`${loc}: duplicate prompt`);
    else seenPrompts.add(normPrompt);
    if (!q.revealBlurb || String(q.revealBlurb).trim().length < 12) fail(`${loc}: missing revealBlurb`);
    if (!q.sourceNote || String(q.sourceNote).trim().length < 4) fail(`${loc}: missing sourceNote`);
    total++;
  }
  console.log(`OK ${file}: ${pack.questions.length} questions (${pack.categoryName})`);
}

if (errors > 0) {
  console.error(`FAILED with ${errors} error(s) across ${total} questions.`);
  process.exit(1);
}
console.log(`PASS: ${total} verified 2026 questions across ${files.length} packs.`);
