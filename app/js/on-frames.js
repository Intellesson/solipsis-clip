// Keyframes belong on frames: the playhead only stops there, so one between two
// can't be reached or changed. No DOM (test/on-frames.mjs).

import { everyClip, eachValue, isAnimated, valueAt } from './model.js';
import { snapFrame } from './time.js';

const FAR = 1e13;   // hours away: not a moment, but the two ends of a clock (narrative-flow)
const nameOf = (c, t) => `${c.id} ${t}`;
// Every keyframe between frames in the whole project p, as names.
export function strays(p) {
  const out = new Set();
  for (const c of everyClip(p)) eachValue(c, (o, n) => { if (isAnimated(o[n])) for (const [t] of o[n].k) if (Math.abs(t) < FAR && snapFrame(c.at + t, p.rate) !== c.at + t) out.add(nameOf(c, t)); });
  return out;
}
// Puts them on the nearest frame, but for those in but. Two on one frame: one already
// there stays, else the nearer; of two that hold, the later. A speed
// ramp's (time) take the value the curve has there, or its speed would jump. Says how many were moved.
export function putOnFrames(p, but = new Set()) {
  let moved = 0;
  for (const c of everyClip(p)) eachValue(c, (o, n) => {
    if (!isAnimated(o[n])) return;
    const by = new Map(); let any = false;
    for (const e of o[n].k) {
      const to = Math.abs(e[0]) >= FAR || but.has(nameOf(c, e[0])) ? e[0] : snapFrame(c.at + e[0], p.rate) - c.at, far = Math.abs(to - e[0]), was = by.get(to);
      if (far) { any = true; moved++; }
      if (!was || (e[2] === 'hold' ? e[0] >= was.t : far < was.far)) by.set(to, { far, t: e[0], e: [to, far && o === c && n === 'time' ? valueAt(o[n], to) : e[1], e[2]] });
    }
    if (any) o[n] = { k: [...by.values()].map((x) => x.e).sort((a, b) => a[0] - b[0]) };
  });
  return moved;
}
