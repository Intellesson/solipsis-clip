// The preview: the frame at the playhead, drawn by render.js as an export draws
// it, with the tools' handles and the extensions' overlays on a sheet above it.

import * as registry from './registry.js';
import { ed, changed, checkpoint, settle, onChange, selectedClips, select } from './editor.js';
import { collect, needed, drawFrame, matrixOf, spaceOf, sizeOf, layerAt } from './render.js';
import { Pictures } from './media.js';
import { insideOf, sourceTime, valueAt, withValue } from './model.js';
import { tick, round, coming } from './player.js';
import { timecode, fpsOf, TICKS } from './time.js';
import { currentTool } from './toolbar.js';
import { clipTime } from './controls.js';

const stage = document.getElementById('stage'), pic = document.getElementById('picture'), over = document.getElementById('overlay');
const ctx = pic.getContext('2d'), ink = over.getContext('2d');
export const pictures = new Pictures(8);
let dirty = true, drawing = false, picking = null, shown = 0, late = 0, rounds = 0;

// ---------- where the picture is on screen ----------
export function view() {
  const [w, h] = ed.project.size, W = stage.clientWidth, H = stage.clientHeight, fit = Math.max(0.01, Math.min((W - 40) / w, (H - 40) / h)), z = ed.view.zoom || fit;
  return { zoom: z, fit, x: W / 2 + ed.view.x - (w * z) / 2, y: H / 2 + ed.view.y - (h * z) / 2, W, H };
}
export const toProject = (e) => { const r = stage.getBoundingClientRect(), v = view(); return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom }; };
export const toScreen = (x, y) => { const v = view(); return [v.x + x * v.zoom, v.y + y * v.zoom]; };
export function zoomBy(k, at = null) {
  const v = view(), z = Math.max(0.03, Math.min(16, v.zoom * k)), [w, h] = ed.project.size, [px, py] = at || [v.W / 2, v.H / 2];
  const X = (px - v.x) / v.zoom, Y = (py - v.y) / v.zoom;
  Object.assign(ed.view, { zoom: z, x: px - X * z + (w * z) / 2 - v.W / 2, y: py - Y * z + (h * z) / 2 - v.H / 2 });
  changed('view');
}
export function fit(zoom = 0) { Object.assign(ed.view, { zoom, x: 0, y: 0 }); changed('view'); }
// The clip under a point of the project, the one in front.
export function hit(x, y) {
  for (const track of ed.project.tracks.filter((t) => t.kind === 'picture' && !t.hidden && !t.locked)) {
    const clip = layerAt(track, ed.t)?.clip;
    if (!clip) continue;
    const p = inClip(clip, x, y), [w, h] = sizeOf(ed.project, clip, clipTime(clip));
    if (p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h) return clip;
  }
  return null;
}
// How far a drag of dx, dy over the picture is in what a clip's own position is in.
export const within = (clip, dx, dy) => { const q = spaceOf(ed.project, clip, clipTime(clip)).inverse(); return clip.parent ? [q.a * dx + q.c * dy, q.b * dx + q.d * dy] : [dx, dy]; };
export const inClip = (clip, x, y) => new DOMPoint(x, y).matrixTransform(matrixOf(ed.project, clip, clipTime(clip)).inverse());
export const outOf = (clip, x, y) => new DOMPoint(x, y).matrixTransform(matrixOf(ed.project, clip, clipTime(clip)));

