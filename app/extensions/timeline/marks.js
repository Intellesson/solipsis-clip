// The marks along the timeline's ruler for a zoom, in frames, so they fall where
// the frames do at 29.97 too. Pure.
//
// major: a whole time is written there; sub: written underneath, short (15f, 2.5s);
// tick: a small line; half: every half second, a taller one. 0 for none.

const LONG = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const goes = (a, b) => Math.abs(b / a - Math.round(b / a)) < 1e-9;

// scale: pixels to the second; fps the real rate, 29.97 say.
export function marksFor(scale, fps) {
  const n = Math.round(fps), px = scale / fps, even = n % 2 === 0, long = LONG.filter((x) => even || x >= 1).map((x) => x * n);
  const frames = Array.from({ length: n - 1 }, (_, i) => i + 1).filter((x) => n % x === 0);
  // Under a second, steps that fall on its half, where it has one.
  const subOf = (major) => (major === n ? frames.filter((x) => !even || goes(x, n / 2)) : long.filter((x) => x < major && goes(x, major))).find((x) => x * px >= 26) || 0;
  const wide = long.filter((x) => x >= n && x * px >= 86), major = wide.find(subOf) || wide[0] || 3600 * n;
  const sub = subOf(major), whole = sub || major;
  const tick = [...frames, ...long].sort((a, b) => a - b).find((x) => x < whole && goes(x, whole) && x * px >= 5) || 0;
  return { major, sub, tick, half: (n / 2) * px >= 12 ? n / 2 : 0, n };
}
export function shortTime(frame, { major, n }) {
  if (major === n) return `${frame % n}f`;
  const s = frame / n;
  return s % 60 === 0 && s ? `${Math.floor(s / 60) % 60}m` : `${s % 60}s`;
}
