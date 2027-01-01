// The picture at a time. needed() says which pictures from the media that takes
// and collect() gets them; drawFrame() then draws without waiting for anything.
// The preview, stills and exports all come through here: the preview is the render.

import * as registry from './registry.js';
import { valueAt, clipAt, endOf, mediaOf, sourceTime, compTime, insideOf } from './model.js';
import { secs, TICKS } from './time.js';
import { Gpu } from './gl.js';
import { drawTurned, isMissing, urlOf } from './media.js';

export const BLENDS = [['normal', 'Normal'], ['darken', 'Darken'], ['multiply', 'Multiply'], ['color-burn', 'Color Burn'], ['lighten', 'Lighten'], ['screen', 'Screen'], ['color-dodge', 'Color Dodge'], ['lighter', 'Add'],
  ['overlay', 'Overlay'], ['soft-light', 'Soft Light'], ['hard-light', 'Hard Light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Luminosity']];
export const FROM_MEDIA = new Set(['video', 'image']);
let gpu = null;
const card = () => { if (!gpu || gpu.lost) gpu = new Gpu(); return gpu; };
const failed = new Set();
const once = (key, err) => { if (!failed.has(key)) { failed.add(key); console.error(`${key}:`, err); } };

// An effect with canvas(picture, { params, clip, time, p, full, scale, edge }) works on
// the clip's picture itself, before the graphics card's, and gives one back (or none: as it was).
export const activeEffects = (clip) => clip.effects.filter((e) => e.on && registry.effects.has(e.kind)).map((e) => ({ e, def: registry.effects.get(e.kind) }));
// Everything drawn on a track at t: { clip, from?, progress?, trans? }.
export function layerAt(track, t) {
  const clip = clipAt(track, t);
  if (clip?.transIn && t < clip.at + clip.transIn.length) {
    const from = track.clips.find((c) => endOf(c) === clip.at) || null;
    return { clip, from, trans: clip.transIn, progress: (t - clip.at) / clip.transIn.length };
  }
  if (clip?.transOut && t >= endOf(clip) - clip.transOut.length && !track.clips.some((c) => c.at === endOf(clip) && c.transIn)) {
    return { clip: null, from: clip, trans: clip.transOut, progress: (t - (endOf(clip) - clip.transOut.length)) / clip.transOut.length };
  }
  return clip ? { clip } : null;
}
const visible = (p) => p.tracks.filter((t) => t.kind === 'picture' && !t.hidden && (!p.tracks.some((x) => x.kind === 'picture' && x.solo) || t.solo));

// [{ key, clip, media, sec, offset }] for the time t.
export function needed(p, t) {
  const out = [];
  for (const track of visible(p)) {
    const layer = layerAt(track, t);
    for (const clip of layer ? [layer.clip, layer.from] : []) {
      if (clip?.comp) { out.push(...needed(insideOf(p, clip), compTime(clip, t))); continue; }
      const media = clip && FROM_MEDIA.has(clip.kind) && mediaOf(p, clip);
      if (!media || isMissing(media) || !urlOf(media)) continue;
      const sec = media.kind === 'image' ? 0 : Math.max(0, secs(Math.min(sourceTime(clip, t), Math.max(0, media.length - 1))));
      out.push({ key: `${clip.id}:0`, clip, media, sec, offset: 0 });
      if (media.kind === 'video' && activeEffects(clip).some(({ def }) => def.frames)) for (const offset of [-1, 1]) out.push({ key: `${clip.id}:${offset}`, clip, media, sec, offset });
    }
  }
  return out;
}
export async function collect(p, t, pictures) {
  const frames = new Map(), list = needed(p, t);
  pictures.hold?.(list.map((n) => n.clip.id));
  await Promise.all(list.map(async (n) => {
    try { const got = await pictures.get(n.clip.id, n.media, n.sec, n.offset); if (got) frames.set(n.key, got); } catch (err) { once(`No picture from ${n.media.name}`, err); }
  }));
  return frames;
}

