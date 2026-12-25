// Entry point for the page's bundled code. Svelte components are mounted
// here as each section moves over from the plain scripts in public/.
import "./style.css";
import { mount } from "svelte";
import SportsDialog from "./view/SportsDialog.svelte";
import { loadConfig } from "./lib/config.svelte.js";
import { startSports } from "./lib/sports.svelte.js";
import { keepUpToDate } from "./lib/update.js";
import Sports from "./sports/Sports.svelte";

// The sports sections go just before the watchlist; the game view after the
// item view, before the plain scripts.
const main = document.querySelector("main");
mount(Sports, { target: main, anchor: main.querySelector("section.watchlist") });
mount(SportsDialog, { target: document.body, anchor: document.querySelector("body > script") });

loadConfig();
startSports();
if (import.meta.env.PROD) {
  keepUpToDate(); // `npm run dev` reloads by itself
}
