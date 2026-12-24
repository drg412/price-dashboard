// Shared animation settings. A game moving between the lists and the cards
// uses one crossfade pair, so Svelte can fly it from where it was to where it
// goes. Everything turns instant for anyone whose device asks for reduced
// motion.

import { cubicOut } from "svelte/easing";
import { crossfade } from "svelte/transition";

export const reducedMotion =
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const speed = (ms) => (reducedMotion ? 0 : ms);

// A game with no counterpart to fly to (new, or gone) fades and settles.
function settle(node) {
  const opacity = Number(getComputedStyle(node).opacity);
  return {
    duration: speed(260),
    easing: cubicOut,
    css: (t) => `opacity: ${t * opacity}; transform: scale(${0.96 + 0.04 * t})`,
  };
}

export const [send, receive] = crossfade({
  duration: (distance) => speed(Math.min(700, 280 + Math.sqrt(distance) * 12)),
  easing: cubicOut,
  fallback: settle,
});

export const flipTiming = { duration: () => speed(400), easing: cubicOut };

// A score that just changed pops in.
export function pop(node) {
  return {
    duration: speed(500),
    easing: cubicOut,
    css: (t, u) => `display: inline-block; transform: scale(${1 + 0.45 * u}); color: var(--accent)`,
  };
}
