import "./validate-questions.mjs";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
// Never send the answer key (or future prompts) in the Vite bundle.
const packs = readdirSync("data/questions")
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync("data/questions/" + f)));
writeFileSync("worker/bank.json", JSON.stringify(packs));
