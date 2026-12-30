// What a clip has to show under it, and what is done to its keyframes. Pure.
//
// groupsOf(): [{ id, name, effect?, open, values: [{ id, name, def, holders: [[object, key]] }] }].
// A value's id ('fx:e4/amount', 'clip/opacity') is the same after undo, when
// the objects are new ones. A picked keyframe is `${value id}@${time}`.

import { isAnimated, withValue, removeKey } from '/js/model.js';

const NAMES = { x: 'Position X', y: 'Position Y', scaleX: 'Scale Width', scaleY: 'Scale Height', rotation: 'Rotation', anchorX: 'Anchor X', anchorY: 'Anchor Y', opacity: 'Opacity', gain: 'Level', pan: 'Pan', time: 'Time', path: 'Path', feather: 'Feather', expand: 'Expansion' };
const words = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const moves = (d) => d && !d.hidden && d.moves !== false && !['text', 'gradient', 'curve'].includes(d.type);

export const animated = (v) => v.holders.some(([h, k]) => isAnimated(h[k]));
export function timesOf(values) {
  const out = new Set();
  for (const v of values) for (const [h, k] of v.holders) if (isAnimated(h[k])) for (const e of h[k].k) out.add(e[0]);
  return [...out].sort((a, b) => a - b);
}
// The key of a value at t: [t, value, ease], or undefined.
export const keyAt = (v, t) => { for (const [h, k] of v.holders) { const e = isAnimated(h[k]) && h[k].k.find((x) => x[0] === t); if (e) return e; } return undefined; };

// picture, sound: what the clip has. defOf(kind) an effect's definition, or 'clip:' and a kind of clip.
// wave: it has sound to draw. openOf(group id, whether any of it moves) says if a group is open. size: the project's.
export function groupsOf(clip, { picture, sound, wave, defOf, openOf, size }) {
  const out = [], value = (id, name, holders, def = {}) => ({ id, name, holders, def });
  const put = (g) => { if (g.values.length || g.effect) out.push({ ...g, open: openOf(g.id, g.values.some(animated)) }); };
  // Every value the definitions name, then any other that moves, so none is out of sight.
  const from = (at, holder, params, skip = []) => [
    ...Object.entries(params || {}).filter(([k, d]) => moves(d) && !skip.includes(k) && (!d.when || d.when(holder) || isAnimated(holder[k]))).map(([k, d]) => value(`${at}/${k}`, d.label || words(k), [[holder, k]], d)),
    ...Object.keys(holder).filter((k) => isAnimated(holder[k]) && !moves(params?.[k]) && !skip.includes(k)).map((k) => value(`${at}/${k}`, params?.[k]?.label || words(k), [[holder, k]], { type: 'fixed' })),
  ];
  for (const e of clip.effects) { const def = defOf(e.kind); put({ id: `fx:${e.id}`, name: def?.name || `${e.kind} (missing)`, effect: e, values: from(`fx:${e.id}`, e.params, def?.params) }); }
  const one = (k, def) => value(`clip/${k}`, NAMES[k], [[clip, k]], def), half = (i) => ({ step: 1, show: (v) => v + size[i] / 2, read: (v) => v - size[i] / 2 });
  if (picture) {
    const linked = clip.ext?.uniform !== false && JSON.stringify(clip.scaleX) === JSON.stringify(clip.scaleY);
    put({ id: 'transform', name: 'Transform', values: [one('x', half(0)), one('y', half(1)),
      ...(linked ? [value('clip/scale', 'Scale', [[clip, 'scaleX'], [clip, 'scaleY']], { unit: '%', step: 0.5 })] : [one('scaleX', { unit: '%', step: 0.5 }), one('scaleY', { unit: '%', step: 0.5 })]),
      one('rotation', { unit: '°', step: 0.5 }), one('anchorX', {}), one('anchorY', {}), one('opacity', { unit: '%', min: 0, max: 100 })] });
  }
  if (sound) put({ id: 'sound', name: 'Sound', wave, values: [one('gain', { type: 'level' }), one('pan', { min: -1, max: 1, step: 0.05 })] });
  const own = defOf(`clip:${clip.kind}`);
  put({ id: 'data', name: own?.name || 'Clip', values: from('data', clip.data, own?.params) });
  for (const [i, m] of clip.masks.entries()) put({ id: `mask:${m.id ?? i}`, name: m.name || `Mask ${i + 1}`, values: ['path', 'feather', 'opacity', 'expand'].filter((k) => m[k] !== undefined && (k !== 'path' || isAnimated(m[k]))).map((k) => value(`mask:${m.id ?? i}/${k}`, NAMES[k], [[m, k]], k === 'path' ? { type: 'fixed' } : k === 'opacity' ? { unit: '%', min: 0, max: 100 } : { unit: 'px' })) });
  if (clip.time !== undefined) put({ id: 'time', name: 'Time Remapping', values: [value('clip/time', 'Time', [[clip, 'time']], { type: 'fixed' })] });
  return out;
}

