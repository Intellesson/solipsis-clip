// How loud a sound is, as few keyframes as say it. Pure.

// The part of a sound of `rate` samples a second that is asked for.
export function band(x, rate, which) {
  if (which === 'all') return x;
  const low = (s, hz) => { const o = new Float32Array(s.length), k = 1 - Math.exp((-2 * Math.PI * hz) / rate); let a = 0, b = 0; for (let i = 0; i < s.length; i++) { a += k * (s[i] - a); b += k * (a - b); o[i] = b; } return o; };
  if (which === 'bass') return low(x, 150);
  if (which === 'treble') { const l = low(x, 2500); return x.map((v, i) => v - l[i]); }
  const l = low(x, 250), h = low(x, 3000); return h.map((v, i) => v - l[i]);   // the voice
}
// level: every 10 ms. -> 0 (as quiet as it gets) to 1 (as loud), rising at once and falling over `fall` seconds.
export function follow(level, { fall = 0.12, gate = 10 } = {}) {
  const sorted = Float32Array.from(level).sort(), at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] || 0, floor = at(0.05), top = Math.max(at(0.97), floor + 1e-4), out = new Float32Array(level.length), k = Math.exp(-0.01 / Math.max(0.01, fall)), up = Math.exp(-0.01 / 0.015), cut = gate / 100;
  if (top < 0.002) return out;
  let v = 0; for (let i = 0; i < level.length; i++) { const u = Math.max(0, Math.min(1, ((level[i] - floor) / (top - floor) - cut) / (1 - cut))), q = Math.sqrt(u); v = q > v ? q + (v - q) * up : q + (v - q) * k; out[i] = v < 0.01 ? 0 : v; }
  return out;
}
// Points [[i, value]] on the line, no more than `near` from it.
export function fewest(line, near = 0.05) {
  const n = line.length; if (n < 2) return n ? [[0, line[0]]] : []; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const left = [[0, n - 1]];
  while (left.length) { const [a, b] = left.pop(); let far = near, at = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs(line[i] - (line[a] + ((line[b] - line[a]) * (i - a)) / (b - a))); if (d > far) { far = d; at = i; } } if (at > 0) { keep[at] = 1; left.push([a, at], [at, b]); } }
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push([i, line[i]]); return out;
}
