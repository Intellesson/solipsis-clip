// A clip's time as keyframes, worked out: from a curve of speeds, backwards,
// and as it plays now. Pure. Times and places in the media are in ticks.

import { valueAt, isAnimated } from '/js/model.js';
import { cleanCurve, curveAt } from '/js/ramps.js';

// The curve's height is the speed: 10% at the bottom, as recorded in the middle, 1000% at the top.
export const speedOf = (y) => 10 ** ((y - 0.5) * 2);
export const heightOf = (speed) => 0.5 + Math.log10(Math.max(0.1, Math.min(10, speed))) / 2;
export const RAMPS = [
  ['bullet', 'Bullet Time', [[0, 0.65], [0.38, 0.65], [0.48, 0.12], [0.62, 0.12], [0.72, 0.65], [1, 0.65]]],
  ['slow-middle', 'Slow Middle', [[0, 0.5], [0.3, 0.5], [0.45, 0.25], [0.6, 0.25], [0.75, 0.5], [1, 0.5]]],
  ['fast-middle', 'Fast Middle', [[0, 0.5], [0.2, 0.5], [0.4, 0.85], [0.65, 0.85], [0.82, 0.5], [1, 0.5]]],
  ['speed-up', 'Speed Up', [[0, 0.35], [0.3, 0.4], [1, 0.85]]], ['slow-down', 'Slow Down', [[0, 0.85], [0.65, 0.4], [1, 0.3]]],
  ['pulse', 'Pulse', [[0, 0.75], [0.2, 0.25], [0.35, 0.75], [0.5, 0.25], [0.65, 0.75], [0.8, 0.25], [1, 0.75]]],
];
// The way the clip plays now, as keyframes: { k } over its length.
export const plain = (clip) => (clip.time !== undefined ? structuredClone(isAnimated(clip.time) ? clip.time : { k: [[0, clip.time, 'linear'], [clip.length, clip.time, 'linear']] }) : { k: [[0, clip.in, 'linear'], [clip.length, Math.round(clip.in + clip.length * clip.speed), 'linear']] });
// Backwards over a length; frame keeps the last picture inside.
export function backwards(time, length, frame = 0) {
  const flip = (e) => (Array.isArray(e) ? [1 - e[2], 1 - e[3], 1 - e[0], 1 - e[1]] : e === 'in' ? 'out' : e === 'out' ? 'in' : e), k = time.k;
  return { k: k.map(([t, v], i) => [length - t, Math.max(0, v - frame), i ? flip(k[i - 1][2]) : 'linear']).reverse() };
}
// From one place in the media to another at the curve's speeds: { time, length }.
// The curve runs along the media, so changing a speed never changes what is shown.
export function rampTime(curve, from, to, steps = 32) {
  const c = cleanCurve(curve), span = Math.abs(to - from), way = Math.sign(to - from) || 1, fine = 16, spots = [0];
  let t = 0;
  // Time spent on each piece: its length over its speed, added up finely.
  for (let i = 0; i < steps * fine; i++) { t += span / (steps * fine) / speedOf(curveAt(c, (i + 0.5) / (steps * fine))); if ((i + 1) % fine === 0) spots.push(t); }
  const k = spots.map((at, i) => {
    const v = from + (way * span * i) / steps;
    if (i === steps) return [Math.round(at), Math.round(v), 'linear'];
    // Each piece leaves and arrives at the speeds there, so the speed has no steps.
    const dt = spots[i + 1] - at, dv = span / steps, a = speedOf(curveAt(c, i / steps)), b = speedOf(curveAt(c, (i + 1) / steps));
    return [Math.round(at), Math.round(v), [1 / 3, (a * dt) / 3 / dv, 2 / 3, 1 - (b * dt) / 3 / dv]];
  });
  return { time: { k }, length: Math.max(1, Math.round(t)) };
}
// The speed at a time, for drawing: 1 is as recorded, negative backwards.
export const rateAt = (time, t, d = 1e6) => (valueAt(time, t + d) - valueAt(time, t - d)) / (2 * d);
