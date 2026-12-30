// Where one recording lies against another, by how loud each is. Pure.
// a, b: levels every 10 ms. -> { by, sure }: b starts `by` steps after a does (may be below 0).
export function offset(a, b, least = 100) {
  const ready = (x) => { const l = Float32Array.from(x, (v) => Math.log(v + 1e-4)), d = l.map((v, i) => Math.max(0, v - (l[i - 2] ?? v))); let m = 0; for (const v of d) m += v; m /= d.length || 1; return d.map((v) => v - m); }, A = ready(a), B = ready(b);
  const at = (d) => { let s = 0, p = 0, q = 0, n = 0; for (let i = Math.max(0, d); i < Math.min(A.length, B.length + d); i++) { const u = A[i], v = B[i - d]; s += u * v; p += u * u; q += v * v; n++; } return n < least ? 0 : (s / Math.sqrt(p * q + 1e-9)) * Math.min(1, n / Math.min(A.length, B.length, 1500)) ** 0.5; };
  let best = { by: 0, sure: -1 }; for (let d = least - B.length; d <= A.length - least; d++) { const s = at(d); if (s > best.sure) best = { by: d, sure: s }; }
  return best;
}
// Who is heard when: levels: one list a clip. -> [[from step, which]], never changing sooner than `hold` steps.
export function speakers(levels, hold = 150) {
  const n = Math.max(...levels.map((l) => l.length)), smooth = levels.map((l) => { const s = Float32Array.from(l).sort(), loud = s[Math.floor(s.length * 0.92)] || 1e-6, o = new Float32Array(n); let v = 0; for (let i = 0; i < n; i++) { v += (Math.min(2, (l[i] || 0) / loud) - v) * 0.06; o[i] = v; } return o; }), out = []; let who = -1, since = -Infinity;
  // Ahead a little, as the smoothing comes late.
  for (let i = 0; i < n; i++) { const j = Math.min(n - 1, i + 14); let top = 0; for (let k = 1; k < smooth.length; k++) if (smooth[k][j] > smooth[top][j]) top = k; if (who < 0 || (top !== who && i - since >= hold && smooth[top][j] > 0.2 && smooth[top][j] > smooth[who][j] * 1.6)) { out.push([out.length ? i : 0, top]); who = top; since = i; } }
  return out;
}
