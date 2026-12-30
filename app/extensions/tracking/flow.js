// The sums of following things from picture to picture. Pure. A picture is
// grey, { d: Float32Array, w, h }; a movement is nine numbers, the matrix that
// takes a point where it was to where it is: [a, b, c, d, e, f, g, h, 1],
// x' = (a x + b y + c) / (g x + h y + 1).

export const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const times = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6]; const k = o[8] || 1; return o.map((v) => v / k); };
export const moved = (H, x, y) => { const k = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / k, (H[3] * x + H[4] * y + H[5]) / k]; };
export function back([a, b, c, d, e, f, g, h, i]) { const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C || 1e-12, o = [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / D), k = o[8] || 1; return o.map((v) => v / k); }
// Between a small picture and a big one, k times the size.
export const sized = (H, k) => [H[0], H[1], H[2] * k, H[3], H[4], H[5] * k, H[6] / k, H[7] / k, 1];

export function greyOf(data, w, h) { const d = new Float32Array(w * h); for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = data[j] * 0.299 + data[j + 1] * 0.587 + data[j + 2] * 0.114; return { d, w, h }; }
function half(p) { const w = p.w >> 1, h = p.h >> 1, d = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0, i = y * 2 * p.w; x < w; x++, i += 2) d[y * w + x] = (p.d[i] + p.d[i + 1] + p.d[i + p.w] + p.d[i + p.w + 1]) / 4; return { d, w, h }; }
export function pyramid(p, levels = 4) { const out = [p]; while (out.length < levels && Math.min(out.at(-1).w, out.at(-1).h) > 48) out.push(half(out.at(-1))); return out; }
const at = (p, x, y) => { const u = x < 0 ? 0 : x > p.w - 1.001 ? p.w - 1.001 : x, v = y < 0 ? 0 : y > p.h - 1.001 ? p.h - 1.001 : y, i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * p.w + i, d = p.d; return (d[k] * (1 - f) + d[k + 1] * f) * (1 - g) + (d[k + p.w] * (1 - f) + d[k + p.w + 1] * f) * g; };