// The rows as drawn: a group's, then its values' while it is open. A closed group's keyframes are all of its values'.
// The waveform is two rows tall: wave 1 and 2.
export const linesOf = (groups) => groups.flatMap((g) => [{ id: g.id, group: g, values: g.open ? [] : g.values }, ...(g.open ? g.values.map((v) => ({ id: v.id, value: v, values: [v] })) : []), ...(g.open && g.wave ? [0, 1].map((n) => ({ id: `wave${n}`, wave: n + 1, values: [] })) : [])]);

export const nameOf = (v, t) => `${v.id}@${t}`;
export const pickedIn = (values, picked) => values.flatMap((v) => timesOf([v]).filter((t) => picked.has(nameOf(v, t))).map((t) => ({ v, t })));

// How picked keyframes can move together: a start that gives back move(d, copy) -> the names they have now.
export function mover(values, picked, length) {
  const list = pickedIn(values, picked), was = new Map();
  for (const { v } of list) for (const [h, k] of v.holders) if (!was.has(h)) was.set(h, new Map());
  for (const { v } of list) for (const [h, k] of v.holders) was.get(h).set(k, h[k]);
  const times = list.map((x) => x.t), lo = Math.min(0, -Math.min(...times)), hi = Math.max(0, length - Math.max(...times));
  return { times, move(d, copy = false) {
    d = Math.round(Math.max(lo, Math.min(hi, d)));
    const names = new Set();
    for (const v of new Set(list.map((x) => x.v))) {
      const mine = new Set(list.filter((x) => x.v === v).map((x) => x.t)), to = new Set([...mine].map((t) => t + d));
      for (const [h, k] of v.holders) {
        const old = was.get(h).get(k);
        if (!isAnimated(old)) continue;
        h[k] = { k: [...old.k.filter((e) => !to.has(e[0]) && (copy || !mine.has(e[0]))), ...old.k.filter((e) => mine.has(e[0])).map((e) => [e[0] + d, e[1], e[2]])].sort((a, b) => a[0] - b[0]) };
      }
      for (const t of to) names.add(nameOf(v, t));
    }
    return names;
  } };
}
export function removeKeys(values, picked) { for (const { v, t } of pickedIn(values, picked)) for (const [h, k] of v.holders) h[k] = removeKey(h[k], t); }
export function easeKeys(values, picked, ease) { for (const { v, t } of pickedIn(values, picked)) for (const [h, k] of v.holders) if (isAnimated(h[k])) h[k] = { k: h[k].k.map((e) => (e[0] === t ? [e[0], e[1], ease] : e)) }; }

// Copied keyframes: what each is of, so they go on another clip's same setting. An effect is found by its kind.
export function copyKeys(groups, picked) {
  const out = [];
  for (const g of groups) for (const v of g.values) for (const { t } of pickedIn([v], picked)) out.push({ id: v.id, kind: g.effect?.kind, key: v.id.split('/')[1], t, k: v.holders.map(([h, k]) => (isAnimated(h[k]) ? structuredClone(h[k].k.find((e) => e[0] === t)) : null)) });
  const first = Math.min(...out.map((x) => x.t));
  return out.map((x) => ({ ...x, t: x.t - first }));
}
// Puts them on at t. Returns the names they have there; none if the clip has no such setting.
export function pasteKeys(groups, copied, t, length) {
  const names = new Set();
  for (const c of copied) {
    const all = groups.flatMap((g) => g.values.map((v) => ({ g, v }))), hit = all.find(({ v }) => v.id === c.id) || (c.kind && all.find(({ g, v }) => g.effect?.kind === c.kind && v.id.split('/')[1] === c.key)), at = t + c.t;
    if (!hit || at < 0 || at > length) continue;
    hit.v.holders.forEach(([h, k], i) => { const e = c.k[i] || c.k[0]; if (!e) return; h[k] = isAnimated(h[k]) ? withValue({ k: h[k].k.filter((x) => x[0] !== at) }, at, structuredClone(e[1]), e[2]) : { k: [[at, structuredClone(e[1]), e[2]]] }; });
    names.add(nameOf(hit.v, at));
  }
  return names;
}
