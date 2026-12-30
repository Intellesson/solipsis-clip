// Time is whole ticks, never seconds: 705,600,000 to the second divides evenly
// by the common frame and sound rates (23.976 and 29.97 included), so nothing
// drifts over an hour. No DOM.

export const TICKS = 705600000;
export const secs = (ticks) => ticks / TICKS;
export const ticks = (seconds) => Math.round(seconds * TICKS);
// rate: [frames, seconds], as [30000, 1001].
export const frameTicks = (rate) => (TICKS * rate[1]) / rate[0];
export const frameOf = (t, rate) => Math.floor(t / frameTicks(rate) + 1e-6);
export const atFrame = (n, rate) => Math.round(n * frameTicks(rate));
export const snapFrame = (t, rate) => atFrame(Math.round(t / frameTicks(rate)), rate);
export const fpsOf = (rate) => rate[0] / rate[1];

const two = (n) => String(n).padStart(2, '0');
// H:MM:SS:FF, counted at the whole rate (29.97 counts 30 to the second).
export function timecode(t, rate) {
  const whole = Math.round(fpsOf(rate)), neg = t < 0, n = Math.abs(frameOf(Math.abs(t), rate));
  const s = Math.floor(n / whole);
  return `${neg ? '-' : ''}${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}:${two(n % whole)}`;
}
// Reads 1:02:03:04, 03:04 (seconds, frames), 90f, or 4.5s; NaN if it is none.
export function readTime(text, rate) {
  const s = String(text).trim(), whole = Math.round(fpsOf(rate));
  let m = /^(-?\d+(?:\.\d+)?)\s*s$/i.exec(s);
  if (m) return ticks(Number(m[1]));
  m = /^(-?\d+)\s*f$/i.exec(s);
  if (m) return atFrame(Number(m[1]), rate);
  if (!/^-?\d+([:;.]\d+){0,3}$/.test(s)) return NaN;
  const neg = s.startsWith('-'), p = s.replace('-', '').split(/[:;.]/).map(Number);
  while (p.length < 4) p.unshift(0);
  const n = ((p[0] * 60 + p[1]) * 60 + p[2]) * whole + p[3];
  return atFrame(neg ? -n : n, rate);
}
// The nearest common rate as a fraction, from a measured one.
export function nameRate(fps) {
  const common = [[24000, 1001], [24, 1], [25, 1], [30000, 1001], [30, 1], [48, 1], [50, 1], [60000, 1001], [60, 1]];
  const best = common.reduce((a, b) => (Math.abs(fpsOf(b) - fps) < Math.abs(fpsOf(a) - fps) ? b : a));
  return Math.abs(fpsOf(best) - fps) < 0.02 * fps ? best : [30, 1];
}
