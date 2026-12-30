// The looks, worked out as LUTs, and .cube files read. Pure.
const mix = (a, b, k) => a + (b - a) * k, lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b, S = (x, k) => { const u = Math.max(0, Math.min(1, x)); return mix(u, u * u * (3 - 2 * u), k); };
// d: contrast, sat, lift [rgb added to the darks], gain [rgb over the lights], fade, tone [dark colour, light colour, how much], cross
const make = (d) => (r, g, b) => {
  let c = [r, g, b].map((v) => S(v, d.contrast ?? 0)); let y = lum(...c); c = c.map((v) => mix(y, v, d.sat ?? 1));
  const dark = (1 - y) ** 2, light = y * y;
  c = c.map((v, i) => v + (d.lift?.[i] || 0) * dark + (d.gain?.[i] || 0) * light);
  if (d.tone) { const [a, z, k] = d.tone; y = lum(...c); c = c.map((v, i) => mix(v, mix(a[i], z[i], y), k)); }
  if (d.cross) c = [S(c[0], d.cross), S(c[1], d.cross * 0.7), mix(0.06, 0.94, c[2])];
  if (d.fade) c = c.map((v) => d.fade + v * (1 - d.fade * 1.6));
  return c.map((v) => Math.max(0, Math.min(1, v)));
};
export const LOOKS = {
  'teal-orange': ['Teal & Orange', make({ contrast: 0.35, sat: 1.1, lift: [-0.06, 0.03, 0.09], gain: [0.1, 0.02, -0.12] })], blockbuster: ['Blockbuster', make({ contrast: 0.6, sat: 0.95, lift: [-0.05, 0.02, 0.06], gain: [0.07, 0.03, -0.08] })],
  film: ['Film', make({ contrast: 0.4, sat: 0.92, lift: [0.02, 0.02, 0.05], gain: [0.05, 0.03, -0.05], fade: 0.03 })], faded: ['Faded', make({ contrast: 0.1, sat: 0.75, lift: [0.03, 0.03, 0.06], fade: 0.1 })],
  golden: ['Golden Hour', make({ contrast: 0.2, sat: 1.12, lift: [0.05, 0.01, -0.03], gain: [0.12, 0.05, -0.14] })], winter: ['Winter', make({ contrast: 0.25, sat: 0.7, lift: [-0.02, 0.01, 0.07], gain: [-0.05, 0, 0.07] })],
  moon: ['Day for Night', (r, g, b) => make({ contrast: 0.3, sat: 0.35, tone: [[0, 0.015, 0.06], [0.36, 0.5, 0.72], 0.75] })(r * 0.8, g * 0.8, b * 0.85)], bleach: ['Bleached', make({ contrast: 0.8, sat: 0.45 })],
  noir: ['Noir', make({ contrast: 0.85, sat: 0 })], silver: ['Silver', make({ contrast: 0.3, sat: 0, lift: [0.01, 0.02, 0.05], gain: [0.02, 0.02, 0.03] })], sepia: ['Sepia', make({ contrast: 0.15, sat: 0.2, tone: [[0.09, 0.05, 0.02], [1, 0.9, 0.72], 0.8] })],
  cross: ['Cross Processed', make({ cross: 0.9, sat: 1.15, contrast: 0.1 })], neon: ['Neon Night', make({ contrast: 0.35, sat: 1.35, lift: [0.06, -0.03, 0.12], gain: [0.05, -0.02, 0.08] })], matrix: ['Green Code', make({ contrast: 0.45, sat: 0.6, lift: [-0.03, 0.05, -0.02], gain: [-0.06, 0.05, -0.06] })],
  candy: ['Candy', make({ sat: 1.25, lift: [0.08, 0.03, 0.09], gain: [0.03, 0, 0.03], fade: 0.03 })], rust: ['Desert', make({ contrast: 0.4, sat: 0.85, lift: [0.05, 0.01, -0.02], gain: [0.09, 0.04, -0.1], tone: [[0.05, 0.03, 0.03], [1, 0.93, 0.8], 0.25] })],
};
// A cube of n a side as one picture, its slices of blue side by side: RGBA floats.
export function strip(n, at) {
  const out = new Float32Array(n * n * n * 4), k = n - 1;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { const [x, y, z] = at(r, g, b, k), i = (g * n * n + b * n + r) * 4; out[i] = x; out[i + 1] = y; out[i + 2] = z; out[i + 3] = 1; }
  return { n, w: n * n, h: n, data: out };
}
export const lookStrip = (fn) => strip(33, (r, g, b, k) => fn(r / k, g / k, b / k));
// The text of a .cube -> { n, values: Uint8Array } (16-bit numbers), 3D or 1D; throws in plain words.
export function readCube(text) {
  let n = 0, one = 0, lo = [0, 0, 0], hi = [1, 1, 1]; const v = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.replace(/#.*/, '').trim(); if (!l) continue; const [w, ...rest] = l.split(/\s+/);
    if (w === 'LUT_3D_SIZE') n = Number(rest[0]); else if (w === 'LUT_1D_SIZE') one = Number(rest[0]); else if (w === 'DOMAIN_MIN') lo = rest.map(Number); else if (w === 'DOMAIN_MAX') hi = rest.map(Number); else if (/^[-+.\d]/.test(w)) { const q = [w, ...rest].map(Number); if (q.length !== 3 || !q.every(Number.isFinite)) throw new Error('That LUT is damaged.'); v.push(...q); }
  }
  if (lo.some((x) => x !== 0) || hi.some((x) => x !== 1)) throw new Error('That LUT is for another range of colours than 0 to 1.');
  let out = v;
  if (one >= 2 && one <= 65536 && !n) { if (v.length !== one * 3) throw new Error('That LUT is damaged.'); n = 33; out = []; const at = (x, c) => { const p = x * (one - 1), i = Math.floor(p), j = Math.min(one - 1, i + 1); return mix(v[i * 3 + c], v[j * 3 + c], p - i); }; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) out.push(at(r / 32, 0), at(g / 32, 1), at(b / 32, 2)); }
  if (!(n >= 2 && n <= 65) || out.length !== n ** 3 * 3) throw new Error('That is not a LUT this can read.');
  return { n, values: new Uint8Array(Uint16Array.from(out, (x) => Math.round(Math.max(0, Math.min(1, x)) * 65535)).buffer) };
}
export const cubeStrip = ({ n, values }) => { const v = new Uint16Array(values.buffer, values.byteOffset, values.byteLength >> 1); return strip(n, (r, g, b) => { const i = (b * n * n + g * n + r) * 3; return [v[i] / 65535, v[i + 1] / 65535, v[i + 2] / 65535]; }); };
