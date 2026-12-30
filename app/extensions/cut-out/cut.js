// Cutting something out of a picture. Pure but for a canvas to fill outlines on.
// begin() finds it from strokes; next() finds it again in the picture after,
// from where it went and the colours on either side of its edge, place by place.
// A picture is { rgb: its RGBA bytes, w, h, grey: pyramid() of it }; what is found
// is { x: how much each pixel belongs, 0 to 1, lines: its outlines, [[x, y], …] each }.

import { features, flow } from '/ext/tracking/flow.js';

const NEAR = 14, STEP = 10;   // half a window along the edge, and how far apart they are
// How alike neighbours are: across and down, near 0 where there is an edge.
function likeness({ rgb, w, h }) {
  const n = w * h, X = new Float32Array(n), Y = new Float32Array(n); let s = 0, c = 0; const d = (i, j) => (rgb[i] - rgb[j]) ** 2 + (rgb[i + 1] - rgb[j + 1]) ** 2 + (rgb[i + 2] - rgb[j + 2]) ** 2;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (x < w - 1) { X[i] = d(i * 4, i * 4 + 4); s += X[i]; c++; } if (y < h - 1) { Y[i] = d(i * 4, (i + w) * 4); s += Y[i]; c++; } }
  const k = 1 / (2 * Math.max(12, s / c)); for (let i = 0; i < n; i++) { X[i] = i % w < w - 1 ? Math.exp(-X[i] * k) + 0.002 : 0; Y[i] = i < n - w ? Math.exp(-Y[i] * k) + 0.002 : 0; } return { X, Y };
}
// Settles x between what each pixel is pulled to and what its neighbours are. at: the pixels that may change.
function settle(x, pull, to, { X, Y }, w, at, times) { const n = x.length; for (let r = 0; r < times; r++) for (let q = 0; q < at.length; q++) { const i = r & 1 ? at[at.length - 1 - q] : at[q], a = X[i], b = i ? X[i - 1] : 0, c = Y[i], d = i >= w ? Y[i - w] : 0; x[i] += 1.75 * ((pull[i] * to[i] + a * (a ? x[i + 1] : 0) + b * (b ? x[i - 1] : 0) + c * (c && i + w < n ? x[i + w] : 0) + d * (d ? x[i - w] : 0)) / (pull[i] + a + b + c + d + 1e-9) - x[i]); if (x[i] < 0) x[i] = 0; else if (x[i] > 1) x[i] = 1; } return x; }
// How far each pixel is from those marked, going over an edge being further.
function far(from, like, w, h, across, rounds = 3) {
  const n = w * h, d = new Float32Array(n).fill(1e9); for (let i = 0; i < n; i++) if (from[i]) d[i] = 0; const cx = new Float32Array(n), cy = new Float32Array(n); for (let i = 0; i < n; i++) { cx[i] = 1 + across * (1 - like.X[i]); cy[i] = 1 + across * (1 - like.Y[i]); }
  for (let r = 0; r < rounds; r++) { for (let i = 0; i < n; i++) { const x = i % w; if (x && d[i - 1] + cx[i - 1] < d[i]) d[i] = d[i - 1] + cx[i - 1]; if (i >= w && d[i - w] + cy[i - w] < d[i]) d[i] = d[i - w] + cy[i - w]; } for (let i = n - 1; i >= 0; i--) { const x = i % w; if (x < w - 1 && d[i + 1] + cx[i] < d[i]) d[i] = d[i + 1] + cx[i]; if (i + w < n && d[i + w] + cy[i] < d[i]) d[i] = d[i + w] + cy[i]; } } return d;
}
// Which side a colour is likelier on, from samples of both: (r, g, b) -> 0 to 1.
const table = new Float32Array(32768), marks = new Int32Array(32768); let turn = 0;
function colours(ins, outs, soft = 14, own = true) {
  // Worked out once a colour, to 32 steps; own: with a table of its own, for one that is kept.
  const T = own ? new Float32Array(32768) : table, G = own ? new Int32Array(32768) : marks, me = own ? 1 : ++turn, k = 1 / (2 * soft * soft), sum = (l, r, g, b) => { let s = 0; for (let i = 0; i < l.length; i += 3) { const d = ((l[i] - r) ** 2 + (l[i + 1] - g) ** 2 + (l[i + 2] - b) ** 2) * k; if (d < 9) s += Math.exp(-d); } return s / (l.length / 3); };
  return (r, g, b) => { const q = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3); if (G[q] === me) return T[q]; const a = sum(ins, r, g, b) + 0.004, c = sum(outs, r, g, b) + 0.004; G[q] = me; return (T[q] = a / (a + c)); };
}
const sampled = (rgb, list, most) => { const o = [], s = Math.max(1, list.length / most); for (let q = 0; q < list.length; q += s) { const i = list[q | 0] * 4; o.push(rgb[i], rgb[i + 1], rgb[i + 2]); } return o; };
// The pieces of what is found that touch what they must; small holes filled.
function tidy(x, w, h, must, mustNot) {
  const n = w * h, seen = new Uint8Array(n), stack = new Int32Array(n);
  for (const side of [1, 0]) { seen.fill(0); for (let s = 0; s < n; s++) { if (seen[s] || (x[s] > 0.5 ? 1 : 0) !== side) continue; let k = 0, c = 0, hit = false; const all = []; stack[k++] = s; seen[s] = 1; while (k) { const i = stack[--k]; all.push(i); c++; if (side ? must[i] : mustNot?.[i]) hit = true; const u = i % w; for (const j of [u ? i - 1 : -1, u < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !seen[j] && (x[j] > 0.5 ? 1 : 0) === side) { seen[j] = 1; stack[k++] = j; } } if (side ? !hit : !hit && c < n * 0.0012) for (const i of all) x[i] = side ? Math.min(x[i], 0.2) * 0.5 : Math.max(x[i], 0.8); } }
  return x;
}
// The lines where x is a half, each closed, in pixels (a pixel's middle being .5), small ones left out.
export function outlines(x, w, h, least = 14) {
  const W = w + 2, at = (i, j) => (i < 1 || j < 1 || i > w || j > h ? 0 : x[(j - 1) * w + i - 1]), next = new Map(), pt = new Map();
  const edge = (i, j, down) => { const k = (j * W + i) * 2 + down; if (!pt.has(k)) { const a = at(i, j), b = down ? at(i, j + 1) : at(i + 1, j), u = Math.max(0.02, Math.min(0.98, (0.5 - a) / (b - a))); pt.set(k, down ? [i - 0.5, j - 0.5 + u] : [i - 0.5 + u, j - 0.5]); } return k; };
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const a = at(i, j) > 0.5, b = at(i + 1, j) > 0.5, c = at(i + 1, j + 1) > 0.5, d = at(i, j + 1) > 0.5; if (a === b && b === c && c === d) continue; const T = () => edge(i, j, 0), R = () => edge(i + 1, j, 1), B = () => edge(i, j + 1, 0), L = () => edge(i, j, 1), go = (p, q) => next.set(p, q);
    // The inside is always on the same hand.
    if (a && c && !b && !d) { go(T(), R()); go(B(), L()); } else if (b && d && !a && !c) { go(L(), T()); go(R(), B()); } else { const s = [[a, b, T], [b, c, R], [c, d, B], [d, a, L]]; let from, to; for (const [p, q, f] of s) if (p !== q) { if (p) from = f(); else to = f(); } go(from, to); }
  }
  const out = []; while (next.size) { const s = next.keys().next().value, l = []; let k = s; while (next.has(k)) { l.push(pt.get(k)); const q = next.get(k); next.delete(k); k = q; } let A = 0; l.forEach((p, i) => { const q = l[(i + 1) % l.length]; A += p[0] * q[1] - q[0] * p[1]; }); if (Math.abs(A) / 2 >= least) out.push(l); } return out;
}
// The same line in fewer points, none further off than by.
export function plainer(l, by) {
  if (l.length < 6) return l; const keep = new Uint8Array(l.length), m = l.reduce((b, p, i) => { const d = (p[0] - l[0][0]) ** 2 + (p[1] - l[0][1]) ** 2; return d > b[0] ? [d, i] : b; }, [0, 0])[1], todo = [[0, m], [m, l.length]]; keep[0] = keep[m] = 1;
  while (todo.length) { const [a, b] = todo.pop(), p = l[a], q = l[b % l.length], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1e-9; let best = by, at = -1; for (let i = a + 1; i < b; i++) { const d = n < 1e-6 ? Math.hypot(l[i][0] - p[0], l[i][1] - p[1]) : Math.abs((l[i][0] - p[0]) * dy - (l[i][1] - p[1]) * dx) / n; if (d > best) { best = d; at = i; } } if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); } } return l.filter((_p, i) => keep[i]);
}
let c = null;
// Outlines filled: 0 to 1 a pixel.
export function filled(lines, w, h) { c ||= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }); c.canvas.width = w; c.canvas.height = h; c.beginPath(); for (const l of lines) { l.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.closePath(); } c.fill('evenodd'); const d = c.getImageData(0, 0, w, h).data, o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3] / 255; return o; }
// Strokes painted: [{ keep, w, pts }] into what each pixel is told, 1 or -1.
export function painted(strokes, w, h) { const o = new Int8Array(w * h); for (const s of strokes) { c ||= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }); c.canvas.width = w; c.canvas.height = h; c.lineWidth = Math.max(2, s.w); c.lineCap = c.lineJoin = 'round'; c.beginPath(); s.pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); if (s.pts.length === 1) c.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]); c.stroke(); const d = c.getImageData(0, 0, w, h).data; for (let i = 0; i < o.length; i++) if (d[i * 4 + 3] > 127) o[i] = s.keep ? 1 : -1; } return o; }
const every = (n) => Int32Array.from({ length: n }, (_v, i) => i), done = (x, w, h) => ({ x, lines: outlines(x, w, h) });