export function sizeOf(p, clip, time = 0) {
  if (clip.comp) return clip.comp.size;
  const m = mediaOf(p, clip);
  if (FROM_MEDIA.has(clip.kind)) return [m?.width || p.size[0], m?.height || p.size[1]];
  const def = registry.clipKinds.get(clip.kind);
  try { return def ? def.size(clip, time, p) : p.size; } catch (err) { once(`The size of ${clip.kind}`, err); return p.size; }
}
// The clip another moves with, on the same timeline; never itself, nor in a circle.
export function parentOf(p, clip) {
  if (!clip.parent) return null;
  const find = (id) => { for (const t of p.tracks) for (const c of t.clips) if (c.id === id) return c; return null; }, first = find(clip.parent.id);
  for (let c = first, n = 0; c; c = c.parent ? find(c.parent.id) : null) if (c === clip || ++n > 60) return null;
  return first;
}
// From the space a clip's own settings are in to the project's: all that its parents do.
export function spaceOf(p, clip, time) {
  const up = parentOf(p, clip);
  return up ? matrixOf(p, up, clip.at + time - up.at).multiply(new DOMMatrix(clip.parent.m)) : new DOMMatrix();
}
// Makes a clip move with another from now on (null: with none), staying where it is at time.
export function setParent(p, clip, to, time) {
  const m = matrixOf(p, clip, time), had = clip.parent, back = () => { if (had) clip.parent = had; else delete clip.parent; return false; };
  delete clip.parent;
  if (!to) { if (had) bake(p, clip, m, time); return true; }
  // Its own settings stay as they are: what is between them and the parent makes up the rest.
  const k = matrixOf(p, to, clip.at + time - to.at).inverse().multiply(had ? m.multiply(matrixOf(p, clip, time).inverse()) : new DOMMatrix()), list = [k.a, k.b, k.c, k.d, k.e, k.f];
  if (!list.every(Number.isFinite)) return back();
  clip.parent = { id: to.id, m: list };
  return parentOf(p, clip) ? true : back();
}
// A clip's settings moved, turned and sized so that it stands as m has it at time, its movement kept.
function bake(p, clip, m, time) {
  const [w, h] = sizeOf(p, clip, time), v = (k) => valueAt(clip[k], time), at = m.transformPoint(new DOMPoint(w / 2 + v('anchorX'), h / 2 + v('anchorY'))), by = (k, d) => { clip[k] = Array.isArray(clip[k]?.k) ? { k: clip[k].k.map(([t, x, e]) => [t, x + d, e]) } : clip[k] + d; }, times = (k, f) => { clip[k] = Array.isArray(clip[k]?.k) ? { k: clip[k].k.map(([t, x, e]) => [t, x * f, e]) } : clip[k] * f; };
  by('x', at.x - p.size[0] / 2 - v('x')); by('y', at.y - p.size[1] / 2 - v('y')); by('rotation', (Math.atan2(m.b, m.a) * 180) / Math.PI - v('rotation'));
  if (v('scaleX')) times('scaleX', (Math.hypot(m.a, m.b) * 100) / v('scaleX')); if (v('scaleY')) times('scaleY', ((m.a * m.d - m.b * m.c) / Math.hypot(m.a, m.b) * 100) / v('scaleY'));
}
// From the clip's own pixels to the project's.
export function matrixOf(p, clip, time) {
  const v = (k) => valueAt(clip[k], time), [w, h] = sizeOf(p, clip, time);
  return (clip.parent ? spaceOf(p, clip, time) : new DOMMatrix()).translate(p.size[0] / 2 + v('x'), p.size[1] / 2 + v('y')).rotate(v('rotation')).scale(v('scaleX') / 100, v('scaleY') / 100).translate(-(w / 2 + v('anchorX')), -(h / 2 + v('anchorY')));
}
const canvases = [];
const canvas = (w, h) => {
  const c = canvases.pop() || new OffscreenCanvas(1, 1);
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return c;
};
const done = (...list) => { for (const c of list) if (c && canvases.length < 8) canvases.push(c); };

