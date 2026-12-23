// Builds the page in site/ into dist/, which Cloudflare serves (wrangler.jsonc).
//
//   site/index.html   the page; Vite links in the built script and styles
//   site/src/         Svelte components and styles, bundled by Vite
//   site/public/      copied unchanged: _headers, the older plain scripts,
//                     and the generated config.json and data.json
//
// `npm run dev` serves the page with live reload and forwards /api to a
// `npx wrangler dev` running alongside it (port 8787).
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

export default defineConfig({
  root: "site",
  // Default Svelte settings; no svelte.config.js needed.
  plugins: [svelte({ configFile: false })],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
  server: {
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
});