// ---------- drawing ----------
async function draw() {
  drawing = true; dirty = false;
  try {
    if (rounds !== round()) { rounds = round(); pictures.turn(); }
    const p = ed.project, t = ed.t, scale = 1 / ed.quality, w = Math.round(p.size[0] * scale), h = Math.round(p.size[1] * scale);
    const frames = await collect(p, t, pictures);
    if (p !== ed.project && !ed.playing) { dirty = true; return; }
    if (pic.width !== w || pic.height !== h) { pic.width = w; pic.height = h; }
    drawFrame(ctx, p, t, frames, { scale, preview: true });
    shown++;
    if (ed.playing) { comingUp(p, t); const to = coming(); if (to && to.left < TICKS * 0.7) for (const n of needed(p, to.t)) if (!n.offset) pictures.ready(n.clip.id, n.media, n.sec).catch(() => {}); }
  } catch (err) { console.error('The preview could not be drawn:', err); } finally { drawing = false; }
}
// A clip that starts soon has its first picture got ready, so a cut doesn't stop for it.
function comingUp(p, t, ahead = TICKS * 0.7) {
  for (const track of p.tracks) for (const c of track.clips) {
    if (c.comp) { if (c.at < t + ahead && c.at + c.length > t) comingUp(insideOf(p, c), sourceTime(c, t), ahead * (c.time === undefined ? c.speed : 1)); continue; }
    if (c.at <= t || c.at > t + ahead || pictures.has(c.id)) continue;
    for (const n of needed(p, c.at)) if (n.clip === c && !n.offset) pictures.get(c.id, n.media, n.sec).catch(() => {});
  }
}
export const redraw = () => { dirty = true; };
function place() {
  const v = view(), [w, h] = ed.project.size;
  Object.assign(pic.style, { left: `${v.x}px`, top: `${v.y}px`, width: `${w * v.zoom}px`, height: `${h * v.zoom}px`, imageRendering: v.zoom >= 3 ? 'pixelated' : 'auto' });
}
export const cssVar = (n, or) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || or;
function drawOver() {
  const v = view(), d = devicePixelRatio, W = Math.round(v.W * d), H = Math.round(v.H * d);
  if (over.width !== W || over.height !== H) { over.width = W; over.height = H; }
  ink.setTransform(d, 0, 0, d, 0, 0);
  ink.clearRect(0, 0, v.W, v.H);
  const info = { ...v, project: ed.project, t: ed.t, toScreen };
  for (const [id, fn] of registry.overlays.entries()) { ink.save(); try { fn(ink, info); } catch (err) { console.error(`${id}:`, err); } ink.restore(); }
  if (ed.playing) return;
  const accent = cssVar('--accent', '#2f8cff');
  for (const clip of selectedClips()) {
    if (ed.t < clip.at || ed.t >= clip.at + clip.length || !ed.project.tracks.some((t) => t.kind === 'picture' && t.clips.includes(clip))) continue;
    outline(clip, accent);
  }
  drawGrips(accent);
  ink.save();
  try { currentTool()?.draw?.(ink, info); } catch (err) { console.error(err); }
  ink.restore();
}
export function corners(clip) {
  const [w, h] = sizeOf(ed.project, clip, clipTime(clip));
  return [[0, 0], [w / 2, 0], [w, 0], [w, h / 2], [w, h], [w / 2, h], [0, h], [0, h / 2]].map(([x, y]) => { const p = outOf(clip, x, y); return toScreen(p.x, p.y); });
}
function outline(clip, accent) {
  const c = corners(clip);
  ink.strokeStyle = accent; ink.lineWidth = 1;
  ink.beginPath(); [0, 2, 4, 6].forEach((i, n) => ink[n ? 'lineTo' : 'moveTo'](...c[i])); ink.closePath(); ink.stroke();
  if (currentTool()?.handles) for (const [x, y] of c) { ink.fillStyle = '#fff'; ink.fillRect(x - 3.5, y - 3.5, 7, 7); ink.strokeRect(x - 3.5, y - 3.5, 7, 7); }
}

// Points on the picture that belong to a selected clip, there to be dragged
// while the Selection tool is in hand: api.stage.handles, and an effect's points
// ([['x', 'y', 'Name']], in hundredths of the picture).
function gripsOf(clip) {
  const out = [], t = clipTime(clip);
  if (ed.t < clip.at || ed.t >= clip.at + clip.length) return out;
  for (const [id, fn] of registry.handles.entries()) { try { for (const h of fn(clip, t) || []) out.push(h); } catch (err) { console.error(`${id}:`, err); } }
  const e = clip.effects.find((q) => q.id === ed.effect) || clip.effects.find((q) => registry.effects.get(q.kind)?.points), def = e?.on && registry.effects.get(e.kind);
  if (def?.points) {
    const [w, h] = sizeOf(ed.project, clip, t), v = (k) => valueAt(e.params[k] ?? def.params[k].value, t);
    for (const [x, y, name] of def.points) out.push({ x: (v(x) * w) / 100, y: (v(y) * h) / 100, name, label: `${def.name} ${name}`, set(px, py) { for (const [k, q] of [[x, (px / w) * 100], [y, (py / h) * 100]]) e.params[k] = withValue(e.params[k] ?? def.params[k].value, t, Math.round(q * 100) / 100); } });
  }
  return out;
}
const grips = () => (currentTool()?.handles && !ed.playing ? selectedClips().flatMap((clip) => gripsOf(clip).map((h) => { const p = outOf(clip, h.x, h.y); return { ...h, clip, at: toScreen(p.x, p.y) }; })) : []);
export const gripAt = (sx, sy) => grips().reverse().find((h) => h.set && Math.hypot(h.at[0] - sx, h.at[1] - sy) < 11) || null;
function drawGrips(accent) {
  for (const h of grips()) {
    const [x, y] = h.at; ink.lineWidth = 3;
    for (const c of ['#0009', h.color || accent]) {
      ink.strokeStyle = c; ink.beginPath();
      if (h.to) { const p = outOf(h.clip, ...h.to); ink.moveTo(x, y); ink.lineTo(...toScreen(p.x, p.y)); }
      if (h.set) { ink.moveTo(x + 6, y); ink.arc(x, y, 6, 0, 7); if (h.shape !== 'dot') { ink.moveTo(x - 11, y); ink.lineTo(x - 3, y); ink.moveTo(x + 3, y); ink.lineTo(x + 11, y); ink.moveTo(x, y - 11); ink.lineTo(x, y - 3); ink.moveTo(x, y + 3); ink.lineTo(x, y + 11); } }
      ink.stroke(); ink.lineWidth = 1.5;
    }
  }
}

