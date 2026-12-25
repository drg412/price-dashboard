// Builds the page in site/ into dist/, which Cloudflare serves (wrangler.jsonc).
//
//   site/index.html   the page; Vite links in the built script and styles
//   site/src/         Svelte components and styles, bundled by Vite
//   site/public/      copied unchanged: _headers, the older plain scripts,
//                     and the generated config.json and data.json
//
// It also writes dist/version.json, which open tabs compare with their own
// version to update themselves (site/src/lib/update.js).
//
// `npm run dev` serves the page with live reload and forwards /api to a
// `npx wrangler dev` running alongside it (port 8787).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// A fingerprint of the page's code: the same code always gives the same
// version. The generated files are left out, because the site is rebuilt for
// new prices every few hours and that is no reason to reload anyone's tab.
const GENERATED = new Set(["site/public/config.json", "site/public/data.json"]);

export function pageVersion(root) {
  const files = readdirSync(join(root, "site"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => !GENERATED.has(file));
  const hash = createHash("sha256");
  for (const file of [...files, "package-lock.json", "vite.config.js"].sort()) {
    hash.update(`${file}\0`).update(readFileSync(join(root, file))).update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

const version = pageVersion(import.meta.dirname);

const versionFile = {
  name: "version-file",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "version.json",
      source: `${JSON.stringify({ version })}\n`,
    });
  },
};

export default defineConfig({
  root: "site",
  define: { __PAGE_VERSION__: JSON.stringify(version) },
  // Default Svelte settings; no svelte.config.js needed.
  plugins: [svelte({ configFile: false }), versionFile],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
  server: {
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
});
