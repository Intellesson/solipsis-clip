// Handwriting's sums: the middle line of some ink, the strokes a hand would
// make of it, and when each bit of it is written. Pure. ink is a Uint8Array of
// 0 and 1, w by h; a stroke is [[x, y], …] in the same pixels.

const AROUND = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

// The ink thinned to lines one pixel wide (Zhang and Suen's way).
export function thin(ink, w, h) {
  const a = Uint8Array.from(ink), d = [-w, 1 - w, 1, w + 1, w, w - 1, -1, -w - 1];
  for (let i = 0; i < w; i++) a[i] = a[(h - 1) * w + i] = 0;
  for (let i = 0; i < h; i++) a[i * w] = a[i * w + w - 1] = 0;
  let live = []; for (let i = 0; i < a.length; i++) if (a[i]) live.push(i);
  for (let on = true; on;) {
    on = false;
    for (const step of [0, 1]) {
      const gone = [];
      for (const i of live) {
        if (!a[i]) continue;
        let n = 0, turns = 0;
        for (let k = 0; k < 8; k++) { const v = a[i + d[k]]; n += v; if (!v && a[i + d[(k + 1) % 8]]) turns++; }
        if (n < 2 || n > 6 || turns !== 1) continue;
        const [u, r, b, l] = [a[i + d[0]], a[i + d[2]], a[i + d[4]], a[i + d[6]]];
        if (step ? u * r * l || u * b * l : u * r * b || r * b * l) continue;
        gone.push(i);
      }
      if (gone.length) { on = true; for (const i of gone) a[i] = 0; }
    }
    live = live.filter((i) => a[i]);
  }
  return a;
}
// How far each bit of ink is from its edge.
export function depth(ink, w, h) {
  const d = new Float32Array(w * h), D = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!ink[i]) continue; if (!x || !y || x === w - 1) { d[i] = 1; continue; } d[i] = Math.min(d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + D, d[i - w + 1] + D); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!ink[i]) continue; if (!x || x === w - 1 || y === h - 1) { d[i] = Math.min(d[i], 1); continue; } d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + D, d[i + w - 1] + D); }
  return d;
}
const lengthOf = (s) => s.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0);
export const strokeLength = lengthOf;

