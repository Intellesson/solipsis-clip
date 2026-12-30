// How letters come on (and go off, the same backwards) and how they keep
// moving. Pure: u is how far on one is, 0 to 1; size the text's own.

const out3 = (u) => 1 - (1 - u) ** 3, out5 = (u) => 1 - (1 - u) ** 5;
const back = (u, s = 1.9) => 1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2;
const bounce = (u) => { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75; if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375; return n * (u -= 2.625 / d) * u + 0.984375; };
export const noise = (i, n = 0) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
// Smooth, between -1 and 1.
const drift = (i, t) => { const a = Math.floor(t), f = t - a, s = f * f * (3 - 2 * f); return (noise(i, a) + (noise(i, a + 1) - noise(i, a)) * s) * 2 - 1; };
const SIGNS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&*+=?';

export const COME = {
  fade: ['Fade', (u) => ({ alpha: u })],
  rise: ['Rise', (u, z) => ({ alpha: Math.min(1, u * 2), y: (1 - out3(u)) * z * 0.7 })],
  drop: ['Drop', (u, z) => ({ alpha: Math.min(1, u * 5), y: (bounce(u) - 1) * z * 1.1 })],
  pop: ['Pop', (u) => ({ alpha: Math.min(1, u * 4), scale: Math.max(0, back(u)) })],
  zoom: ['Zoom', (u) => ({ alpha: Math.min(1, u * 1.6), scale: 1 + (1 - out5(u)) * 2.2 })],
  left: ['From the Left', (u, z) => ({ alpha: Math.min(1, u * 2), x: (out5(u) - 1) * z * 1.2 })],
  right: ['From the Right', (u, z) => ({ alpha: Math.min(1, u * 2), x: (1 - out5(u)) * z * 1.2 })],
  spin: ['Spin', (u) => ({ alpha: Math.min(1, u * 2), rot: (1 - out3(u)) * -180, scale: out3(u) })],
  swing: ['Swing', (u) => ({ alpha: Math.min(1, u * 3), rot: Math.cos(u * 11) * 50 * (1 - u) ** 1.5 })],
  flip: ['Flip', (u) => ({ alpha: u > 0 ? 1 : 0, sy: Math.max(0.001, back(u, 1.2)) })],
  blur: ['Blur', (u, z) => ({ alpha: u, blur: (1 - out3(u)) * z * 0.25, scale: 1 + (1 - out3(u)) * 0.25 })],
  type: ['Typewriter', (u) => ({ alpha: u > 0 ? 1 : 0 })],
  scramble: ['Scramble', (u, _z, i) => ({ alpha: u > 0 ? 1 : 0, char: u < 1 && u > 0 ? SIGNS[Math.floor(noise(i, Math.floor(u * 9)) * SIGNS.length)] : null })],
  scatter: ['Scatter', (u, z, i) => ({ alpha: Math.min(1, u * 1.5), x: (1 - out3(u)) * (noise(i, 1) - 0.5) * z * 3, y: (1 - out3(u)) * (noise(i, 2) - 0.5) * z * 3, rot: (1 - out3(u)) * (noise(i, 3) - 0.5) * 240 })],
};
export const STAY = {
  wave: ['Wave', (t, z, i, k) => ({ y: Math.sin(t * 4 - i * 0.55) * z * 0.12 * k })],
  wiggle: ['Wiggle', (t, z, i, k) => ({ x: drift(i, t * 5) * z * 0.04 * k, y: drift(i + 50, t * 5) * z * 0.05 * k, rot: drift(i + 99, t * 5) * 7 * k })],
  pulse: ['Pulse', (t, _z, i, k) => ({ scale: 1 + Math.max(0, Math.sin(t * 5 - i * 0.4)) * 0.16 * k })],
  swing: ['Swing', (t, _z, i, k) => ({ rot: Math.sin(t * 3 - i * 0.35) * 10 * k })],
  flicker: ['Flicker', (t, _z, i, k) => ({ alpha: 1 - Math.min(1, k) * 0.85 * (noise(i, Math.floor(t * 14)) > 0.82 ? 1 : 0) })],
  rainbow: ['Rainbow', (t, _z, i, k) => ({ color: `hsl(${(((i * 24 - t * 140) % 360) + 360) % 360} ${Math.min(100, 85 * k)}% 62%)` })],
  shake: ['Shake', (t, z, i, k) => ({ x: (noise(i, Math.floor(t * 24)) - 0.5) * z * 0.09 * k, y: (noise(i + 9, Math.floor(t * 24)) - 0.5) * z * 0.09 * k })],
};
// The place of each of n in the order they start.
export function turns(n, order) {
  const l = Array.from({ length: n }, (_v, i) => i);
  if (order === 'back') return l.map((i) => n - 1 - i);
  if (order === 'middle') return l.map((i) => Math.abs(i - (n - 1) / 2));
  if (order === 'edges') return l.map((i) => (n - 1) / 2 - Math.abs(i - (n - 1) / 2));
  if (order === 'random') { const s = l.toSorted((a, b) => noise(a, 7) - noise(b, 7)), o = []; s.forEach((v, i) => { o[v] = i; }); return o; }
  return l;
}
// How long the whole of it takes: n of them, each taking `each`, starting `gap` apart.
export const takes = (n, each, gap, order) => each + gap * Math.max(0, ...turns(n, order));