// told: 1 keep, -1 leave, 0 not said. was: what had been found here before, put right near the strokes `fresh` only.
export function begin(pic, told, was = null, fresh = null) {
  const { rgb, w, h } = pic, n = w * h, like = likeness(pic), keep = new Uint8Array(n), leave = new Uint8Array(n), said = new Uint8Array(n); let any = 0;
  for (let i = 0; i < n; i++) { if (told[i] > 0) { keep[i] = 1; any++; } else if (told[i] < 0) leave[i] = 1; if ((fresh || told)[i]) said[i] = 1; } if (!any && !was) return null;
  const strokes = leave.slice(), S = was ? far(said, like, w, h, 6) : null; if (was) for (let i = 0; i < n; i++) if (was[i] > 0.95 && S[i] > 90 && !told[i]) keep[i] = 1;
  const K = far(keep, like, w, h, 60);
  // The picture's own edge is taken as not wanted, but for near a stroke.
  for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if ((x < 2 || y < 2 || x > w - 3 || y > h - 3) && !keep[i] && K[i] > 40) leave[i] = 1; }
  const L = far(leave, like, w, h, 60), all = every(n); let x = new Float32Array(n), ins = [], outs = []; for (let i = 0; i < n; i++) { if (keep[i]) ins.push(i); else if (leave[i]) outs.push(i); } if (was) for (let i = 0; i < n; i += 5) if (!said[i]) (was[i] > 0.9 ? ins : was[i] < 0.1 ? outs : []).push(i);
  for (let round = 0; round < 3; round++) {
    const col = colours(sampled(rgb, ins, 260), sampled(rgb, outs, 420), round ? 10 : 14), pull = new Float32Array(n), to = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (told[i]) { pull[i] = 1e4; to[i] = told[i] > 0 ? 1 : 0; continue; } const g = L[i] / (K[i] + L[i] + 1e-6), v = col(rgb[i * 4], rgb[i * 4 + 1], rgb[i * 4 + 2]); let p = Math.log((v + 0.03) / (1.03 - v)) + 2.2 * (2 * g - 1); p = 1 / (1 + Math.exp(-p));
      let k = 0.05; if (was) { const s = Math.exp(-((S[i] / 60) ** 2)); if (s < 0.98) { const o = was[i]; p = s * p + (1 - s) * o; k = 0.05 + (1 - s) * 0.5; } } pull[i] = k * Math.max(0.15, Math.abs(2 * p - 1)); to[i] = p > 0.5 ? 1 : 0; if (!round) x[i] = p;
    }
    settle(x, pull, to, like, w, all, round ? 40 : 110); tidy(x, w, h, keep, strokes);
    if (round < 2) { ins = []; outs = []; for (let i = 0; i < n; i++) if (x[i] > 0.93) ins.push(i); else if (x[i] < 0.07) outs.push(i); if (!ins.length || !outs.length) break; }
  }
  return done(sharper(x), w, h);
}
// Steeper at the edge, which settling leaves gentle.
const sharper = (x) => { for (let i = 0; i < x.length; i++) { const v = Math.max(0, Math.min(1, (x[i] - 0.5) * 2.2 + 0.5)); x[i] = v; } return x; };
const middle = (l) => { l.sort((a, b) => a - b); return l[l.length >> 1]; };

