// Handing the design to the project, and saving it.

import { tidyDesign } from '../../chapter.js';
import { host } from '../../host.js';
import { hist, pushHistory } from './history.js';
import { state } from './state.js';

// The words on screen as a rectangle, laid out by the painter's layoutCard.
// Memoised per edit epoch, since it runs on every mousemove.
export let tbEpoch = 0;
let timer = 0, taking = false;

// While fn runs, nothing goes back to the project (it came from there).
export function quietly(fn) { taking = true; try { fn(); } finally { taking = false; } }

export function markDirty() {
  if (!hist.restoring) pushHistory();
  tbEpoch += 1;                   // any edit can move the words
  if (taking) return;
  clearTimeout(timer);
  timer = setTimeout(give, 250);
}
export function give() {
  if (!timer) return;
  clearTimeout(timer);
  timer = 0;
  host.change(tidyDesign(state.flow, state.totalSec));
}
export async function save() { give(); await host.save(); }
