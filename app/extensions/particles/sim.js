// Where every particle is at a time, worked out from when it was born: nothing
// is stepped, so any frame comes out the same however it is come to, played,
// scrubbed or exported. Pure: no DOM, no chance.

import { valueAt, isAnimated } from '/js/model.js';
import { gradientTable, curveTable } from '/js/ramps.js';

export const T = 705600000, MOST = 40000;
export const rnd = (i, c, seed) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(c + 1, 668265263) ^ Math.imul(seed + 1, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const cell = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
export function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let u = x - X, v = y - Y, w = z - Z;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a, b, k) => a + (b - a) * k, r = (yy, zz) => l(cell(X, yy, zz), cell(X + 1, yy, zz), u);
  return l(l(r(Y, Z), r(Y + 1, Z), v), l(r(Y, Z + 1), r(Y + 1, Z + 1), v), w);
}

// When each is born, in seconds: the rate added up (it may change over time), then the bursts.
const births = new Map();
function birthsOf(d, len) {
  const key = JSON.stringify([d.rate, d.burst, d.every, d.warm, d.stop, len]);
  let got = births.get(key);
  if (got) return got;
  const list = [], step = 0.02, from = -Math.max(0, d.warm || 0), stop = d.stop > 0 ? Math.min(len, d.stop) : len; let sum = 0;
  for (let t = from; t < stop && list.length < 1e6; t += step) {
    const r = Math.max(0, valueAt(d.rate, Math.max(0, t) * T)) * step, was = sum; sum += r;
    for (let n = Math.ceil(was); n < sum; n++) list.push(t + ((n - was) / Math.max(r, 1e-9)) * step);
  }
  const count = Math.round(valueAt(d.burst, 0) || 0);
  if (count > 0) for (let t = 0, n = 0; t < stop && n < 500; t += Math.max(0.05, d.every || 1e9), n++) for (let i = 0; i < count; i++) list.push(t);
  got = Float64Array.from(list).sort();
  births.set(key, got); if (births.size > 60) births.delete(births.keys().next().value);
  return got;
}
const first = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };

