// The Graph Editor's sums: what a clip has that moves, and its curves. Pure.

import { eachValue, isAnimated, valueAt, handlesOf } from '/js/model.js';

const NAMES = { x: 'Position X', y: 'Position Y', scaleX: 'Scale Width', scaleY: 'Scale Height', rotation: 'Rotation', anchorX: 'Anchor X', anchorY: 'Anchor Y', opacity: 'Opacity', gain: 'Level', pan: 'Pan', time: 'Time', path: 'Mask Path', feather: 'Mask Feather', expand: 'Mask Expansion' };
const words = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
// [{ id, name, holder, key, clip, plain }]: plain, a number; else the curve is how far it has got.
export function moving(clip, defOf) {
  const out = [], from = new Map(clip.effects.map((e) => [e.params, e]));
  eachValue(clip, (holder, key) => {
    if (!isAnimated(holder[key])) return;
    const e = from.get(holder), def = e ? defOf(e.kind) : holder === clip.data ? defOf(`clip:${clip.kind}`) : null, label = def?.params?.[key]?.label;
    out.push({ id: `${clip.id}/${e ? e.id : clip.masks.includes(holder) ? holder.id : holder === clip.data ? 'data' : ''}/${key}`, name: e ? `${def?.name || e.kind}: ${label || words(key)}` : label || NAMES[key] || words(key), holder, key, clip, plain: holder[key].k.every((k) => typeof k[1] === 'number') });
  });
  return out;
}
// The height of a curve at t (from the clip's start), and of its key i.
export const heightAt = (v, t) => { if (v.plain) return valueAt(v.holder[v.key], t); const { k } = v.holder[v.key], i = k.findLastIndex((e) => e[0] <= t); return i < 0 ? 0 : i >= k.length - 1 ? k.length - 1 : i + valueAt({ k: [[0, 0, k[i][2]], [k[i + 1][0] - k[i][0], 1, 'linear']] }, t - k[i][0]); };
export const keyHeight = (v, i) => (v.plain ? v.holder[v.key].k[i][1] : i);
// The two handles of the stretch after key i: [[t, height], [t, height]], or null for a hold.
export function handles(v, i) {
  const { k } = v.holder[v.key], h = i < k.length - 1 && handlesOf(k[i][2]);
  if (!h) return null;
  const t = k[i][0], dt = k[i + 1][0] - t, a = keyHeight(v, i), d = keyHeight(v, i + 1) - a;
  return [[t + h[0] * dt, a + h[1] * d], [t + h[2] * dt, a + h[3] * d]];
}
// Moves handle n (0 leaving, 1 arriving) of the stretch after key i. mirror: the
// handle on the key's other side turns to stay in line.
export function moveHandle(v, i, n, t, height, mirror = true) {
  const { k } = v.holder[v.key], h = [...handlesOf(k[i][2])], dt = k[i + 1][0] - k[i][0], a = keyHeight(v, i), d = keyHeight(v, i + 1) - a, r = (x) => Math.round(x * 1e4) / 1e4;
  h[n * 2] = r(Math.max(0, Math.min(1, (t - k[i][0]) / dt)));
  if (Math.abs(d) > 1e-9) h[n * 2 + 1] = r(Math.max(-20, Math.min(20, (height - a) / d)));
  const next = k.map((e, j) => (j === i ? [e[0], e[1], h] : e)), at = n ? i + 1 : i, other = n ? i + 1 : i - 1, o = mirror && other >= 0 && other < k.length - 1 && handlesOf(k[other][2]);
  if (o && Math.abs(d) > 1e-9) {
    const slope = n ? ((1 - h[3]) * d) / Math.max(1e-6, (1 - h[2]) * dt) : (h[1] * d) / Math.max(1e-6, h[0] * dt), odt = k[other + 1][0] - k[other][0], od = keyHeight(v, other + 1) - keyHeight(v, other), q = [...o];
    if (Math.abs(od) > 1e-9) { if (n) q[1] = r((slope * q[0] * odt) / od); else q[3] = r(1 - (slope * (1 - q[2]) * odt) / od); next[other] = [k[other][0], k[other][1], q]; }
  }
  void at;
  v.holder[v.key] = { k: next };
}
// Key i to another time and value; it can't pass its neighbours. Returns its time.
export function moveKey(v, i, t, height) {
  const { k } = v.holder[v.key], lo = i ? k[i - 1][0] + 1 : -Infinity, hi = i < k.length - 1 ? k[i + 1][0] - 1 : Infinity, at = Math.round(Math.max(lo, Math.min(hi, t)));
  v.holder[v.key] = { k: k.map((e, j) => (j === i ? [at, v.plain && height !== null ? height : e[1], e[2]] : e)) };
  return at;
}
export const setEase = (v, i, ease) => { v.holder[v.key] = { k: v.holder[v.key].k.map((e, j) => (j === i ? [e[0], e[1], ease] : e)) }; };
// Ready-made eases beyond the usual, by their handles.
export const CURVES = [['Soft', [0.33, 0, 0.2, 1]], ['Strong', [0.8, 0, 0.2, 1]], ['Late', [0.7, 0, 0.84, 0]], ['Early', [0.16, 1, 0.3, 1]], ['Past and Back', [0.34, 1.56, 0.64, 1]], ['Wind Up', [0.36, 0, 0.66, -0.56]], ['Wind Up and Past', [0.68, -0.6, 0.32, 1.6]]];
