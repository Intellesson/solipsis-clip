// Storyboard shots.

import { canvasDims } from '../canvassizes.js';
import { newElement, storyboardShots } from '../elements.js';
import { defaultTransition } from '../transitions.js';
import { setCardEnabled } from './card-panel.js';
import { cardByKey, peersOf, seqTotal } from './cards.js';
import { draw } from './drawing.js';
import { elementById } from './elements.js';
import { select } from './properties.js';
import { markDirty } from './saving.js';
import { state } from './state.js';

export function addStoryboardShot(scope = '') {
  const d = canvasDims(state.flow);
  const card = cardByKey(scope);
  if (card && !card.get().enabled) setCardEnabled(card, true);
  const probe = { scope };
  const shots = storyboardShots(peersOf(probe)).filter((s) => !s.separate);
  const last = shots[shots.length - 1];
  const total = seqTotal(probe);
  // A new shot lands after the last one, up to DEFAULT_SHOT long, when there is
  // at least MIN_GRAB of room; otherwise it takes the second half of the last
  // shot if that half is at least MIN_GRAB; otherwise the last `desired` seconds,
  // and the reflow makes earlier shots yield. Either way it is long enough to grab.
  const desired = Math.min(DEFAULT_SHOT, Math.max(MIN_SHOT, total / 2));
  const lastEnd = last ? Math.min(total, last.end == null ? total : last.end) : 0;
  const room = total - lastEnd;
  const half = last ? (lastEnd - (last.start || 0)) / 2 : 0;
  const start = room >= MIN_GRAB ? lastEnd
    : half >= MIN_GRAB ? lastEnd - half
      : Math.max(0, total - desired);
  const el = newElement('animation', {
    role: 'storyboard',
    ...(scope ? { scope } : {}),
    x: Math.round(d.w / 2), y: Math.round(d.h / 2), width: d.w, height: d.h,
    fit: 'cover',
    start: Math.round(start * 100) / 100,
    end: Math.round(Math.min(total, start + DEFAULT_SHOT) * 100) / 100,
    transition: defaultTransition('dissolve'),
  });
  state.flow.elements.push(el);
  // Settle it into the sequence in case the end was already occupied.
  reflowStoryboard(el.id);
  markDirty();
  if (card) card.show();
  select('element', el.id);
  draw(state.playT);
  return el;
}

export const MIN_SHOT = 0.2;      // a shot squeezed below this is not a shot
export const DEFAULT_SHOT = 3;    // what a new shot asks for, in seconds
export const MIN_GRAB = 1;        // the shortest a newly added shot may be, so it can be grabbed
// The thinnest a bar is drawn, so its grips fit under the pointer.
export const MIN_BAR_PX = 18;
export const SNAP_PX = 8;         // how near an edge has to be to click onto it

// Storyboard reflow: the moved shot keeps its bounds and the neighbours yield,
// outwards both ways. A shot squeezed to MIN_SHOT gives ground on its far edge
// instead, so nothing collapses to zero. `separate` shots are left out.
export function reflowStoryboard(movedId) {
  const moved = elementById(movedId);
  if (!moved) return;
  const total = seqTotal(moved);
  const endOf = (el) => (el.end == null ? total : el.end);
  const shots = storyboardShots(peersOf(moved)).filter((el) => !el.separate);
  const i = shots.findIndex((el) => el.id === movedId);
  if (i < 0) return;

  for (let k = i - 1; k >= 0; k -= 1) {
    const cur = shots[k];
    const limit = shots[k + 1].start || 0;
    if (endOf(cur) <= limit + 1e-9) break;
    cur.end = Math.max(MIN_SHOT, limit);
    if (cur.end - (cur.start || 0) < MIN_SHOT) cur.start = Math.max(0, cur.end - MIN_SHOT);
  }
  for (let k = i + 1; k < shots.length; k += 1) {
    const cur = shots[k];
    const limit = endOf(shots[k - 1]);
    if ((cur.start || 0) >= limit - 1e-9) break;
    cur.start = Math.min(limit, Math.max(0, total - MIN_SHOT));
    if (endOf(cur) - cur.start < MIN_SHOT) cur.end = Math.min(total, cur.start + MIN_SHOT);
  }
}

// Edges to snap to: the other shots' ends and the sequence's ends.
export function snapShotTime(el, t) {
  const total = seqTotal(el);
  const tol = SNAP_PX / Math.max(1, state.pxPerSec);
  const marks = [0, total];
  for (const o of storyboardShots(peersOf(el))) {
    if (o.id === el.id) continue;
    marks.push(o.start || 0, o.end == null ? total : o.end);
  }
  let best = t;
  let bestD = tol;
  for (const m of marks) {
    const d = Math.abs(m - t);
    if (d < bestD) { bestD = d; best = m; }
  }
  return best;
}
