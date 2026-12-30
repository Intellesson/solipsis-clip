// Pause Processes, at the end of the menu line (electron/menu-corner.js). Paused, nothing
// an agent does goes on by itself: its calls wait, in the main process too, so they outlive
// a reload, and prompts wait. What can't stop halfway finishes first (Pausing…). The
// rest of the app is free meanwhile.

import { setPaused, paused, onPause, stuck, atWork, onWork, setBusy, stopSteps } from './halt.js';
import * as loading from './loading.js';
import { flash } from './app.js';
import { keep } from './reload.js';

setBusy(loading.busy);

let still = false, timer = 0;
const others = new Set();   // () => whether something else is still going
export const alsoGoing = (fn) => others.add(fn);
const going = () => loading.busy() || (atWork() && !stuck()) || [...others].some((fn) => fn());

function draw() {
  clearInterval(timer);
  if (paused() && !still) {
    still = !going();
    if (!still) timer = setInterval(() => { if (!going()) draw(); }, 150);
  }
  window.bridge?.backdoor?.pause?.(paused(), still, false);
}
function set(on) { still = false; setPaused(on); }
onPause(draw);
onWork(() => { if (paused()) draw(); });
export const togglePause = () => set(!paused());

// Stop All Processes, beside it when pausing hasn't helped: agents, scripts and what is
// loading end for good, and the pause with them.
const enders = new Set();
export const onStopAll = (fn) => enders.add(fn);
export function stopEverything() {
  stopSteps();
  loading.cancel();
  for (const fn of enders) { try { fn(); } catch (err) { console.error(err); } }
  set(false);
  flash('Everything is stopped.');
}
// The two items of the main process's. Not commands: an agent that paused the app could never go on.
export function pausePressed(id) {
  if (id === 'pause-processes') togglePause(); else if (id === 'stop-all-processes') stopEverything(); else return false;
  return true;
}
keep('pause', { save: () => (paused() ? { on: true } : null), restore: (s) => { if (s) set(true); } });
// Once the page has started: the main process may still be holding calls for the page before.
export const pauseReady = draw;