// The places worth following in a picture, corners above all: [[x, y]], best first.
// inside(x, y): which may be used.
export function features(p, [x0, y0, x1, y1], most = 90, inside = null) {
  x0 = Math.max(5, Math.floor(x0)); y0 = Math.max(5, Math.floor(y0)); x1 = Math.min(p.w - 6, Math.ceil(x1)); y1 = Math.min(p.h - 6, Math.ceil(y1));
  const W = x1 - x0 + 1, H = y1 - y0 + 1; if (W < 4 || H < 4) return [];
  const xx = new Float32Array(W * H), xy = new Float32Array(W * H), yy = new Float32Array(W * H), { d, w } = p;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y + y0) * w + x + x0, gx = (d[k + 1] - d[k - 1]) / 2, gy = (d[k + w] - d[k - w]) / 2, i = y * W + x; xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy; }
  const sum = (a) => { const s = new Float64Array((W + 1) * (H + 1)); for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += a[y * W + x]; s[(y + 1) * (W + 1) + x + 1] = s[y * (W + 1) + x + 1] + r; } } return (x, y) => { const a0 = Math.max(0, x - 3), b0 = Math.max(0, y - 3), a1 = Math.min(W, x + 4), b1 = Math.min(H, y + 4), V = W + 1; return s[b1 * V + a1] - s[b0 * V + a1] - s[b1 * V + a0] + s[b0 * V + a0]; }; };
  const A = sum(xx), B = sum(xy), C = sum(yy), found = []; let best = 0;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (inside && !inside(x + x0, y + y0)) continue; const a = A(x, y), b = B(x, y), c = C(x, y), v = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (v > 1) { found.push([v, x + x0, y + y0]); if (v > best) best = v; } }
  found.sort((p_, q) => q[0] - p_[0]);
  const gap = Math.max(4, Math.sqrt((W * H) / most) * 0.62), out = [], cell = new Map(), key = (x, y) => `${Math.floor(x / gap)},${Math.floor(y / gap)}`;
  for (const [v, x, y] of found) {
    if (v < best * 0.004 || out.length >= most) break; let near = false; const cx = Math.floor(x / gap), cy = Math.floor(y / gap);
    for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++) for (const q of cell.get(`${cx + i},${cy + j}`) || []) if ((q[0] - x) ** 2 + (q[1] - y) ** 2 < gap * gap) { near = true; break; }
    if (near) continue; const q = [x, y], k = key(x, y); out.push(q); if (cell.has(k)) cell.get(k).push(q); else cell.set(k, [q]);
  }
  return out;
}
// Where each point of picture A is in B (Lucas and Kanade's way, coarse to
// fine): [[x, y, off]] or null for one that got away. guess: where each may be;
// light: allows for the picture getting lighter or darker.
export function flow(A, B, points, guess = null, R = 7) {
  if (B.length > A.length) B = B.slice(0, A.length);
  const N = (2 * R + 1) ** 2, T = new Float32Array(N), GX = new Float32Array(N), GY = new Float32Array(N);
  return points.map((p, n) => {
    let dx = ((guess?.[n]?.[0] ?? p[0]) - p[0]) / 2 ** A.length, dy = ((guess?.[n]?.[1] ?? p[1]) - p[1]) / 2 ** A.length, off = 255;
    for (let l = A.length - 1; l >= 0; l--) {
      const a = A[l], b = B[l], s = 1 / 2 ** l, px = p[0] * s, py = p[1] * s; dx *= 2; dy *= 2;
      let xx = 0, xy = 0, yy = 0, m = 0;
      for (let j = -R, i = 0; j <= R; j++) for (let k = -R; k <= R; k++, i++) { const x = px + k, y = py + j; m += T[i] = at(a, x, y); const gx = GX[i] = (at(a, x + 1, y) - at(a, x - 1, y)) / 2, gy = GY[i] = (at(a, x, y + 1) - at(a, x, y - 1)) / 2; xx += gx * gx; xy += gx * gy; yy += gy * gy; }
      let sx = 0, sy = 0, tx = 0, ty = 0; for (let i = 0; i < N; i++) { sx += GX[i]; sy += GY[i]; tx += T[i] * GX[i]; ty += T[i] * GY[i]; }
      xx -= (sx * sx) / N; yy -= (sy * sy) / N; xy -= (sx * sy) / N;
      const det = xx * yy - xy * xy; m /= N; if (det < 1) { if (l) continue; return null; }
      for (let it = 0; it < 12; it++) {
        let bx = 0, by = 0, mb = 0, sum = 0; const qx = px + dx, qy = py + dy;
        for (let j = -R, i = 0; j <= R; j++) for (let k = -R; k <= R; k++, i++) { const v = at(b, qx + k, qy + j); mb += v; bx += v * GX[i]; by += v * GY[i]; sum += Math.abs(v - T[i]); }
        mb /= N;
        // The windows' own brightness is left out of it.
        bx = tx - m * sx - (bx - mb * sx); by = ty - m * sy - (by - mb * sy); off = Math.max(0, sum / N - Math.abs(mb - m));
        const ux = (yy * bx - xy * by) / det, uy = (xx * by - xy * bx) / det; dx += ux; dy += uy; if (ux * ux + uy * uy < 0.0004) break;
        if (Math.abs(dx) > a.w || Math.abs(dy) > a.h) return null;
      }
    }
    const x = p[0] + dx, y = p[1] + dy;
    return x < 1 || y < 1 || x > B[0].w - 2 || y > B[0].h - 2 || off > 34 || !Number.isFinite(x + y) ? null : [x, y, off];
  });
}

