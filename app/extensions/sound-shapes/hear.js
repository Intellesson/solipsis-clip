// The sound cut into bands, 60 times a second. Pure.
export const RATE = 16000, FPS = 60, BANDS = 64;
const N = 1024, cos = Float32Array.from({ length: N }, (_v, i) => Math.cos((2 * Math.PI * i) / N)), sin = Float32Array.from({ length: N }, (_v, i) => Math.sin((2 * Math.PI * i) / N)), win = Float32Array.from({ length: N }, (_v, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const flip = Uint16Array.from({ length: N }, (_v, i) => { let r = 0; for (let b = 0; b < 10; b++) if (i & (1 << b)) r |= 1 << (9 - b); return r; });
function power(x, at, re, im) {
  for (let i = 0; i < N; i++) { re[flip[i]] = (x[at + i] || 0) * win[i]; im[flip[i]] = 0; }
  for (let s = 2; s <= N; s *= 2) { const h = s / 2, k = N / s; for (let a = 0; a < N; a += s) for (let j = 0; j < h; j++) { const p = a + j, q = p + h, c = cos[j * k], d = -sin[j * k], r = re[q] * c - im[q] * d, i = re[q] * d + im[q] * c; re[q] = re[p] - r; im[q] = im[p] - i; re[p] += r; im[p] += i; } }
}
// -> Float32Array of frames x BANDS, 0 to 1, low notes first.
export async function bands(x, pause = null) {
  const n = Math.ceil((x.length / RATE) * FPS), out = new Float32Array(n * BANDS), re = new Float32Array(N), im = new Float32Array(N), edge = Array.from({ length: BANDS + 1 }, (_v, i) => 50 * (7600 / 50) ** (i / BANDS) * (N / RATE));
  for (let f = 0; f < n; f++) {
    power(x, Math.round((f / FPS) * RATE) - N / 2, re, im);
    for (let b = 0; b < BANDS; b++) { const lo = edge[b], hi = Math.max(edge[b + 1], lo + 1); let top = 0; for (let i = Math.floor(lo); i < hi; i++) top = Math.max(top, Math.hypot(re[i], im[i])); out[f * BANDS + b] = Math.max(0, (20 * Math.log10(top / 256 + 1e-6) + 62 + b * 0.28) / 62); }
    if (pause && f % 600 === 599) await pause();
  }
  // As high as it goes is the top, so a loud voice isn't a block and a quiet one still shows; and the
  // quieter bands well below, or everything is much the same height.
  const tops = new Float32Array(n); for (let f = 0; f < n; f++) for (let b = 0; b < BANDS; b++) tops[f] = Math.max(tops[f], out[f * BANDS + b]);
  const top = Math.max(0.45, tops.slice().sort()[Math.floor((n - 1) * 0.985)] || 0); for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] / top) ** 2.2;
  // Up at once, down gently, as a meter does; worked out forwards, so any frame is the same however it is come to.
  for (let f = 1; f < n; f++) for (let b = 0; b < BANDS; b++) out[f * BANDS + b] = Math.max(out[f * BANDS + b], out[(f - 1) * BANDS + b] - 0.045);
  return out;
}