const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ox: 0, oy: 0 };
// The movement of one kind of particle. at(i, b, t) leaves in P where the one
// born at b is at t. from: where a particle's children start.
function mover(d, W, H, points, pre = '', from = null) {
  const g = (k) => d[pre + k], fixed = {}, live = (k) => { const v = g(k); if (!isAnimated(v)) { fixed[k] = v ?? 0; return () => fixed[k]; } return (t) => valueAt(v, Math.max(0, t) * T); };
  const ex = live('x'), ey = live('y'), ew = live('width'), eh = live('height'), turn = live('turn'), angle = live('angle'), spread = live('spread'), speed = live('speed'), moves = !pre && (isAnimated(d.x) || isAnimated(d.y));
  const px = live('pullX'), py = live('pullY'), wind = live('wind'), gravity = live('gravity'), swirl = live('swirl'), rough = live('turbulence'), pull = live('pull');
  const seed = (d.seed | 0) + (pre ? 977 : 0), shape = g('emitter'), k = Math.max(0, g('drag') || 0) / 100 * 5, dep = g('depth') || 0, scale = 1 / Math.max(1, g('grain') || 200), wild = g('stir') || 0, floor = g('floor') ? g('floorY') : null, keep = (g('bounce') || 0) / 100, rand = (g('speedVary') || 0) / 100, inherit = (g('inherit') || 0) / 100;
  const lifeOf = (i) => Math.max(0.02, (g('life') || 1) * (1 - ((g('lifeVary') || 0) / 100) * rnd(i, 1, seed)));
  function at(i, b, t) {
    const age = Math.max(0, t - b), life = lifeOf(i);
    let x, y, z, a, vx, vy, vz = 0;
    if (from) { x = from.x; y = from.y; z = from.z; P.ox = x; P.oy = y; a = -Math.PI / 2; } else {
      x = ex(b); y = ey(b); z = dep ? (rnd(i, 2, seed) - 0.5) * dep : 0; P.ox = x; P.oy = y; a = -Math.PI / 2;
      const w = ew(b), h = eh(b), p = rnd(i, 3, seed), q = rnd(i, 4, seed); let dx = 0, dy = 0;
      if (shape === 'line') dx = (p - 0.5) * w;
      else if (shape === 'box') { dx = (p - 0.5) * w; dy = (q - 0.5) * h; }
      else if (shape === 'disc') { const r = Math.sqrt(q) / 2; dx = Math.cos(p * 6.2832) * r * w; dy = Math.sin(p * 6.2832) * r * h; }
      else if (shape === 'ring') { dx = (Math.cos(p * 6.2832) * w) / 2; dy = (Math.sin(p * 6.2832) * h) / 2; }
      else if (points?.length) { const n = Math.min(points.length / 2 - 1, Math.floor(p * points.length / 2)) * 2; dx = points[n] * w; dy = points[n + 1] * w; }
      const e = (turn(b) * Math.PI) / 180, c = Math.cos(e), s = Math.sin(e); x += dx * c - dy * s; y += dx * s + dy * c;
      if (d.outward) a = dx || dy ? Math.atan2(dx * s + dy * c, dx * c - dy * s) : rnd(i, 5, seed) * 6.2832; else a += (angle(b) * Math.PI) / 180;
    }
    if (from) a += (angle(b) * Math.PI) / 180;
    // Evenly over the spread; a full turn with depth goes every way there is.
    const sp = (spread(b) * Math.PI) / 180, v = speed(b) * (1 - rand * rnd(i, 7, seed)); let flat = 1;
    a += (rnd(i, 6, seed) - 0.5) * sp;
    if (g('deep')) { const u = (rnd(i, 8, seed) - 0.5) * 2 * Math.min(1, sp / 6.2832 + 0.0001) * (g('deep') / 100); vz = u * v; flat = Math.sqrt(Math.max(0, 1 - u * u)); }
    vx = Math.cos(a) * v * flat; vy = Math.sin(a) * v * flat;
    if (inherit && moves) { vx += ((ex(b) - ex(b - 0.04)) / 0.04) * inherit; vy += ((ey(b) - ey(b - 0.04)) / 0.04) * inherit; }
    if (inherit && from) { vx += from.vx * inherit; vy += from.vy * inherit; vz += from.vz * inherit; }
    const gx = wind(t), gy = gravity(t);
    // Drag as thick air: speeds die away, a pull ends at a steady speed.
    const go = (s, v0, f, tt) => (k > 0.001 ? s + (f / k) * tt + ((v0 - f / k) * (1 - Math.exp(-k * tt))) / k : s + v0 * tt + (f * tt * tt) / 2), fast = (v0, f, tt) => (k > 0.001 ? f / k + (v0 - f / k) * Math.exp(-k * tt) : v0 + f * tt);
    let X = go(x, vx, gx, age), Y = go(y, vy, gy, age); const Z = go(z, vz, 0, age); let VX = fast(vx, gx, age), VY = fast(vy, gy, age);
    if (floor !== null && Y > floor && y <= floor) {
      let lo = 0, hi = age; for (let n = 0; n < 18; n++) { const m = (lo + hi) / 2; if (go(y, vy, gy, m) > floor) hi = m; else lo = m; }
      let left = age - hi, up = -Math.abs(fast(vy, gy, hi)) * keep, sx = go(x, vx, gx, hi), sv = fast(vx, gx, hi) * (0.4 + 0.6 * keep), n = 0;
      while (gy > 0 && left > (-2 * up) / gy && n++ < 12) { const hop = (-2 * up) / gy; if (hop < 0.02) { up = 0; break; } sx += sv * hop; left -= hop; up *= keep; sv *= 0.4 + 0.6 * keep; }
      if (up === 0 || n >= 12) { X = sx + (sv * (1 - Math.exp(-6 * left))) / 6; Y = floor; VX = sv * Math.exp(-6 * left); VY = 0; } else { X = sx + sv * left; Y = floor + up * left + (gy * left * left) / 2; VX = sv; VY = up + gy * left; }
    }
    const tw = swirl(t);
    if (tw) { const e = ((tw * Math.PI) / 180) * age, c = Math.cos(e), s = Math.sin(e), dx = X - P.ox, dy = Y - P.oy; X = P.ox + dx * c - dy * s; Y = P.oy + dx * s + dy * c; const q = VX; VX = q * c - VY * s; VY = q * s + VY * c; }
    const amp = rough(t);
    if (amp) { const m = amp * (1 - Math.exp(-age * 1.6)), nx = X * scale, ny = Y * scale, nt = t * wild * 0.3 + rnd(i, 9, seed) * 0.4; X += m * (noise(nx, ny, nt) + 0.5 * noise(nx * 2.1 + 7, ny * 2.1, nt * 1.7)); Y += m * (noise(nx + 31, ny + 17, nt) + 0.5 * noise(nx * 2.1, ny * 2.1 + 9, nt * 1.7)); }
    const f = pull(t) / 100;
    if (f) { const u = Math.min(1, age / life), e = Math.min(1, u * u * (3 - 2 * u) * f); X += (px(t) - X) * e; Y += (py(t) - Y) * e; }
    P.x = X; P.y = Y; P.z = Z; P.vx = VX; P.vy = VY; P.vz = vz;
    return life;
  }
  return { at, lifeOf, seed };
}

