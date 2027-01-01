import { createPalette, paletteCSS } from "@misty-step/manaburn/palette.mjs";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { SEEDS } from "./src/theme.ts";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** Manaburn mixes the full palette at build time. */
function corkerPalette(): Plugin {
  const id = "virtual:corker-palette.css", resolved = "\0" + id;
  return {
    name: "corker-palette",
    resolveId: (source) => (source === id ? resolved : undefined),
    load(source) {
      if (source !== resolved) return;
      const palette = createPalette(SEEDS);
      // Keep solved role values in sRGB, without reintroducing literal hex colors in app CSS.
      for (const roles of [palette.light, palette.dark]) {
        for (const [name, value] of Object.entries(roles)) {
          if (/^#[0-9a-f]{6}$/i.test(value)) roles[name] = `rgb(${value.slice(1).match(/../g)!.map(pair => parseInt(pair, 16)).join(" ")})`;
        }
      }
      const plain = (set: Record<string, string>) =>
        Object.entries(set).filter(([name]) => !name.startsWith("shadow")).map(([name, value]) => `--mb-${name}:${value};`).join("");
      // Phones older than iOS 17.5 can't read light-dark(). Give them the same colors the long way.
      return `${paletteCSS(palette, ":root:root")}
@supports not (color: light-dark(#000, #fff)) {
  :root:root { ${plain(palette.light)} }
  @media (prefers-color-scheme: dark) { :root:root:not([data-mb-theme="light"]) { ${plain(palette.dark)} } }
  :root:root[data-mb-theme="dark"] { ${plain(palette.dark)} }
}`;
    },
  };
}

/** The kit's head script has to run before the first paint, so it goes inline. */
function kitInit(): Plugin {
  return {
    name: "manaburn-kit-init",
    transformIndexHtml: () => [{
      tag: "script",
      children: readFileSync(path("./node_modules/@misty-step/manaburn/src/kit-init.js"), "utf8"),
      injectTo: "head-prepend",
    }],
  };
}

const parlor = (file: string) => path(`./node_modules/parlor/packages/${file}`);

export default defineConfig({
  plugins: [react(), corkerPalette(), kitInit()],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@parlor/react": parlor("react/src/index.ts"),
      "@parlor/web": parlor("web/src/index.ts"),
      "@parlor/core": parlor("core/src/index.ts"),
    },
  },
  build: { cssMinify: false, target: "es2022", assetsInlineLimit: 0 },
  server: { proxy: { "/api": { target: "http://127.0.0.1:8787", ws: true } } },
});
