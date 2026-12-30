// The sums of a skeleton. Pure. bones: [{ p: the one it hangs on (its number, -1
// for none), a: [x, y] where it turns, b: [x, y] its end }], as drawn on the
// picture at rest. A pose is [[turn in degrees, dx, dy]], one for each bone.
// A matrix is [cos, sin, x, y]: (x', y') = (c x - s y + X, s x + c y + Y).

export const put = ([c, s, X, Y], [x, y]) => [c * x - s * y + X, s * x + c * y + Y];
const over = ([c, s, X, Y], [d, t, U, V]) => [c * d - s * t, s * d + c * t, ...put([c, s, X, Y], [U, V])];
const rad = Math.PI / 180;
// Where each bone has gone, all it hangs on counted in.
export function placed(bones, pose) {
  const out = [];
  bones.forEach((b, i) => { const [r = 0, dx = 0, dy = 0] = pose?.[i] || [], c = Math.cos(r * rad), s = Math.sin(r * rad), m = [c, s, b.a[0] - c * b.a[0] + s * b.a[1] + dx, b.a[1] - s * b.a[0] - c * b.a[1] + dy]; out.push(out[b.p] ? over(out[b.p], m) : m); });
  return out;
}
// The pose with bone i's end at to: turned about its start, or, reaching, with the
// one it hangs on bent as an arm bends, the way it is bent already.
export function reach(bones, pose, i, to, reaching = true) {
  const next = bones.map((_b, k) => [...(pose?.[k] || [0, 0, 0])]), M = placed(bones, next), b = bones[i], up = bones[b.p], B = put(M[i], b.a), C = put(M[i], b.b), ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]), near = (v) => Math.atan2(Math.sin(v), Math.cos(v)) / rad;
  if (!reaching || !up) { next[i][0] += near(ang(B, to) - ang(B, C)); return next; }
  const A = put(M[b.p], up.a), l1 = Math.hypot(B[0] - A[0], B[1] - A[1]), l2 = Math.hypot(C[0] - B[0], C[1] - B[1]), d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.01, Math.hypot(to[0] - A[0], to[1] - A[1]))), side = Math.sign((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) || 1;
  const turn = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))), t = ang(A, to) - side * turn, up_ = t - ang(A, B), at = [A[0] + Math.cos(t) * l1, A[1] + Math.sin(t) * l1], aim = [A[0] + Math.cos(ang(A, to)) * d, A[1] + Math.sin(ang(A, to)) * d];
  next[b.p][0] += near(up_); next[i][0] += near(ang(at, aim) - ang(B, C) - up_); return next;
}
export const lineOff = ([x, y], [a, b], [c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2, u = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0; return Math.hypot(x - a - (c - a) * u, y - b - (d - b) * u); };
// How many bones up it hangs.
export const depthOf = (bones, i) => { let n = 0; for (let k = bones[i].p; k >= 0; k = bones[k].p) n++; return n; };
// The bones left without i and all that hangs on it, and which of the old ones they are.
export function without(bones, i) { const gone = new Set([i]); bones.forEach((b, k) => { if (gone.has(b.p)) gone.add(k); }); const keep = bones.map((_b, k) => k).filter((k) => !gone.has(k)); return { keep, bones: keep.map((k) => ({ ...bones[k], p: keep.indexOf(bones[k].p) })) }; }
// Every corner of the picture's squares where the bones take it: w is each bone's share.
export function skinned(s, w, M) { const W = s.cols + 1, N = W * (s.rows + 1), out = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const p = [(i % W) * s.cell, ((i / W) | 0) * s.cell]; let x = 0, y = 0; for (let k = 0; k < M.length; k++) { const q = put(M[k], p); x += q[0] * w[k][i]; y += q[1] * w[k][i]; } out[i * 2] = x; out[i * 2 + 1] = y; } return out; }
// Which bone each corner is most: later ones are drawn over earlier.
export const nearest = (w) => { const n = w[0].length, out = new Uint8Array(n); for (let i = 0; i < n; i++) { let b = 0; for (let k = 1; k < w.length; k++) if (w[k][i] > w[b][i]) b = k; out[i] = b; } return out; };