// A mask's outline: path is [[x, y, inX, inY, outX, outY]] in the clip's pixels.
export function maskPath(points) {
  const p = new Path2D();
  points.forEach((a, i) => {
    const b = points[(i || points.length) - 1];
    if (!i) p.moveTo(a[0], a[1]); else p.bezierCurveTo(b[4], b[5], a[2], a[3], a[0], a[1]);
  });
  if (points.length > 1) { const a = points[0], b = points.at(-1); p.bezierCurveTo(b[4], b[5], a[2], a[3], a[0], a[1]); }
  p.closePath();
  return p;
}
function applyMasks(c, clip, time, sx, sy, edge = 0) {
  const masks = clip.masks.filter((m) => m.mode !== 'none');
  if (!masks.length) return;
  const alpha = canvas(c.width, c.height), g = alpha.getContext('2d');
  if (masks[0].mode === 'subtract') g.fillRect(0, 0, c.width, c.height);
  for (const m of masks) {
    const shape = canvas(c.width, c.height), s = shape.getContext('2d'), feather = valueAt(m.feather, time) * sx, grow = valueAt(m.expand, time);
    s.setTransform(sx, 0, 0, sy, edge, edge);
    const path = maskPath(valueAt(m.path, time));
    s.fill(path);
    if (grow) { s.globalCompositeOperation = grow > 0 ? 'source-over' : 'destination-out'; s.lineWidth = Math.abs(grow) * 2; s.lineJoin = 'round'; s.stroke(path); s.globalCompositeOperation = 'source-over'; }
    if (m.invert) { s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = 'source-out'; s.fillRect(0, 0, c.width, c.height); }
    g.globalAlpha = valueAt(m.opacity, time) / 100;
    g.filter = feather > 0 ? `blur(${feather / 2}px)` : 'none';
    g.globalCompositeOperation = m.mode === 'subtract' ? 'destination-out' : m.mode === 'intersect' ? 'destination-in' : 'source-over';
    g.drawImage(shape, 0, 0);
    done(shape);
  }
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(alpha, 0, 0);
  x.globalCompositeOperation = 'source-over';
  done(alpha);
}

