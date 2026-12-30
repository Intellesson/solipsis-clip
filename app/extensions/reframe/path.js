// Where the picture should look, from where the faces are. Pure.
import { fewer, smooth } from '/ext/tracking/flow.js';
// faces: as facesIn gives them; times: the clip's frames; half: how far the
// middle may go either way. -> [[time, x, y]] of the middle, eased and thinned.
export function lookAt(faces, times, [w, h], [hw, hh], calm = 0.7) {
  let last = null; const raw = times.map((t) => { const now = faces.filter((f) => t >= f.from && t <= f.to).map((f) => f.k.findLast((k) => k[0] <= t)?.[1] || f.k[0][1]); if (now.length) { const size = now.reduce((s, b) => s + b[2], 0); last = [now.reduce((s, b) => s + (b[0] + b[2] / 2) * b[2], 0) / size, now.reduce((s, b) => s + (b[1] + b[3] / 2) * b[2], 0) / size]; } return last; });
  const first = raw.find(Boolean); if (!first) return null; const full = raw.map((q) => q || first);
  // It stays put until the face has moved a good way.
  let x = full[0][0], y = full[0][1]; const held = full.map(([a, b]) => { if (Math.abs(a - x) > w * 0.05) x += (a - x) - Math.sign(a - x) * w * 0.05; if (Math.abs(b - y) > h * 0.08) y += (b - y) - Math.sign(b - y) * h * 0.08; return [x, y]; });
  const n = calm * 30, lim = (v, half, all) => (half * 2 >= all ? all / 2 : Math.max(half, Math.min(all - half, v))), sx = smooth(held.map((q) => lim(q[0], hw, w)), n), sy = smooth(held.map((q) => lim(q[1], hh, h)), n);
  return { x: fewer(times.map((t, i) => [t, sx[i]]), w * 0.002), y: fewer(times.map((t, i) => [t, sy[i]]), h * 0.002) };
}
