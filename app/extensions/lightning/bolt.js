// The way lightning goes, always the same for the same numbers. Pure.

export function rng(seed) { let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// A jagged line from a to b: [[x, y], …], its middles pushed aside by up to `rough` of each stretch.
function jag(a, b, rough, rnd, least) {
  let l = [a, b];
  while (Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]) > least && l.length < 700) {
    const out = [l[0]];
    for (let i = 1; i < l.length; i++) { const [p, q] = [l[i - 1], l[i]], dx = q[0] - p[0], dy = q[1] - p[1], k = (rnd() - 0.5) * rough, u = 0.5 + (rnd() - 0.5) * 0.2; out.push([p[0] + dx * u - dy * k, p[1] + dy * u + dx * k], q); }
    l = out;
  }
  return l;
}
// -> [{ pts, wide (1 the main one, less for forks), from (how far along the main one it starts, 0 to 1) }]
export function bolt(a, b, { rough = 50, forks = 5, reach = 45, seed = 1 } = {}) {
  const rnd = rng(seed), long = Math.hypot(b[0] - a[0], b[1] - a[1]), least = Math.max(6, long / 90), out = [{ pts: rough > 0 ? jag(a, b, rough / 100, rnd, least) : [a, b], wide: 1, from: 0 }];
  for (let i = 0; i < forks; i++) {
    const of = i > 2 && rnd() < 0.4 ? out[1 + Math.floor(rnd() * (out.length - 1))] : out[0], n = Math.floor((0.08 + rnd() * 0.8) * (of.pts.length - 1)), p = of.pts[n], q = of.pts[Math.min(of.pts.length - 1, n + Math.max(1, Math.round(of.pts.length / 8)))], turn = Math.atan2(q[1] - p[1], q[0] - p[0]) + (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.6), d = long * (reach / 100) * (0.35 + rnd() * 0.65) * of.wide;
    if (d < 4) continue;
    out.push({ pts: jag(p, [p[0] + Math.cos(turn) * d, p[1] + Math.sin(turn) * d], Math.max(0.3, rough / 100), rnd, least), wide: of.wide * 0.55, from: of === out[0] ? n / (of.pts.length - 1) : of.from });
  }
  return out;
}
// How bright a strike is, s seconds after it, over `length` seconds: it flashes, flickers and dies away.
export function flash(s, length, seed) {
  if (s < 0 || s >= length) return 0; const rnd = rng(seed + 77), u = s / length, again = [0, 0.18 + rnd() * 0.12, 0.38 + rnd() * 0.15];
  return Math.min(1, Math.max(...again.map((x, i) => (u < x ? 0 : Math.exp(-(u - x) * (i === 2 ? 6 : 11)) * (1 - i * 0.18)))));
}