// The colours of the whole of what was found in a picture against all round it: what shows
// up again behind it as it moves is told by them, however far from its edge.
export function known(pic, x) { const ins = [], outs = []; for (let i = 0; i < x.length; i++) if (x[i] > 0.95) ins.push(i); else if (x[i] < 0.05) outs.push(i); return ins.length > 30 && outs.length > 30 ? colours(sampled(pic.rgb, ins, 420), sampled(pic.rgb, outs, 600), 9) : null; }

export function next(before, a, b, whole = null) {
  const { w, h } = b, n = w * h; if (!before.lines.length) return { ...before, sure: 0 };
  // Where it went: points in it followed, each place on its outline by those near it.
  let x0 = w, y0 = h, x1 = 0, y1 = 0; for (const l of before.lines) for (const [x, y] of l) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const P = features(a.grey[0], [x0, y0, x1, y1], 170, (x, y) => before.x[y * w + x] > 0.6 && before.x[Math.min(n - 1, (y + 3) * w + x)] > 0.4 && before.x[Math.max(0, (y - 3) * w + x)] > 0.4 && before.x[y * w + Math.max(0, x - 3)] > 0.4 && before.x[y * w + Math.min(w - 1, x + 3)] > 0.4), Q = flow(a.grey, b.grey, P, null, 5), M = []; P.forEach((p, i) => { if (Q[i]) M.push([p[0], p[1], Q[i][0] - p[0], Q[i][1] - p[1]]); });
  const lines = before.lines.map((l) => { const step = l.map((p, i) => { if (i % 3) return null; const near = M.map((m) => [(m[0] - p[0]) ** 2 + (m[1] - p[1]) ** 2, m]).sort((u, v) => u[0] - v[0]).slice(0, 9); return near.length ? [middle(near.map((m) => m[1][2])), middle(near.map((m) => m[1][3]))] : [0, 0]; }), k = step.filter(Boolean), at = (i) => k[((i % k.length) + k.length) % k.length]; return l.map((p, i) => { const j = i / 3, u = Math.floor(j), f = j - u, m = [0, 1].map((q) => { const v = (r) => (at(r - 2)[q] + at(r - 1)[q] + at(r)[q] * 2 + at(r + 1)[q] + at(r + 2)[q]) / 6; return v(u) * (1 - f) + v(u + 1) * f; }); return [p[0] + m[0], p[1] + m[1]]; }); });
  const L = filled(lines, w, h), flat = { X: new Float32Array(n).fill(1), Y: new Float32Array(n).fill(1) }, side = new Uint8Array(n), other = new Uint8Array(n); for (let i = 0; i < n; i++) if (L[i] > 0.5) side[i] = 1; else other[i] = 1; const di = far(other, flat, w, h, 0, 1), do_ = far(side, flat, w, h, 0, 1), D = (i) => Math.max(di[i], do_[i]);
  // What is plainly the colour of what is round it and never of itself.
  const not = (rgb, j) => !!whole && whole(rgb[j * 4], rgb[j * 4 + 1], rgb[j * 4 + 2]) < 0.1;
  // Windows along the edge, each with the colours it had on either side.
  const sum = new Float32Array(n), wt = new Float32Array(n); let sure = 0, count = 0;
  lines.forEach((l, k) => { const old = before.lines[k]; let run = 0; l.forEach((p, i) => {
    const q = l[(i + 1) % l.length]; run += Math.hypot(q[0] - p[0], q[1] - p[1]); if (i && run < STEP) return; run = 0; const [u, v] = old[i].map(Math.round), ins = [], outs = [], edge = [];
    for (let y = Math.max(0, v - NEAR); y <= Math.min(h - 1, v + NEAR); y++) for (let x = Math.max(0, u - NEAR); x <= Math.min(w - 1, u + NEAR); x++) { const j = y * w + x, e = before.x[j]; if (e > 0.97) { if (!not(a.rgb, j)) ins.push(j); } else if (e < 0.03) outs.push(j); if (before.x[j] > 0.02 && before.x[j] < 0.98) edge.push(j); else if ((x + y) % 5 === 0) edge.push(j); }
    if (ins.length < 8 || outs.length < 8) return; const col = colours(sampled(a.rgb, ins, 46), sampled(a.rgb, outs, 46), 11, false), seen = whole ? (r, g, b_) => { const u = Math.max(0.02, Math.min(0.98, col(r, g, b_))), v = Math.max(0.03, Math.min(0.97, whole(r, g, b_))), o = (u / (1 - u)) * (v / (1 - v)) ** 0.8; return o / (1 + o); } : col; let off = 0; for (const j of edge) off += Math.abs(seen(a.rgb[j * 4], a.rgb[j * 4 + 1], a.rgb[j * 4 + 2]) - (before.x[j] > 0.5 ? 1 : 0)); const good = 1 - off / edge.length, reach = good > 0.7 ? 2 + 60 * (good - 0.7) ** 1.5 : 1.5; sure += good; count++;
    const [s, t] = p.map(Math.round); for (let y = Math.max(0, t - NEAR); y <= Math.min(h - 1, t + NEAR); y++) for (let x = Math.max(0, s - NEAR); x <= Math.min(w - 1, s + NEAR); x++) { const j = y * w + x, d = D(j), f = Math.exp(-(d * d) / (reach * reach)), z = 1 / (Math.hypot(x - s, y - t) + 1); sum[j] += z * (f * seen(b.rgb[j * 4], b.rgb[j * 4 + 1], b.rgb[j * 4 + 2]) + (1 - f) * L[j]) * (not(b.rgb, j) ? 0.35 : 1); wt[j] += z; }
  }); });
  const like = likeness(b), x = L.slice(), pull = new Float32Array(n), to = new Float32Array(n), band = []; for (let i = 0; i < n; i++) if (wt[i] && D(i) < NEAR * 0.95) { const p = sum[i] / wt[i]; band.push(i); x[i] = p; to[i] = p > 0.5 ? 1 : 0; pull[i] = 0.3 * Math.abs(2 * p - 1) + 0.01; } else if (whole && L[i] > 0.5) { const p = whole(b.rgb[i * 4], b.rgb[i * 4 + 1], b.rgb[i * 4 + 2]); band.push(i); to[i] = p < 0.13 ? 0 : 1; pull[i] = p < 0.13 ? 0.12 : 0.08; }
  settle(x, pull, to, like, w, band, 24); const core = new Uint8Array(n); for (let i = 0; i < n; i++) if (di[i] > 4 && L[i] > 0.5 && x[i] > 0.5) core[i] = 1; tidy(x, w, h, core, null); const r = done(sharper(x), w, h); r.sure = count ? sure / count : 0; r.moved = M.length; return r;
}
