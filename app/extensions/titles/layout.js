// How a title keeps its shape. Pure. A title is a pre-comp with ext.title =
// { name, length, fits }, and what is in it says how it behaves:
//   ext.part   its own name within the title, which copies keep
//   ext.hold   text: { side: left|right|middle, at, max?, move? }: that side stays
//              where it is however long the wording is, never wider than max;
//              move across|up runs it through the whole length instead
//   ext.hug    a shape: { id: the part it goes round, pad, left, start?, least?, middle? }
//   ext.tone   { setting: name }: one swatch changes all that share a name. line is
//              a drawing's own colour
//   ext.still  its times stay when the title is made longer or shorter
import { eachValue, isAnimated } from '/js/model.js';

const LEAST = 705600000;
export const partsOf = (clip) => clip.comp.tracks.flatMap((t) => t.clips);
export const textsOf = (clip) => partsOf(clip).filter((c) => c.kind === 'text');
const near = (a, b) => Math.abs(a - b) < 0.01;

// The end of it keeps to the end: what happens in the second half moves with it.
export function lengthen(clip, to) {
  const t = clip.ext.title, was = t.length, now = Math.max(LEAST, to), d = now - was;
  if (!d) return false;
  for (const c of partsOf(clip)) {
    if (c.ext.still) continue;
    if (c.at > was / 2) { c.at = Math.max(0, c.at + d); continue; }
    const from = was / 2 - c.at;
    eachValue(c, (o, k) => { if (!isAnimated(o[k])) return; let last = -1; o[k] = { k: o[k].k.map(([at, v, e]) => { const n = Math.max(last + 1, Math.round(at > from ? at + d : at)); last = n; return [n, v, e]; }) }; });
    c.length = Math.max(1, c.length + d);
  }
  t.length = now;
  return true;
}
// measure(clip) gives a text's [width, height, the room round the letters].
export function settle(clip, measure) {
  let made = false;
  const put = (o, k, v) => { if (typeof o[k] === 'object' || !near(o[k] ?? NaN, v)) { o[k] = v; made = true; } };
  const t = clip.ext.title, wide = new Map(), [W, H] = clip.comp.size;
  if (t.fits !== false && !clip.in && clip.speed === 1 && !clip.time && clip.length !== t.length) made = lengthen(clip, clip.length) || made;
  for (const c of partsOf(clip)) {
    const h = c.ext.hold; if (c.kind !== 'text' || !h) continue;
    const [w, tall, pad] = measure(c);
    let k = isAnimated(c.scaleX) ? 1 : c.scaleX / 100;
    if (h.max && !isAnimated(c.scaleX)) { k = Math.min(1, h.max / Math.max(1, w - pad * 2)); put(c, 'scaleX', k * 100); put(c, 'scaleY', k * 100); }
    wide.set(c.ext.part, (w - pad * 2) * k);
    if (h.move) { const [key, far] = h.move === 'up' ? ['y', (H + tall * k) / 2] : ['x', (W + w * k) / 2], v = { k: [[0, far, 'linear'], [c.length, -far, 'linear']] }; if (JSON.stringify(c[key]) !== JSON.stringify(v)) { c[key] = v; made = true; } continue; }
    if (isAnimated(c.x)) continue;
    // Moved by hand: it is held from there.
    if (h.x !== undefined && !near(h.x, c.x)) h.at += c.x - h.x;
    put(c, 'x', h.side === 'middle' ? h.at : h.side === 'right' ? h.at - (w / 2 - pad) * k : h.at + (w / 2 - pad) * k); h.x = c.x;
  }
  for (const c of partsOf(clip)) {
    const g = c.ext.hug, w = g && wide.get(g.id); if (w === undefined || c.kind !== 'shape') continue;
    const width = Math.max(g.least || 1, g.middle ? w + g.pad * 2 : (g.start ?? g.pad) + w + g.pad);
    put(c.data, 'w', width); if (!g.middle) { put(c, 'x', g.left); put(c, 'anchorX', -width / 2); }
  }
  return made;
}
// The colours a title has: name -> [[object, key]].
export function tonesOf(clip) {
  const out = new Map();
  for (const c of partsOf(clip)) for (const [key, name] of Object.entries(c.ext.tone || {})) {
    const list = key === 'line' ? (c.data.items || []).map((i) => [i, i.stroke ? 'stroke' : 'fill']) : [[c.data, key]];
    out.set(name, [...(out.get(name) || []), ...list]);
  }
  return new Map([...out].sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b)));
}
const ORDER = ['main', 'text', 'dark', 'second', 'back'];
export const toneName = (n) => ({ main: 'Accent', text: 'Text', dark: 'Headline', second: 'Second Text', back: 'Background' })[n] || n;
// Titles of the user's own: text holds its side, and each colour used gets a name.
export function prepare(clip, measure) {
  const names = new Map();
  for (const c of partsOf(clip)) {
    c.ext.part ||= c.id;
    if (c.kind === 'text' && !c.ext.hold && !isAnimated(c.x)) { const [w, , pad] = measure(c), side = { left: 'left', right: 'right' }[c.data.align] || 'middle', k = isAnimated(c.scaleX) ? 1 : c.scaleX / 100, half = (w / 2 - pad) * k; c.ext.hold = { side, at: side === 'left' ? c.x - half : side === 'right' ? c.x + half : c.x, x: c.x }; }
    if (c.ext.tone) continue;
    const tone = {};
    for (const key of c.kind === 'text' ? ['color', ...(c.data.box ? ['boxColor'] : [])] : c.kind === 'shape' ? (c.data.shape === 'line' || !c.data.fillOn ? ['stroke'] : ['fill']) : c.kind === 'solid' ? ['color'] : []) { const v = c.data[key]; if (typeof v !== 'string') continue; if (!names.has(v)) names.set(v, `Colour ${names.size + 1}`); tone[key] = names.get(v); }
    if (Object.keys(tone).length) c.ext.tone = tone;
  }
}
