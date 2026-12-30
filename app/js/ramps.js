// Gradients and curves as plain data. A gradient is [[place, '#rrggbb', opacity]],
// a curve [[across, up]], places from 0 to 1. No DOM.

const byPlace = (a, b) => a[0] - b[0], lim = (v, or = 0) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : or);
export const cleanGradient = (g, or = [[0, '#ffffff', 1], [1, '#000000', 1]]) => { const got = (Array.isArray(g) ? g : []).filter((s) => Array.isArray(s) && /^#[0-9a-f]{6}$/i.test(s[1])).slice(0, 32).map((s) => [lim(s[0]), s[1].toLowerCase(), lim(s[2], 1)]).sort(byPlace); return got.length ? got : or; };
export const cleanCurve = (c, or = [[0, 1], [1, 1]]) => { const got = (Array.isArray(c) ? c : []).filter((s) => Array.isArray(s) && Number.isFinite(s[0])).slice(0, 32).map((s) => [lim(s[0]), lim(s[1])]).sort(byPlace); return got.length ? got : or; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// [r, g, b, a] from 0 to 1.
export function gradientAt(g, u) {
  let i = 0; while (i < g.length && g[i][0] <= u) i++;
  const a = g[Math.max(0, i - 1)], b = g[Math.min(g.length - 1, i)], w = b[0] - a[0], k = w > 0 ? Math.max(0, Math.min(1, (u - a[0]) / w)) : 0, x = rgb(a[1]), y = rgb(b[1]);
  return [...x.map((v, n) => v + (y[n] - v) * k), (a[2] ?? 1) + ((b[2] ?? 1) - (a[2] ?? 1)) * k];
}
// Smooth through the points, never past them.
export function curveAt(c, u) {
  const n = c.length;
  if (u <= c[0][0]) return c[0][1];
  if (u >= c[n - 1][0]) return c[n - 1][1];
  let i = 1; while (c[i][0] < u) i++;
  const slope = (j) => (c[j + 1][1] - c[j][1]) / Math.max(1e-6, c[j + 1][0] - c[j][0]), tan = (j) => { if (j <= 0) return slope(0); if (j >= n - 1) return slope(n - 2); const a = slope(j - 1), b = slope(j); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
  const [x0, y0] = c[i - 1], [x1, y1] = c[i], h = Math.max(1e-6, x1 - x0), t = (u - x0) / h, t2 = t * t, t3 = t2 * t;
  return Math.max(0, Math.min(1, (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * tan(i - 1) + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h * tan(i)));
}
const kept = new Map();
const keep = (kind, v, make) => { const key = kind + JSON.stringify(v); let got = kept.get(key); if (!got) { kept.set(key, got = make()); if (kept.size > 200) kept.delete(kept.keys().next().value); } return got; };
// The same as tables of 256 steps, for drawing thousands of things a frame.
export const gradientTable = (g) => keep('g', g, () => { const t = new Float32Array(1024), clean = cleanGradient(g); for (let i = 0; i < 256; i++) t.set(gradientAt(clean, i / 255), i * 4); return t; });
export const curveTable = (c) => keep('c', c, () => { const clean = cleanCurve(c); return Float32Array.from({ length: 256 }, (_v, i) => curveAt(clean, i / 255)); });