// ---------- the movement many points agree on ----------
const mean = (l) => l.reduce((s, v) => s + v, 0) / l.length;
function similar(P, Q) {
  const px = mean(P.map((p) => p[0])), py = mean(P.map((p) => p[1])), qx = mean(Q.map((p) => p[0])), qy = mean(Q.map((p) => p[1])); let a = 0, b = 0, n = 0;
  for (let i = 0; i < P.length; i++) { const x = P[i][0] - px, y = P[i][1] - py, u = Q[i][0] - qx, v = Q[i][1] - qy; a += x * u + y * v; b += x * v - y * u; n += x * x + y * y; }
  if (n < 1e-9) return null; a /= n; b /= n; return [a, -b, qx - a * px + b * py, b, a, qy - b * px - a * py, 0, 0, 1];
}
const slid = (P, Q) => [1, 0, mean(Q.map((q, i) => q[0] - P[i][0])), 0, 1, mean(Q.map((q, i) => q[1] - P[i][1])), 0, 0, 1];
export function solve(M, v) { const n = v.length; M = M.map((r, i) => [...r, v[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return null; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map((r, i) => r[n] / r[i]); }
// The flat surface's own movement, corners and all. Four points or more.
export function plane(P, Q) {
  const nrm = (L) => { const x = mean(L.map((p) => p[0])), y = mean(L.map((p) => p[1])), s = Math.SQRT2 / (mean(L.map((p) => Math.hypot(p[0] - x, p[1] - y))) || 1); return [[s, 0, -s * x, 0, s, -s * y, 0, 0, 1], L.map((p) => [(p[0] - x) * s, (p[1] - y) * s])]; }, [S, p] = nrm(P), [T, q] = nrm(Q), M = Array.from({ length: 8 }, () => new Array(8).fill(0)), v = new Array(8).fill(0);
  const add = (r, t) => { for (let i = 0; i < 8; i++) { if (!r[i]) continue; v[i] += r[i] * t; for (let j = 0; j < 8; j++) M[i][j] += r[i] * r[j]; } };
  p.forEach(([x, y], i) => { const [u, w] = q[i]; add([x, y, 1, 0, 0, 0, -u * x, -u * y], u); add([0, 0, 0, x, y, 1, -w * x, -w * y], w); });
  const h = solve(M, v); return h && times(back(T), times([...h, 1], S));
}
const FIT = { place: [slid, 1], turn: [similar, 2], plane: [plane, 4] };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
// The movement most of the points agree on: { H, inliers }, or null.
export function agree(P, Q, way = 'turn', near = 1.6) {
  const [fit, least] = FIT[way], n = P.length; if (n < Math.max(least, 3)) return null; seed = 7;
  const off = (H, i) => { const [x, y] = moved(H, P[i][0], P[i][1]); return Math.hypot(x - Q[i][0], y - Q[i][1]); }; let best = null, most = -1;
  for (let k = 0; k < (way === 'plane' ? 260 : 90); k++) {
    const pick = new Set(); while (pick.size < least) pick.add(Math.floor(rnd() * n)); const l = [...pick], H = fit(l.map((i) => P[i]), l.map((i) => Q[i])); if (!H || !H.every(Number.isFinite)) continue;
    let s = 0; for (let i = 0; i < n; i++) { const d = off(H, i); if (d < near) s += 1 - (d / near) ** 2 * 0.5; } if (s > most) { most = s; best = H; }
  }
  if (!best) return null; let inl = [];
  for (let k = 0; k < 3; k++) { inl = []; for (let i = 0; i < n; i++) if (off(best, i) < near) inl.push(i); if (inl.length < Math.max(least, 3)) return null; const H = fit(inl.map((i) => P[i]), inl.map((i) => Q[i])); if (!H || !H.every(Number.isFinite)) break; best = H; }
  return { H: best, inliers: inl };
}
const boxOf = (l) => [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[0])), Math.max(...l.map((p) => p[1]))];
const inQuad = (q) => (x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (c) { if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } } return true; };

