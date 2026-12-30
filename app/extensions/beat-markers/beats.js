// The beats in a piece of music. Pure: how loud each band rises, then the steady
// pulse that fits those rises best. x is one channel at 16 kHz. -> { bpm, beats: [seconds] }
export function beatsIn(x, rate = 16000) {
  const hop = 160, fps = rate / hop, n = Math.floor(x.length / hop), rise = new Float32Array(n); let lp = 0, was = [0, 0];
  // Low sounds and the rest apart, so a kick counts under a loud tune.
  for (let i = 0; i < n; i++) { let a = 0, b = 0; for (let k = i * hop; k < (i + 1) * hop; k++) { lp += (x[k] - lp) * 0.055; a += lp * lp; b += (x[k] - lp) ** 2; } const l = [Math.log(1e-5 + a / hop), Math.log(1e-5 + b / hop)]; rise[i] = i ? Math.max(0, l[0] - was[0]) * 1.4 + Math.max(0, l[1] - was[1]) : 0; was = l; }
  const env = new Float32Array(n); for (let i = 0; i < n; i++) { let m = 0, c = 0; for (let k = Math.max(0, i - 40); k < Math.min(n, i + 41); k++) { m += rise[k]; c++; } env[i] = Math.max(0, rise[i] - m / c); }
  const soft = env.map((_v, i) => 0.25 * (env[i - 1] || 0) + 0.5 * env[i] + 0.25 * (env[i + 1] || 0)); if (n < fps * 3 || !soft.some((v) => v > 0.05)) return { bpm: 0, beats: [] };
  let best = { s: -1, lag: 0 }; const score = (lag) => { let s = 0; for (const m of [1, 2, 4]) { const L = lag * m, a = Math.floor(L), u = L - a; let q = 0; for (let i = 0; i + a + 1 < n; i++) q += soft[i] * (soft[i + a] * (1 - u) + soft[i + a + 1] * u); s += q / Math.max(1, n - a); } const bpm = (60 * fps) / lag; return s * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.8) ** 2); };
  for (let bpm = 60; bpm <= 200; bpm += 0.5) { const lag = (60 * fps) / bpm, s = score(lag); if (s > best.s) best = { s, lag }; }
  for (let d = -0.4; d <= 0.4; d += 0.02) { const s = score(best.lag + d); if (s > best.s) best = { s, lag: best.lag + d }; }
  // The chain of rises that keeps closest to that pulse.
  const L = best.lag, sum = new Float32Array(n), from = new Int32Array(n).fill(-1), top = Math.max(...soft.subarray(0, Math.min(n, 1e5))) || 1;
  for (let i = 0; i < n; i++) { let b = 0, w = -1; for (let k = Math.round(i - L * 1.35); k <= i - L * 0.7; k++) { if (k < 0) continue; const e = Math.log((i - k) / L), s = sum[k] - 60 * e * e; if (s > b) { b = s; w = k; } } sum[i] = soft[i] / top + b; from[i] = w; }
  let i = n - 1; for (let k = Math.max(0, n - Math.round(L)); k < n; k++) if (sum[k] > sum[i]) i = k;
  const out = []; while (i >= 0) { out.push(i / fps); i = from[i]; }
  return { bpm: Math.round((600 * fps) / L) / 10, beats: out.reverse() };
}
