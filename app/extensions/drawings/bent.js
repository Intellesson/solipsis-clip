// A drawing's outlines bent by a skeleton: each piece goes with the bones that
// lie in it (an arm with the arm's), else whole with the nearest, so nothing
// tears and it stays as sharp as it was. curves() reads SVG path data into
// [[x, y] moves, [x1, y1, x2, y2, x, y] curves, or null for closed].

export function curves(d) {
  const t = d.match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [], out = []; let i = 0, c = '', x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, was = '';
  const num = () => parseFloat(t[i++]), line = (u, v) => { out.push([x + (u - x) / 3, y + (v - y) / 3, x + ((u - x) * 2) / 3, y + ((v - y) * 2) / 3, u, v]); x = u; y = v; };
  // An arc's flags may be written run together with what follows.
  const flag = () => { const s = t[i]; if (s.length > 1 && /^[01]/.test(s)) { t[i] = s.slice(1); return +s[0]; } i++; return +s; };
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) c = t[i++]; else if (!c) break; else if (c === 'M') c = 'L'; else if (c === 'm') c = 'l'; const r = c === c.toLowerCase(), C = c.toUpperCase(), X = r ? x : 0, Y = r ? y : 0;
    if (C === 'Z') { out.push(null); x = sx; y = sy; } else if (i >= t.length) break; else if (C === 'M') { x = X + num(); y = Y + num(); sx = x; sy = y; out.push([x, y]); } else if (C === 'L') line(X + num(), Y + num()); else if (C === 'H') line(X + num(), y); else if (C === 'V') line(x, Y + num());
    else if (C === 'C' || C === 'S') { const a = C === 'C' ? [X + num(), Y + num()] : /[CS]/.test(was) ? [2 * x - px, 2 * y - py] : [x, y], b = [X + num(), Y + num()], e = [X + num(), Y + num()]; out.push([...a, ...b, ...e]); [px, py] = b; [x, y] = e; } else if (C === 'Q' || C === 'T') { const q = C === 'Q' ? [X + num(), Y + num()] : /[QT]/.test(was) ? [2 * x - px, 2 * y - py] : [x, y], e = [X + num(), Y + num()]; out.push([x + ((q[0] - x) * 2) / 3, y + ((q[1] - y) * 2) / 3, e[0] + ((q[0] - e[0]) * 2) / 3, e[1] + ((q[1] - e[1]) * 2) / 3, ...e]); [px, py] = q; [x, y] = e; }
    else if (C === 'A') {
      let rx = Math.abs(num()), ry = Math.abs(num()); const f = (num() * Math.PI) / 180, big = flag(), way = flag(), u = X + num(), v = Y + num(); if (!rx || !ry || (u === x && v === y)) { line(u, v); was = C; continue; }
      const cs = Math.cos(f), sn = Math.sin(f), mx = (x - u) / 2, my = (y - v) / 2, a = cs * mx + sn * my, b = cs * my - sn * mx, k = (a / rx) ** 2 + (b / ry) ** 2; if (k > 1) { rx *= Math.sqrt(k); ry *= Math.sqrt(k); }
      const q = (big === way ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a) / (rx * rx * b * b + ry * ry * a * a))), cx = (q * rx * b) / ry, cy = (-q * ry * a) / rx, ox = cs * cx - sn * cy + (x + u) / 2, oy = sn * cx + cs * cy + (y + v) / 2, t0 = Math.atan2((b - cy) / ry, (a - cx) / rx); let dt = Math.atan2((-b - cy) / ry, (-a - cx) / rx) - t0; if (way && dt < 0) dt += 2 * Math.PI; if (!way && dt > 0) dt -= 2 * Math.PI;
      const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-6)), h = dt / n, z = (4 / 3) * Math.tan(h / 4), at = (p, q_) => [ox + cs * rx * p - sn * ry * q_, oy + sn * rx * p + cs * ry * q_]; for (let j = 0; j < n; j++) { const g = t0 + j * h, e = g + h; out.push([...at(Math.cos(g) - z * Math.sin(g), Math.sin(g) + z * Math.cos(g)), ...at(Math.cos(e) + z * Math.sin(e), Math.sin(e) - z * Math.cos(e)), ...at(Math.cos(e), Math.sin(e))]); } x = u; y = v;
    } else break;
    was = C;
  }
  return out;
}
const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], off = ([x, y], [a, b], [c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2, u = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0; return Math.hypot(x - a - (c - a) * u, y - b - (d - b) * u); };
// The outline in the clip's pixels, long curves cut so that they can bend: ops as curves() gives them.
export function pieces(it, at, longest) {
  const m = it.m, to = (x, y) => [m[0] * x + m[2] * y + m[4] - at[0], m[1] * x + m[3] * y + m[5] - at[1]], out = []; let p = [0, 0], s = p;
  for (const o of curves(it.d)) {
    if (!o) { out.push(null); p = s; continue; } if (o.length === 2) { p = s = to(...o); out.push(p); continue; } let a = to(o[0], o[1]), b = to(o[2], o[3]); const e = to(o[4], o[5]); let n = Math.min(40, Math.max(1, Math.ceil((Math.hypot(a[0] - p[0], a[1] - p[1]) + Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(e[0] - b[0], e[1] - b[1])) / longest)));
    for (; n > 1; n--) { const u = 1 / n, q = mix(p, a, u), r = mix(a, b, u), v = mix(b, e, u), w = mix(q, r, u), z = mix(r, v, u), k = mix(w, z, u); out.push([...q, ...w, ...k]); p = k; a = z; b = v; } out.push([...a, ...b, ...e]); p = e;
  }
  return out;
}
// Which bones each item goes with: [[bone, …]], from their lines at rest ([{ a, b }]).
// inside(item, x, y): whether that place of the clip is in its outline.
export function bound(items, bones, inside, middle) {
  return items.map((it, k) => {
    const l = bones.map((_b, i) => i).filter((i) => { let n = 0; for (let j = 1; j < 10; j++) if (inside(it, ...mix(bones[i].a, bones[i].b, j / 10))) n++; return n >= 5; }); if (l.length) return l;
    const c = middle(it, k); return [bones.reduce((m, b, i) => { const d = off(c, b.a, b.b); return d < m[0] ? [d, i] : m; }, [Infinity, 0])[1]];
  });
}
// An item's outline where its bones take it, as path data. put(M, p): a bone's movement of a place.
export function bentPath(ops, of, bones, M, put, hard) {
  const go = (x, y) => { if (of.length === 1) return put(M[of[0]], [x, y]); let s = 0, u = 0, v = 0; const w = of.map((i) => 1 / (off([x, y], bones[i].a, bones[i].b) + 3) ** hard); for (const q of w) s += q; of.forEach((i, k) => { const p = put(M[i], [x, y]); u += p[0] * w[k]; v += p[1] * w[k]; }); return [u / s, v / s]; };
  const P = new Path2D(); for (const o of ops) if (!o) P.closePath(); else if (o.length === 2) P.moveTo(...go(...o)); else P.bezierCurveTo(...go(o[0], o[1]), ...go(o[2], o[3]), ...go(o[4], o[5])); return P;
}