// A picture as the movement H leaves it, round a box, for matching with what is there now.
function shaped(p, H, [x0, y0, x1, y1]) {
  const d = new Float32Array(p.w * p.h), B = back(H), a = Math.max(0, Math.floor(x0 - 22)), b = Math.max(0, Math.floor(y0 - 22)), c = Math.min(p.w - 1, Math.ceil(x1 + 22)), e = Math.min(p.h - 1, Math.ceil(y1 + 22));
  for (let y = b; y <= e; y++) for (let x = a; x <= c; x++) { const k = B[6] * x + B[7] * y + B[8]; d[y * p.w + x] = at(p, (B[0] * x + B[1] * y + B[2]) / k, (B[3] * x + B[4] * y + B[5]) / k); }
  return pyramid({ d, w: p.w, h: p.h }, 2);
}
// Follows the quad (its four corners) from the picture given on. next(picture)
// gives { H, good }: how it has moved since the first, and how sure that is
// (0: lost, H as it last was).
export function follower(first, quad, way = 'turn') {
  let ref = pyramid(first), base = STILL, was = ref, H = STILL, lost = 0;
  const pick = (py, Q) => { const q = quad.map(([x, y]) => moved(Q, x, y)); let l = features(py[0], boxOf(q), way === 'plane' ? 140 : 80, inQuad(q)); if (l.length < 6) { const [a, b, c, d] = boxOf(q), m = 6; l = features(py[0], [a - m, b - m, c + m, d + m], 60); } return l; };
  let pts = pick(ref, H), step = pts;
  return {
    points: () => step, count: () => pts.length,
    next(picture) {
      const now = pyramid(picture), got = flow(was, now, step), P = [], Q = []; got.forEach((g, i) => { if (g) { P.push(step[i]); Q.push(g); } });
      let a = agree(P, Q, way), next = a && times(a.H, H), good = a ? a.inliers.length / Math.max(6, step.length) : 0;
      if (next && good > 0.15) {
        // Against the first picture again, so that small errors don't add up.
        const rel = times(next, back(base)), s = Math.sqrt(Math.abs(rel[0] * rel[4] - rel[1] * rel[3])), turn = Math.abs(Math.atan2(rel[3], rel[0])), guess = pts.map(([x, y]) => moved(rel, x, y));
        const again = flow(shaped(ref[0], rel, boxOf(quad.map(([x, y]) => moved(next, x, y)))), now, guess, guess), P2 = [], Q2 = []; again.forEach((g, i) => { if (g) { P2.push(pts[i]); Q2.push(g); } }); const b = agree(P2, Q2, way), sure = b ? b.inliers.length / Math.max(6, pts.length) : 0;
        if (b && sure > 0.35 && Math.abs(Math.log(s)) < 0.5 && turn < 0.8) { const c = times(b.H, base), d = quad.reduce((m, [x, y]) => { const u = moved(c, x, y), v = moved(next, x, y); return Math.max(m, Math.hypot(u[0] - v[0], u[1] - v[1])); }, 0); if (d < 12) { next = c; good = Math.max(good, sure); } }
        H = next; lost = 0;
        // Grown, turned or thinned out too much to be told by the first: this one takes its place.
        if (Math.abs(Math.log(s)) > 0.4 || turn > 0.6 || sure < 0.4) { ref = now; base = H; pts = pick(now, H); }
        step = pick(now, H); was = now;
      } else { good = 0; if (++lost > 2) { was = now; step = pick(now, H); } }
      return { H, good: Math.min(1, good) };
    },
  };
}
// How the whole picture moved between two: the camera's movement, or null.
export function camera(A, B) { const p = features(A[0], [0, 0, A[0].w, A[0].h], 220), q = flow(A, B, p), P = [], Q = []; q.forEach((g, i) => { if (g) { P.push(p[i]); Q.push(g); } }); const a = agree(P, Q, 'turn', 1.2); return a && a.inliers.length >= 8 ? a.H : null; }

// Keys with those a straight line would give left out: [[t, v]], v a number or a list.
export function fewer(keys, near) {
  const flat = (v) => (Array.isArray(v) ? v.flat(3) : [v]), keep = new Uint8Array(keys.length); if (keys.length < 3) return keys; keep[0] = keep[keys.length - 1] = 1;
  for (const todo = [[0, keys.length - 1]]; todo.length;) { const [a, b] = todo.pop(), A = flat(keys[a][1]), B = flat(keys[b][1]); let far = near, k = -1; for (let i = a + 1; i < b; i++) { const u = (keys[i][0] - keys[a][0]) / (keys[b][0] - keys[a][0]), V = flat(keys[i][1]); for (let n = 0; n < V.length; n++) { const d = Math.abs(V[n] - A[n] - (B[n] - A[n]) * u); if (d > far) { far = d; k = i; } } } if (k > 0) { keep[k] = 1; todo.push([a, k], [k, b]); } }
  return keys.filter((_k, i) => keep[i]);
}
// A track smoothed: values one a frame, over n frames either way (a bell curve).
export function smooth(l, n) { if (n < 0.5) return l.slice(); const r = Math.ceil(n * 2.5), k = Array.from({ length: r + 1 }, (_v, i) => Math.exp(-(i * i) / (2 * n * n))); return l.map((_v, i) => { let s = 0, w = 0; for (let j = -r; j <= r; j++) { const q = i + j, x = q < 0 ? 2 * l[0] - l[Math.min(l.length - 1, -q)] : q >= l.length ? 2 * l.at(-1) - l[Math.max(0, 2 * l.length - 2 - q)] : l[q]; s += x * k[Math.abs(j)]; w += k[Math.abs(j)]; } return s / w; }); }