// The lines of a skeleton: { ends: [[x, y]], lines: [{ a, b, pts }] }, a and b being ends' numbers.
function web(a, w, h) {
  const near = (i) => { const x = i % w, y = (i / w) | 0, out = []; for (const [dx, dy] of AROUND) { const u = x + dx, v = y + dy; if (u >= 0 && v >= 0 && u < w && v < h && a[v * w + u]) out.push(v * w + u); } return out; };
  // Round a corner, the diagonal step doesn't count beside a straight one.
  const paths = (i) => { const l = near(i), x = i % w, y = (i / w) | 0, straight = l.filter((j) => j % w === x || ((j / w) | 0) === y); return l.filter((j) => straight.includes(j) || !straight.some((s) => Math.abs((s % w) - (j % w)) + Math.abs(((s / w) | 0) - ((j / w) | 0)) === 1)); };
  const knot = new Int32Array(w * h).fill(-1), ends = [], all = []; for (let i = 0; i < a.length; i++) if (a[i]) all.push(i);
  const ways = new Map(all.map((i) => [i, paths(i)]));
  // Joints that touch are one.
  for (const i of all) { if (knot[i] >= 0 || ways.get(i).length === 2) continue; const many = ways.get(i).length > 2, q = [i], got = [i]; knot[i] = ends.length; while (many && q.length) for (const j of near(q.pop())) if (knot[j] < 0 && ways.get(j).length > 2) { knot[j] = ends.length; q.push(j); got.push(j); } ends.push([got.reduce((s, k) => s + (k % w), 0) / got.length, got.reduce((s, k) => s + ((k / w) | 0), 0) / got.length]); }
  const used = new Set(), lines = [], key = (i, j) => (i < j ? i * a.length + j : j * a.length + i), at = (i) => [i % w, (i / w) | 0];
  const walk = (from, to) => {
    const pts = [at(from)]; let was = from, now = to; used.add(key(from, to));
    while (knot[now] < 0) { pts.push(at(now)); const next = ways.get(now).find((j) => j !== was && !used.has(key(now, j))); if (next === undefined) break; used.add(key(now, next)); was = now; now = next; if (now === from) break; }
    if (knot[now] >= 0) pts.push(at(now));
    return { pts, end: now };
  };
  for (const i of all) if (knot[i] >= 0) for (const j of ways.get(i)) { if (used.has(key(i, j)) || knot[j] === knot[i]) continue; const { pts, end } = walk(i, j); lines.push({ a: knot[i], b: knot[end] >= 0 ? knot[end] : knot[i], pts }); }
  // Rings with no joint, an o say: begun at the top.
  const seen = new Set(lines.flatMap((l) => l.pts.map(([x, y]) => y * w + x)));
  for (const i of all) { if (knot[i] >= 0 || seen.has(i)) continue; const pts = [at(i)]; seen.add(i); let now = i; for (;;) { const next = ways.get(now).find((j) => !seen.has(j)); if (next === undefined) break; seen.add(next); pts.push(at(next)); now = next; } pts.push(at(i)); ends.push(at(i)); lines.push({ a: ends.length - 1, b: ends.length - 1, pts }); }
  return { ends, lines };
}
// Smoothed a little and with fewer points.
function ease(pts, step = 3) {
  if (pts.length < 5) return pts;
  const ring = Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1.5, s = pts.map((_p, i) => { if (!ring && (!i || i === pts.length - 1)) return pts[i]; let x = 0, y = 0, n = 0; for (let k = -3; k <= 3; k++) { const j = Math.max(0, Math.min(pts.length - 1, i + k)); x += pts[j][0]; y += pts[j][1]; n++; } return [x / n, y / n]; });
  return s.filter((_p, i) => i % step === 0 || i === s.length - 1);
}
const wayOut = (pts, n = 9) => { const a = pts[0], b = pts[Math.min(n, pts.length - 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

// The strokes of the ink, in the order they would be written.
export function findStrokes(ink, w, h) {
  const deep = depth(ink, w, h), { ends, lines } = web(thin(ink, w, h), w, h), at = (p) => deep[Math.round(p[1]) * w + Math.round(p[0])] || 1;
  let left = lines.map((l) => ({ ...l, len: lengthOf(l.pts) }));
  const count = () => { const n = new Array(ends.length).fill(0); for (const l of left) { n[l.a]++; n[l.b]++; } return n; };
  // Whiskers no longer than the line is thick are the ink's corners, not strokes.
  for (let on = true; on;) { const n = count(); on = false; const i = left.findIndex((l) => l.a !== l.b && (n[l.a] === 1) !== (n[l.b] === 1) && l.len < 1.5 * at(n[l.a] === 1 ? l.pts.at(-1) : l.pts[0])); if (i >= 0) { left.splice(i, 1); on = true; } }
  // Joints with two lines left are only part of one.
  for (let on = true; on;) { on = false; const n = count(), j = n.findIndex((c, k) => c === 2 && left.filter((l) => l.a === k || l.b === k).length === 2); if (j >= 0) { const [p, q] = left.filter((l) => l.a === j || l.b === j), P = p.b === j ? p.pts : p.pts.toReversed(), Q = q.a === j ? q.pts : q.pts.toReversed(); left = left.filter((l) => l !== p && l !== q); left.push({ a: p.b === j ? p.a : p.b, b: q.a === j ? q.b : q.a, pts: [...P, ...Q], len: p.len + q.len }); on = true; } }
  // Dots: ink whose skeleton came to nothing.
  const blob = new Int32Array(w * h).fill(-1), blobs = [];
  for (let i = 0; i < ink.length; i++) { if (!ink[i] || blob[i] >= 0) continue; const q = [i], b = { x0: w, x1: 0, y0: h, y1: 0, n: 0, sx: 0, sy: 0 }; blob[i] = blobs.length; while (q.length) { const j = q.pop(), x = j % w, y = (j / w) | 0; b.n++; b.sx += x; b.sy += y; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); for (const [dx, dy] of AROUND) { const u = x + dx, v = y + dy, k = v * w + u; if (u >= 0 && v >= 0 && u < w && v < h && ink[k] && blob[k] < 0) { blob[k] = blobs.length; q.push(k); } } } blobs.push(b); }
  const of = (l) => { for (const p of l.pts) { const b = blob[p[1] * w + p[0]]; if (b >= 0) return b; } return -1; }, groups = blobs.map(() => []);
  for (const l of left) { const b = of(l); if (b >= 0) groups[b].push(l); }
  // Lines of writing, then left to right; a dot after what it is over.
  const tall = blobs.map((b) => b.y1 - b.y0).sort((a, b) => a - b), usual = tall[Math.floor(tall.length * 0.6)] || h, rows = [];
  for (const [i, b] of [...blobs.entries()].sort((p, q) => (q[1].y1 - q[1].y0) - (p[1].y1 - p[1].y0))) { const mid = (b.y0 + b.y1) / 2, r = rows.find((q) => mid > q.y0 - usual * 0.55 && mid < q.y1 + usual * 0.35); if (r) { r.list.push(i); } else rows.push({ y0: b.y0, y1: b.y1, list: [i] }); }
  const out = [];
  for (const r of rows.sort((p, q) => p.y0 - q.y0)) for (const i of r.list.sort((p, q) => { const a = blobs[p], b = blobs[q], over = (s, t) => s.n < t.n * 0.5 && s.x0 > t.x0 - 4 && s.x1 < t.x1 + 4; return over(a, b) ? 1 : over(b, a) ? -1 : a.x0 - b.x0; })) {
    const b = blobs[i]; if (b.n < 4) continue;
    out.push(...(groups[i].length && Math.max(...groups[i].map((l) => l.len)) > 3 ? written(groups[i], ends, usual) : [[[b.sx / b.n - 0.5, b.sy / b.n], [b.sx / b.n + 0.5, b.sy / b.n]]]));
  }
  return out;
}
// One piece of ink: from a loose end, straight on at each joint, until it is all used.
function written(lines, ends, usual) {
  const left = new Set(lines), out = [];
  while (left.size) {
    const n = new Map(); for (const l of left) for (const e of [l.a, l.b]) n.set(e, (n.get(e) || 0) + 1);
    // Begun at the left, the higher the better; at a joint only when there is no loose end.
    const spots = [...n].map(([e, c]) => ({ e, c, cost: ends[e][0] + ends[e][1] * 0.45 + (c % 2 ? 0 : usual * 0.6) })).sort((a, b) => a.cost - b.cost);
    let e = spots[0].e, way = null; const pts = [];
    for (;;) {
      const next = [...left].filter((l) => l.a === e || l.b === e).map((l) => ({ l, p: l.a === e ? l.pts : l.pts.toReversed(), to: l.a === e ? l.b : l.a }));
      if (!next.length) break;
      if (way) { for (const q of next) { const d = wayOut(q.p); q.fit = d[0] * way[0] + d[1] * way[1]; } next.sort((a, b) => b.fit - a.fit); if (next[0].fit < -0.35) break; } else next.sort((a, b) => wayOut(b.p)[1] * 0.3 + wayOut(b.p)[0] - wayOut(a.p)[1] * 0.3 - wayOut(a.p)[0]);
      // A ring is gone round as a hand does: back over the top, to the left.
      let { p } = next[0]; if (next[0].l.a === next[0].l.b && !way) p = wayOut(p)[0] > 0 ? p.toReversed() : p;
      pts.push(...p); left.delete(next[0].l); e = next[0].to; const back = wayOut(p.toReversed()); way = [-back[0], -back[1]];
    }
    out.push(ease(pts));
  }
  return out;
}
// Along the middle of the ink from one mark to another; straight across where there is none.
export function strokeBetween(ink, w, h, from, to) {
  const s = thin(ink, w, h), spot = (p) => { let best = -1, d = Infinity; for (let i = 0; i < s.length; i++) if (s[i]) { const q = (i % w - p[0]) ** 2 + (((i / w) | 0) - p[1]) ** 2; if (q < d) { d = q; best = i; } } return best; }, a = spot(from), b = spot(to);
  if (a < 0 || b < 0) return [from, to];
  const cost = new Float32Array(w * h).fill(Infinity), was = new Int32Array(w * h).fill(-1), q = [[0, a]]; cost[a] = 0;
  const push = (e) => { let i = q.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (q[p][0] <= q[i][0]) break; [q[p], q[i]] = [q[i], q[p]]; i = p; } }, pop = () => { const top = q[0], last = q.pop(); if (q.length) { q[0] = last; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= q.length) break; if (m + 1 < q.length && q[m + 1][0] < q[m][0]) m++; if (q[i][0] <= q[m][0]) break; [q[i], q[m]] = [q[m], q[i]]; i = m; } } return top; };
  while (q.length) { const [c, i] = pop(); if (i === b) break; if (c > cost[i]) continue; const x = i % w, y = (i / w) | 0; for (const [dx, dy] of AROUND) { const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= w || v >= h) continue; const j = v * w + u, n = c + Math.hypot(dx, dy) * (s[j] ? 1 : ink[j] ? 4 : 30); if (n < cost[j]) { cost[j] = n; was[j] = i; push([n, j]); } } }
  const pts = []; for (let i = b; i >= 0; i = was[i]) pts.push([i % w, (i / w) | 0]);
  return ease(pts.reverse());
}
// When each stroke is written, 0 to 1: [{ from, to, pts, len }]. lift: the time
// between strokes, against that spent writing.
export function schedule(strokes, lift = 0.15) {
  const len = strokes.map((s) => Math.max(2, lengthOf(s))), gaps = strokes.map((s, i) => (i ? Math.min(len.reduce((a, b) => a + b, 0) / strokes.length, Math.hypot(s[0][0] - strokes[i - 1].at(-1)[0], s[0][1] - strokes[i - 1].at(-1)[1]) + 4) * lift : 0)), all = len.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0) || 1;
  let t = 0;
  return strokes.map((pts, i) => { t += gaps[i]; const from = t / all; t += len[i]; return { from, to: t / all, pts, len: len[i] }; });
}
// Where the pen is at u: { x, y, down }.
export function penAt(plan, u) {
  if (!plan.length) return null;
  const i = plan.findIndex((s) => u <= s.to), s = plan[i < 0 ? plan.length - 1 : i];
  if (i < 0) { const p = s.pts.at(-1); return { x: p[0], y: p[1], down: false }; }
  if (u < s.from) { const a = plan[i - 1]?.pts.at(-1) || s.pts[0], b = s.pts[0], k = plan[i - 1] ? (u - plan[i - 1].to) / Math.max(1e-9, s.from - plan[i - 1].to) : 1, e = k * k * (3 - 2 * k); return { x: a[0] + (b[0] - a[0]) * e, y: a[1] + (b[1] - a[1]) * e, down: false }; }
  let d = ((u - s.from) / Math.max(1e-9, s.to - s.from)) * s.len;
  for (let n = 1; n < s.pts.length; n++) { const a = s.pts[n - 1], b = s.pts[n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= l) { const k = l ? d / l : 0; return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, down: true }; } d -= l; }
  return { x: s.pts.at(-1)[0], y: s.pts.at(-1)[1], down: true };
}
// The moment (0 to 1) each pixel is written: the pen's nib is as wide as the ink
// at each place, and what it misses goes with the nearest it reached.
export function moments(ink, w, h, plan) {
  const t = new Float32Array(w * h).fill(Infinity), deep = depth(ink, w, h);
  for (const s of plan) {
    let d = 0;
    for (let n = 1; n < s.pts.length; n++) {
      const a = s.pts[n - 1], b = s.pts[n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(l));
      for (let k = 0; k <= steps; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / steps, y = a[1] + ((b[1] - a[1]) * k) / steps, r = Math.max(1.5, (deep[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))] || 1) + 0.5), when = s.from + ((d + (l * k) / steps) / s.len) * (s.to - s.from);
        for (let v = Math.max(0, Math.ceil(y - r)); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, Math.ceil(x - r)); u <= Math.min(w - 1, x + r); u++) if ((u - x) ** 2 + (v - y) ** 2 <= r * r && when < t[v * w + u]) t[v * w + u] = when;
      }
      d += l;
    }
  }
  // The rest of the ink, then a little past its edge, so a soft edge isn't cut.
  let edge = []; for (let i = 0; i < t.length; i++) if (t[i] < Infinity) edge.push(i);
  for (let past = 0; edge.length && past < 4;) { const next = []; for (const i of edge) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < t.length && t[j] === Infinity && (ink[j] || past)) { t[j] = t[i]; next.push(j); } } if (!next.length || past) { past++; edge = []; for (let i = 0; i < t.length; i++) if (t[i] < Infinity) edge.push(i); } else edge = next; }
  return t;
}