// ---------- the loop ----------
let last = '', rate = { at: 0, n: 0 };
function loop() {
  requestAnimationFrame(loop);
  if (ed.playing) {
    const was = ed.t;
    if (tick() !== was) { changed('time'); if (drawing) late++; dirty = true; }
  }
  if (dirty && !drawing) draw();
  const now = timecode(ed.t, ed.project.rate);
  if (now !== last) { last = now; const f = document.getElementById('time-now'); if (document.activeElement !== f) f.value = now; }
}
onChange((k) => {
  if (k.has('play') && !ed.playing) pictures.unready();
  if (['doc', 'open', 'style', 'media', 'quality'].some((x) => k.has(x)) || (k.has('time') && !ed.playing)) dirty = true;
  if (k.has('view') || k.has('open') || k.has('inside') || k.has('doc')) { place(); document.getElementById('zoom-now').textContent = `${Math.round(view().zoom * 100)}%`; }
  drawOver();
});
export const stats = () => ({ shown, late });

// ---------- the pointer ----------
const eventOf = (e) => { const p = toProject(e), r = stage.getBoundingClientRect(); return { ...p, sx: e.clientX - r.left, sy: e.clientY - r.top, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, button: e.button, clip: () => hit(p.x, p.y), clicks: e.detail, event: e }; };
function bindPointer() {
  let hand = null, panning = null;
  const call = (name, e) => { try { return (hand || currentTool())?.stage?.[name]?.(e); } catch (err) { console.error(err); return undefined; } };
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#notice')) return;
    document.activeElement?.blur?.();
    if (picking) { const p = toProject(e); picking.done(p); return; }
    stage.setPointerCapture(e.pointerId);
    if (e.button === 1 || space) { panning = { x: e.clientX - ed.view.x, y: e.clientY - ed.view.y }; const v = view(); ed.view.zoom ||= v.zoom; return; }
    if (e.button) return;
    const at = eventOf(e), g = gripAt(at.sx, at.sy);
    if (g) { ed.effect = g.effect || ed.effect; hand = { stage: { move(m) { const p = inClip(g.clip, m.x, m.y); checkpoint(`Move ${g.label || g.name}`, 'grip'); g.set(p.x, p.y, m); changed('doc'); }, up() { settle(); } } }; return; }
    hand = currentTool();
    call('down', at);
    drawOver();
  });
  stage.addEventListener('pointermove', (e) => {
    if (panning) { ed.view.x = e.clientX - panning.x; ed.view.y = e.clientY - panning.y; changed('view'); return; }
    const m = eventOf(e), c = hand ? call('move', m) : gripAt(m.sx, m.sy) ? 'move' : call('hover', m);
    if (!hand) stage.style.cursor = picking ? 'crosshair' : space ? 'grab' : typeof c === 'string' ? c : currentTool()?.cursor || 'default';
    if (hand) drawOver();
  });
  const up = (e) => { if (panning) { panning = null; return; } if (hand) { call('up', eventOf(e)); hand = null; drawOver(); } };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('dblclick', (e) => call('double', eventOf(e)));
  stage.addEventListener('wheel', (e) => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomBy(Math.exp(-e.deltaY * 0.0015), [e.clientX - r.left, e.clientY - r.top]); }, { passive: false });
}
// Space moves the view while it is held and dragged; tapped, it plays (app.js).
let space = false;
export const holdSpace = (on) => { space = on; stage.style.cursor = on ? 'grab' : ''; };

// The colour under the next click. clip: read from its own picture, before any
// effect (a screen already keyed out has no colour left to pick).
export function pickColour(clip = null) {
  picking?.done(null);
  return new Promise((resolve) => {
    const end = (v) => { picking = null; stage.style.cursor = ''; window.removeEventListener('keydown', esc, true); resolve(v); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(null); } };
    window.addEventListener('keydown', esc, true);
    stage.style.cursor = 'crosshair';
    picking = {
      async done(p) {
        if (!p) { end(null); return; }
        const plain = structuredClone(ed.project);
        if (clip) for (const t of plain.tracks) { t.clips = t.clips.filter((c) => c.id === clip.id); for (const c of t.clips) { c.effects = []; c.masks = []; c.opacity = 100; c.blend = 'normal'; delete c.transIn; delete c.transOut; } }
        const c = new OffscreenCanvas(plain.size[0], plain.size[1]), g = c.getContext('2d', { willReadFrequently: true });
        drawFrame(g, plain, ed.t, await collect(plain, ed.t, pictures));
        const x = Math.max(0, Math.min(c.width - 5, Math.round(p.x) - 2)), y = Math.max(0, Math.min(c.height - 5, Math.round(p.y) - 2)), d = g.getImageData(x, y, 5, 5).data, s = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k] / 25;
        end(`#${s.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`);
      },
    };
  });
}

export function bindStage() {
  bindPointer();
  new ResizeObserver(() => { place(); drawOver(); document.getElementById('zoom-now').textContent = `${Math.round(view().zoom * 100)}%`; }).observe(stage);
  place();
  loop();
}
export { select };
