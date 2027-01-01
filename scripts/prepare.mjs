// Parlor ships as a source workspace. Compile just the packages we use outside pnpm's store.
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const projects = [
  "packages/core",
  "packages/auth",
  "packages/web",
  "packages/react",
  "integrations/cloudflare",
];
mkdirSync(".parlor", { recursive: true });
cpSync("node_modules/parlor/tsconfig.base.json", ".parlor/tsconfig.base.json");
for (const dir of projects) {
  const out = ".parlor/" + dir;
  rmSync(out, { force: true, recursive: true });
  cpSync("node_modules/parlor/" + dir, out, { recursive: true });
  const config = out + "/tsconfig.json";
  writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config)), include: ["src/**/*"] }));
}
execFileSync("tsc", ["-b", ...projects.map((d) => ".parlor/" + d)], { stdio: "inherit" });
cpSync("node_modules/@misty-step/manaburn/src/kit-init.js", "public/kit-init.js");