// A clip's own picture, w by h, before its effects.
function paint(p, clip, time, got, w, h, full, frames, edge = 0) {
  const c = canvas(w + edge * 2, h + edge * 2), ctx = c.getContext('2d');
  if (clip.comp) drawFrame(ctx, insideOf(p, clip), compTime(clip, clip.at + time), frames, { scale: w / full[0], clear: true });
  else if (FROM_MEDIA.has(clip.kind)) {
    if (got) drawTurned(ctx, got, w, h);
    else if (!mediaOf(p, clip) || isMissing(mediaOf(p, clip))) { ctx.fillStyle = '#5a1f1f'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.font = `${h / 14}px "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.fillText('Missing media', w / 2, h / 2, w * 0.9); }
  } else {
    const def = registry.clipKinds.get(clip.kind);
    if (def) { ctx.translate(edge, edge); ctx.scale(w / full[0], h / full[1]); try { def.draw(ctx, clip, time, p); } catch (err) { once(`Drawing ${clip.kind}`, err); } }
  }
  applyMasks(c, clip, time, w / full[0], h / full[1], edge);
  return c;
}

// What an adjustment clip covers: the frame drawn so far, as its own picture.
function under(ctx, p, clip, time, m, w, h, full) {
  const c = canvas(w, h), g = c.getContext('2d'), s = ctx.canvas.width / p.size[0];
  g.setTransform(new DOMMatrix().scale(w / full[0], h / full[1]).multiply(m.inverse()).scale(1 / s));
  g.drawImage(ctx.canvas, 0, 0);
  applyMasks(c, clip, time, w / full[0], h / full[1]);
  return c;
}
// What an effect puts behind its clip in the preview only: a tile, repeated in the project's pixels.
function backdrop(ctx, p, list, full, m, scale) {
  for (const { def, params } of list) {
    let tile = null;
    try { tile = def.backdrop?.(params); } catch (err) { once(`The backdrop of ${def.name}`, err); }
    if (!tile) continue;
    ctx.save();
    ctx.setTransform(new DOMMatrix().scale(scale).multiply(m));
    ctx.beginPath(); ctx.rect(0, 0, full[0], full[1]); ctx.clip();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat');
    ctx.fillRect(0, 0, p.size[0], p.size[1]);
    ctx.restore();
  }
}
// The clips others are cut out by: they aren't drawn themselves.
const mattes = (p) => new Set(p.tracks.flatMap((t) => t.clips).filter((c) => c.matte).map((c) => c.matte.id));
const BRIGHT = new Set(['luma', 'luma-inverted']);
// A clip shown only where its matte is (or is bright, or isn't).
function drawMatted(ctx, p, clip, t, frames, scale, preview) {
  const by = p.tracks.flatMap((x) => x.clips).find((c) => c.id === clip.matte.id);
  if (!by || by === clip) return drawClip(ctx, p, { ...clip, matte: undefined }, t, frames, scale, preview);
  const W = ctx.canvas.width, H = ctx.canvas.height, a = canvas(W, H), b = canvas(W, H), g = a.getContext('2d'), h = b.getContext('2d'), { mode } = clip.matte, on = by.at <= t && t < endOf(by);
  if (BRIGHT.has(mode)) { h.fillStyle = '#000'; h.fillRect(0, 0, W, H); }
  if (on) drawClip(h, p, { ...by, matte: undefined, blend: 'normal' }, t, frames, scale, false);
  if (clip.kind === 'adjustment') g.drawImage(ctx.canvas, 0, 0);
  drawClip(g, p, { ...clip, matte: undefined, blend: 'normal' }, t, frames, scale, false);
  let cut = b, c = null;
  if (BRIGHT.has(mode)) { c = canvas(W, H); try { c.getContext('2d').drawImage(card().run({ now: b }, [{ def: LUMA, params: {} }], W, H, { scale: 1, time: 0, room: [0, 0] }), 0, 0); cut = c; } catch (err) { once('Track matte', err); } }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = /inverted/.test(mode) ? 'destination-out' : 'destination-in'; g.drawImage(cut, 0, 0); g.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = clip.blend === 'normal' ? 'source-over' : clip.blend; ctx.drawImage(a, 0, 0); ctx.restore();
  done(a, b, c);
  return undefined;
}
const LUMA = { name: 'Matte', kind: 'matte-luma', params: {}, passes: ['vec4 effect(vec2 uv) { vec4 c = texture(u_src, uv); return vec4(1.0) * dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); }'] };
// How many pictures a moving clip's blur is made of.
const SMEAR = 16;
function drawClip(ctx, p, clip, t, frames, scale, preview) {
  if (clip.matte) { drawMatted(ctx, p, clip, t, frames, scale, preview); return; }
  const time = t - clip.at, full = sizeOf(p, clip, time), opacity = Math.max(0, Math.min(1, valueAt(clip.opacity, time) / 100));
  if (opacity <= 0 || !full[0] || !full[1]) return;
  const list = activeEffects(clip).map(({ e, def }) => ({ def, params: Object.fromEntries(Object.keys(def.params || {}).map((n) => [n, valueAt(e.params[n] ?? def.params[n].value, time)])) })), m = matrixOf(p, clip, time);
  // Worked on at the size it is shown at, never above its own (type and shapes may be).
  const shown = Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)) * scale;
  const k = FROM_MEDIA.has(clip.kind) ? Math.min(1, scale) : Math.min(4, Math.max(0.05, shown), 8192 / Math.max(...full));
  const w = Math.max(1, Math.round(full[0] * k)), h = Math.max(1, Math.round(full[1] * k));
  // Room round the picture for what spreads past its edges (a shadow, a glow).
  const own_ = registry.clipKinds.get(clip.kind)?.spread?.(clip, time, p) || 0, room = Math.min(1200, Math.max(0, own_, ...list.map(({ def, params }) => def.spread?.(params, full, clip, time) || 0))), edge = Math.ceil(room * k);
  const inRoom = (c) => { if (!edge) return c; const big = canvas(w + edge * 2, h + edge * 2); big.getContext('2d').drawImage(c, edge, edge); done(c); return big; };
  const own = clip.kind === 'adjustment' ? under(ctx, p, clip, time, m, w, h, full) : null;
  const made = { now: own_ ? paint(p, clip, time, null, w, h, full, frames, edge) : inRoom(own || paint(p, clip, time, frames.get(`${clip.id}:0`), w, h, full, frames)) };
  for (const { def, params } of list) if (def.canvas) { try { const out = def.canvas(made.now, { params, clip, time, p, full, scale: k, edge }); if (out && out !== made.now) { const c = canvas(out.width, out.height); c.getContext('2d').drawImage(out, 0, 0); done(made.now); made.now = c; } } catch (err) { once(`${def.name} on ${clip.name || clip.id}`, err); } }
  const onCard = list.filter(({ def }) => def.passes?.length || def.pre);
  if (own && !list.length) { done(...Object.values(made)); return; }
  let image = made.now;
  if (preview) backdrop(ctx, p, list, full, m, scale);
  if (onCard.length) {
    for (const [name, o] of [['before', -1], ['after', 1]]) if (frames.has(`${clip.id}:${o}`)) made[name] = inRoom(paint(p, clip, time, frames.get(`${clip.id}:${o}`), w, h, full));
    try {
      image = card().run(made, onCard, w + edge * 2, h + edge * 2, { scale: k, time: secs(time), room: [edge / (w + edge * 2), edge / (h + edge * 2)] });
    } catch (err) { once(`Effects on ${clip.name || clip.id}`, err); image = made.now; }
  }
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = opacity;
  ctx.globalCompositeOperation = clip.blend === 'normal' ? 'source-over' : clip.blend;
  const smear = clip.motionBlur && !own ? smeared(ctx, p, clip, t, scale, image, full, edge / w, edge / h) : null;
  if (smear) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(smear, 0, 0); ctx.restore(); done(...Object.values(made)); return; }
  ctx.setTransform(new DOMMatrix().scale(scale).multiply(m));
  const mx = (edge / w) * full[0], my = (edge / h) * full[1];
  ctx.drawImage(image, -mx, -my, full[0] + mx * 2, full[1] + my * 2);
  ctx.restore();
  done(...Object.values(made));
}

// A clip that moves while the shutter is open (half the frame, as film; the
// clip's own angle when it says one), or null when it is still.
let mixing = null;
function smeared(ctx, p, clip, t, scale, image, full, ex, ey) {
  const open = (TICKS * p.rate[1]) / p.rate[0] * (Number(clip.motionBlur) > 1 ? Number(clip.motionBlur) : 180) / 360, at = (i) => new DOMMatrix().scale(scale).multiply(matrixOf(p, clip, t - clip.at + open * ((i + 0.5) / SMEAR - 0.5))), list = Array.from({ length: SMEAR }, (_v, i) => at(i)), a = list[0], z = list.at(-1);
  const far = Math.max(...[[0, 0], [full[0], 0], [0, full[1]], full].map(([x, y]) => Math.hypot(a.a * x + a.c * y + a.e - z.a * x - z.c * y - z.e, a.b * x + a.d * y + a.f - z.b * x - z.d * y - z.f)));
  if (far < 0.7) return null;
  const W = ctx.canvas.width, H = ctx.canvas.height;
  // Kept finer than 8 bits: sixteen faint pictures added up would band.
  if (!mixing || mixing.width !== W || mixing.height !== H) { mixing = new OffscreenCanvas(W, H); mixing.getContext('2d', { colorType: 'float16' }); }
  const g = mixing.getContext('2d'), mx = ex * full[0], my = ey * full[1], n = far < 6 ? 6 : SMEAR;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 / n; g.imageSmoothingQuality = 'medium';
  for (let i = 0; i < n; i++) { g.setTransform(n === SMEAR ? list[i] : list[Math.round((i * (SMEAR - 1)) / (n - 1))]); g.drawImage(image, -mx, -my, full[0] + mx * 2, full[1] + my * 2); }
  return mixing;
}
// Draws the project at t on ctx, scale times its size. clear: leaves out the
// background, for exports with transparency. preview: with what only the preview
// shows, such as Chroma Key's patterns; an export never asks for it.
export function drawFrame(ctx, p, t, frames, { scale = 1, clear = false, preview = false } = {}) {
  const W = Math.round(p.size[0] * scale), H = Math.round(p.size[1] * scale);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, W, H);
  if (!clear) { ctx.fillStyle = p.background; ctx.fillRect(0, 0, W, H); }
  const cut = mattes(p);
  for (const track of visible(p).reverse()) {
    const layer = layerAt(track, t);
    if (!layer || (cut.size && cut.has((layer.clip || layer.from).id))) continue;
    if (!layer.trans) { drawClip(ctx, p, layer.clip, t, frames, scale, preview); continue; }
    const def = registry.transitions.get(layer.trans.kind);
    if (!def) { if (layer.clip || layer.from) drawClip(ctx, p, layer.clip || layer.from, t, frames, scale, preview); continue; }
    const a = canvas(W, H), b = canvas(W, H);
    if (layer.from) drawClip(a.getContext('2d'), p, layer.from, t, frames, scale, preview);
    if (layer.clip) drawClip(b.getContext('2d'), p, layer.clip, t, frames, scale, preview);
    try { ctx.drawImage(card().transition(def, a, b, Math.max(0, Math.min(1, layer.progress)), layer.trans.params, W, H), 0, 0); } catch (err) { once(`The ${def.name} transition`, err); ctx.drawImage(layer.clip ? b : a, 0, 0); }
    done(a, b);
  }
}
// The project's picture at t on a canvas of its own.
export async function frameCanvas(p, t, pictures, opts = {}) {
  const frames = await collect(p, t, pictures), s = opts.scale || 1, c = new OffscreenCanvas(Math.round(p.size[0] * s), Math.round(p.size[1] * s));
  drawFrame(c.getContext('2d'), p, t, frames, opts);
  return c;
}
export const waitReady = async (p) => { for (const fn of registry.readyHooks.values()) await fn(p); };