// Everything to draw at t (seconds): what is in each list is a number a slot.
export const STRIDE = 16, LINE = 12;   // x y size turn, r g b a, r g b (inside) soft, stretch seed cell -; x0 y0 x1 y1, w0 w1, r g b, a0 a1, -
class Batch { constructor() { this.a = new Float32Array(STRIDE * 1024); this.n = 0; } push(...v) { if ((this.n + 1) * v.length > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a.set(v, this.n * v.length); this.n++; } }
const mix = (a, b, k) => a + (b - a) * k;

export function simulate(d, t, len, W, H, points) {
  const out = { main: new Batch(), sub: new Batch(), lines: new Batch(), alive: 0 }, bs = birthsOf(d, len), main = mover(d, W, H, points), now = (k) => valueAt(d[k], Math.max(0, t) * T);
  const hasSub = d.sub && d.sub !== 'none', long = d.life, reach = long + (hasSub ? d.sub_life : 0) + 0.05, a = first(bs, t - reach), b = first(bs, t + 1e-9);
  const ry = (now('camY') * Math.PI) / 180, rx = (now('camX') * Math.PI) / 180, far = 1200, cx = W / 2, cy = H / 2, zoom = now('camZoom') / 100, push = now('camZ'), cr = Math.cos(ry), sr = Math.sin(ry), cp = Math.cos(rx), sp = Math.sin(rx), focus = now('focus'), open = now('aperture') / 100;
  const S = { x: 0, y: 0, k: 1, z: 0, show: true }; let Q = null;
  const see = (x, y, z) => { let X = x - cx, Y = y - cy, Z = z; if (ry) { const q = X * cr + Z * sr; Z = Z * cr - X * sr; X = q; } if (rx) { const q = Y * cp - Z * sp; Z = Y * sp + Z * cp; Y = q; } Z -= push; const w = far + Z; S.show = w > 20; S.k = (far / Math.max(20, w)) * zoom; S.x = cx + X * S.k; S.y = cy + Y * S.k; S.z = Z; };
  const kindOf = (pre) => {
    const g = (k) => d[pre + k], life = gradientTable(g('colour')), across = !pre && d.across !== 'none' ? gradientTable(d.colour2) : null, size = curveTable(g('sizeLife')), fade = curveTable(g('fadeLife')), inner = g('inner') ? gradientTable(g('innerColour')) : null, by = d.colourBy, seed = d.seed | 0;
    return { g, life, across, size, fade, inner, by: pre ? 'life' : by, seed, mid: now(pre + 'size'), op: now(pre + 'opacity') / 100, vary: (g('sizeVary') || 0) / 100, spin: g('spin') || 0, spinVary: (g('spinVary') ?? 100) / 100, face: g('face'), stretch: (g('stretch') || 0) / 100, soft: (g('soft') ?? 20) / 100, twinkle: (g('twinkle') || 0) / 100, cells: d.cells || 1 };
  };
  const at1 = (tab, u, n) => tab[Math.max(0, Math.min(255, (u * 255) | 0)) * 4 + n];
  const C = [0, 0, 0, 0], I = [0, 0, 0];
  const colour = (K, i, u, x, y) => {
    const v = K === Q && d.sub_own === false ? 0 : K.by === 'random' ? rnd(i, 20, K.seed) : K.by === 'order' ? (i % 100) / 100 : u;
    for (let n = 0; n < 4; n++) C[n] = at1(K.life, v, n);
    if (K.across) { const w = d.across === 'x' ? x / W : d.across === 'y' ? y / H : d.across === 'random' ? rnd(i, 21, K.seed) : Math.hypot(x - P.ox, y - P.oy) / Math.max(1, d.acrossSize); for (let n = 0; n < 4; n++) { const q = at1(K.across, w, n); C[n] = d.acrossHow === 'multiply' || n === 3 ? C[n] * q : mix(C[n], q, d.acrossHow === 'half' ? 0.5 : 1); } }
    if (K.inner) for (let n = 0; n < 3; n++) I[n] = at1(K.inner, u, n); else { I[0] = C[0]; I[1] = C[1]; I[2] = C[2]; }
  };
  const put = (batch, K, i, u, age, dim = 1) => {
    see(P.x, P.y, P.z);
    if (!S.show) return;
    const px = P.x, py = P.y; let size = K.mid * (1 - K.vary * rnd(i, 10, K.seed)) * K.size[Math.min(255, (u * 255) | 0)] * S.k, alpha = K.op * K.fade[Math.min(255, (u * 255) | 0)] * dim, soft = K.soft;
    if (K.twinkle) alpha *= 1 - K.twinkle * (0.5 + 0.5 * Math.sin(age * (6 + 14 * rnd(i, 11, K.seed)) + rnd(i, 12, K.seed) * 6.28));
    if (open) { const c = Math.min(400, Math.abs(S.z - focus) * open * 0.12 * S.k); if (c > 0.3) { const big = size + c * 2; alpha *= Math.max(0.02, (size / big) ** 1.5); soft = Math.min(1, soft + (c * 2) / big); size = big; } }
    if (alpha < 0.002 || size < 0.05 || S.x < -size * 3 || S.y < -size * 3 || S.x > W + size * 3 || S.y > H + size * 3) return;
    colour(K, i, u, px, py);
    const v = Math.hypot(P.vx, P.vy), turn = K.face === 'path' ? Math.atan2(P.vy, P.vx) : K.face === 'random' ? rnd(i, 13, K.seed) * 6.2832 + ((K.spin * Math.PI) / 180) * age * mix(1, rnd(i, 14, K.seed) * 2 - 1, K.spinVary) : ((K.spin * Math.PI) / 180) * age;
    batch.push(S.x, S.y, size, turn, C[0], C[1], C[2], alpha * C[3], I[0], I[1], I[2], soft, K.face === 'path' ? 1 + (K.stretch * v) / 200 : 1, rnd(i, 15, K.seed), Math.floor(rnd(i, 16, K.seed) * K.cells), S.z);
  };
  const M = kindOf(''), shutter = Math.min(8, d.motionBlur > 0 ? 6 : 1), open_ = (d.motionBlur || 0) / 100 / 25, from = Math.max(a, b - MOST), trail = d.trail > 0 ? Math.max(2, Math.min(60, Math.round(d.trailPoints || 16))) : 0;
  const near = [], links = d.links > 0;
  const tail = (m, i, b0, K, len, n, wide) => {
    let x1 = 0, y1 = 0, k1 = 0, ok = false; const end = m.lifeOf(i);
    for (let q = 0; q <= n; q++) { const tt = t - (len * q) / n; if (tt < b0) break; if (tt - b0 > end) { ok = false; continue; } m.at(i, b0, tt); see(P.x, P.y, P.z); if (ok && S.show) { const u = Math.min(1, (tt - b0) / end), f = (1 - q / n), g = 1 - (q - 1) / n; colour(K, i, u, P.x, P.y); const al = K.op * K.fade[(u * 255) | 0] * C[3]; out.lines.push(x1, y1, S.x, S.y, wide * k1 * mix(1, g, (d.trailTaper ?? 100) / 100), wide * S.k * mix(1, f, (d.trailTaper ?? 100) / 100), C[0], C[1], C[2], al * g, al * f, 0); } x1 = S.x; y1 = S.y; k1 = S.k; ok = S.show; }
  };
  Q = hasSub ? kindOf('sub_') : null;
  const home = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, kid = hasSub ? mover(d, W, H, null, 'sub_', home) : null;
  for (let i = from; i < b; i++) {
    const b0 = bs[i], life = main.lifeOf(i), age = t - b0;
    if (age <= life) {
      out.alive++;
      if (trail) tail(main, i, b0, M, d.trail, trail, (d.trailWidth / 100) * M.mid * (1 - M.vary * rnd(i, 10, M.seed)));
      if (d.shape !== 'none') for (let s = 0; s < shutter; s++) { const tt = t - (shutter > 1 ? (open_ * s) / (shutter - 1) : 0); if (tt < b0) break; main.at(i, b0, tt); put(out.main, M, i, Math.min(1, (tt - b0) / life), tt - b0, 1 / (shutter > 1 ? shutter * 0.55 : 1)); }
      if (links && near.length < 1600) { main.at(i, b0, t); see(P.x, P.y, P.z); if (S.show) { colour(M, i, age / life, P.x, P.y); near.push([S.x, S.y, C[0], C[1], C[2], M.op * M.fade[Math.min(255, ((age / life) * 255) | 0)] * C[3], S.k]); } }
    }
    if (hasSub && out.sub.n < MOST) {
      const each = Math.max(1, d.sub_count), sl = d.sub_life, trailing = d.sub === 'trail', n0 = trailing ? Math.max(0, Math.ceil((age - sl) * each)) : 0, n1 = trailing ? Math.floor(Math.min(age, life) * each) : each - 1;
      for (let n = n0; n <= n1; n++) {
        const born = trailing ? n / each : d.sub === 'death' ? life : 0, id = (i % 65536) * 4099 + n; if (age < born || age - born > sl) continue;
        const l = kid.lifeOf(id); if (age - born > l) continue;
        main.at(i, b0, b0 + born); home.x = P.x; home.y = P.y; home.z = P.z; home.vx = P.vx; home.vy = P.vy; home.vz = P.vz;
        // Its colours may be its parent's: one of them, all through.
        const was = Q.life; if (d.sub_own === false) Q.life = tint(M, i);
        if (d.sub_trail > 0) tail(kid, id, b0 + born, Q, d.sub_trail, 8, Q.mid * 0.6);
        const u = (age - born) / l; kid.at(id, b0 + born, t); put(out.sub, Q, id, u, age - born);
        Q.life = was;
      }
    }
  }
  if (links) for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const p = near[i], q = near[j], dx = p[0] - q[0], dy = p[1] - q[1], far2 = d.links * d.links * p[6] * p[6]; if (dx > d.links * 3 || dx < -d.links * 3) continue; const r = dx * dx + dy * dy; if (r < far2) { const w = (1 - Math.sqrt(r / far2)) * (d.linkOpacity / 100), lw = d.linkWidth; out.lines.push(p[0], p[1], q[0], q[1], lw * p[6], lw * q[6], (p[2] + q[2]) / 2, (p[3] + q[3]) / 2, (p[4] + q[4]) / 2, p[5] * w, q[5] * w, 0); } }
  // See-through ones go from the back to the front.
  if (d.mode === 'normal' && (d.depth || d.deep)) for (const B of [out.main]) { const n = B.n, order = Array.from({ length: n }, (_v, i) => i).sort((p, q) => B.a[q * STRIDE + 15] - B.a[p * STRIDE + 15]), c = new Float32Array(n * STRIDE); order.forEach((o, i) => c.set(B.a.subarray(o * STRIDE, (o + 1) * STRIDE), i * STRIDE)); B.a = c; }
  return out;
}
// One of the colours of a system, all through: what a burst takes from the one it came from.
const tints = new Map();
function tint(M, i) { const v = ((M.by === 'random' ? rnd(i, 20, M.seed) : M.by === 'order' ? (i % 100) / 100 : 0.5) * 255) | 0, key = v; let t = tints.get(M.life)?.get(key); if (!t) { t = new Float32Array(1024); for (let n = 0; n < 256; n++) t.set(M.life.subarray(v * 4, v * 4 + 4), n * 4); if (tints.size > 20) tints.clear(); if (!tints.has(M.life)) tints.set(M.life, new Map()); tints.get(M.life).set(key, t); } return t; }
