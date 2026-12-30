// Drawings: SVG artwork as clips the app draws itself (kind 'drawing'), one for
// each layer. data: { box, items } as svg.js reads them, and Trim.

import { ed, changed, checkpoint, selectedClips, select } from '/js/editor.js';
import { newClip, nextId, placeClip, addTrack, valueAt, findClip, mediaOf } from '/js/model.js';
import { snapFrame, TICKS } from '/js/time.js';
import { control } from '/js/controls.js';
import { setParent } from '/js/render.js';
import { urlOf } from '/js/media.js';
import { flash } from '/js/app.js';
import { readSVG } from './svg.js';
import { pieces, bound, bentPath } from './bent.js';

const START = { start: 0, end: 100, shift: 0, fills: true }, paths = new Map(), lens = new WeakMap();
function pathOf(d) { let p = paths.get(d); if (!p) { p = new Path2D(d); paths.set(d, p); if (paths.size > 6000) paths.delete(paths.keys().next().value); } return p; }
const measure = document.createElementNS('http://www.w3.org/2000/svg', 'path');
// The longest of a path's pieces: a dash as long as it covers any of them.
function lengthOf(it) { let l = lens.get(it); if (l === undefined) { l = 0; for (const s of it.d.match(/[Mm][^Mm]*/g)?.length > 1 && !/m/.test(it.d.slice(1)) ? it.d.match(/M[^M]*/g) : [it.d]) { measure.setAttribute('d', s); l = Math.max(l, measure.getTotalLength()); } lens.set(it, l); } return l; }
function paint(ctx, v) { const g = v.kind === 'linear' ? ctx.createLinearGradient(...v.p) : ctx.createRadialGradient(...v.p); for (const [u, c] of v.stops) g.addColorStop(u, c); return g; }
function put(ctx, it, v, stroke) {
  const p = it.path || pathOf(it.d); if (typeof v === 'string') { ctx[stroke ? 'strokeStyle' : 'fillStyle'] = v; if (stroke) ctx.stroke(p); else ctx.fill(p, it.rule || 'nonzero'); return; }
  // A stroke's gradient is taken as it lies; a fill's through its own matrix.
  if (stroke) { const m = new DOMMatrix(v.m), a = m.transformPoint(new DOMPoint(v.p[0], v.p[1])), b = m.transformPoint(new DOMPoint(...(v.kind === 'linear' ? v.p.slice(2, 4) : v.p.slice(3, 5)))), q = v.kind === 'linear' ? [a.x, a.y, b.x, b.y] : [a.x, a.y, 0, b.x, b.y, v.p[5] * Math.hypot(m.a, m.b)]; ctx.strokeStyle = paint(ctx, { ...v, p: q }); ctx.stroke(p); return; }
  const m = new DOMMatrix(v.m), q = new Path2D(), inv = m.inverse(); if (!Number.isFinite(inv.a)) return; q.addPath(p, inv); ctx.save(); ctx.transform(...v.m); ctx.fillStyle = paint(ctx, v); ctx.fill(q, it.rule || 'nonzero'); ctx.restore();
}
export function drawItems(ctx, d, t) {
  const v = (k) => valueAt(d[k] ?? START[k], t), a = v('start') / 100, b = v('end') / 100, cut = a > 0 || b < 1, base = ctx.globalAlpha, on = !cut ? 1 : v('fills') ? Math.max(0, Math.min(1, (b - a - 0.6) / 0.4)) : 1;
  for (const it of d.items) {
    ctx.save(); ctx.transform(...it.m); if (it.fill && on > 0) { ctx.globalAlpha = base * it.alpha * on; put(ctx, it, it.fill, false); }
    const line = it.stroke || (cut && on < 1 && typeof it.fill === 'string' ? it.fill : null);
    if (line && (!cut || b > a)) { ctx.globalAlpha = base * it.alpha * (it.stroke ? 1 : 1 - on); ctx.lineWidth = it.stroke ? it.width : 2 / Math.max(0.01, Math.hypot(it.m[0], it.m[1])); ctx.lineCap = it.cap || 'butt'; ctx.lineJoin = it.join || 'miter'; ctx.miterLimit = 4; if (cut) { const l = lengthOf(it); ctx.setLineDash([l * (b - a), l * (1 - b + a) + 0.01]); ctx.lineDashOffset = -l * (a + v('shift') / 100); } else if (it.dash) { ctx.setLineDash(it.dash); ctx.lineDashOffset = -v('shift'); } put(ctx, it, line, true); }
    ctx.restore();
  }
}
// Puts an SVG on the timeline at `at`: its layers' clips, and the null they hang on. o: { at, length, x, y, scale (percent; else it fits), layers: false for one clip, name }.
export function addDrawing(text, o = {}) {
  const p = ed.project, got = readSVG(text), [W, H] = got.size; if (!got.layers.length) throw new Error('There is nothing in it that can be drawn.');
  const all = o.layers === false ? [{ name: o.name || 'Drawing', box: got.layers.reduce((b, l) => { const x = Math.min(b[0], l.box[0]), y = Math.min(b[1], l.box[1]); return [x, y, Math.max(b[0] + b[2], l.box[0] + l.box[2]) - x, Math.max(b[1] + b[3], l.box[1] + l.box[3]) - y]; }, [...got.layers[0].box]), pivot: null, items: got.layers.flatMap((l) => l.items) }] : got.layers;
  checkpoint('Drawing'); const at = snapFrame(o.at ?? ed.t, p.rate), length = o.length || 5 * TICKS, k = o.scale ? o.scale / 100 : Math.min(1, p.size[0] / W, p.size[1] / H), X = o.x || 0, Y = o.y || 0, put_ = (c) => { placeClip(p, addTrack(p, 'picture'), c); return c; };
  const clips = all.map((l) => { const [x, y, w, h] = l.box, pv = l.pivot || [x + w / 2, y + h / 2]; return put_(newClip({ id: nextId(p, 'c'), kind: 'drawing', name: l.name, at, length, x: X + (pv[0] - W / 2) * k, y: Y + (pv[1] - H / 2) * k, anchorX: pv[0] - x - w / 2, anchorY: pv[1] - y - h / 2, scaleX: k * 100, scaleY: k * 100, data: { box: l.box, items: l.items } })); });
  let hub = null; if (clips.length > 1) { hub = put_(newClip({ id: nextId(p, 'c'), kind: 'null', name: o.name || 'Drawing', at, length, x: X, y: Y })); for (const c of clips) setParent(p, c, hub, 0); }
  select(hub ? [hub.id] : clips.map((c) => c.id)); changed('doc'); if (got.left.length) flash(`Left out: ${got.left.join(', ')}`); return { clips, hub, left: got.left };
}
const boned = new WeakMap(), test = new OffscreenCanvas(1, 1).getContext('2d');
// The drawing with a skeleton in it: M moves each bone from rest. Its own pixels, on ctx.
function skin(ctx, clip, t, { bones, M, put: move, hard }) {
  const { items, box } = clip.data, key = JSON.stringify(bones); let had = boned.get(items);
  if (had?.key !== key) {
    const ops = items.map((it) => pieces(it, box, Math.max(box[2], box[3]) / 40)), shapes = items.map((it) => { const q = new Path2D(); q.addPath(pathOf(it.d), new DOMMatrix([1, 0, 0, 1, -box[0], -box[1]]).multiply(new DOMMatrix(it.m))); return q; }), mid = ops.map((l) => { const e = l.filter(Boolean).map((o) => o.slice(-2)), X = e.map((q) => q[0]), Y = e.map((q) => q[1]); return [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2]; });
    had = { key, ops, of: bound(items, bones, (it, x, y) => { const k = items.indexOf(it); test.lineWidth = it.stroke ? it.width * Math.hypot(it.m[0], it.m[1]) : 1; return (!!it.fill && test.isPointInPath(shapes[k], x, y, it.rule || 'nonzero')) || (!!it.stroke && test.isPointInStroke(shapes[k], x, y)); }, (_it, k) => mid[k]) }; boned.set(items, had);
  }
  const bent = items.map((it, k) => { const of = had.of[k], [c, s, x, y] = M[of[0]], lie = (v) => (v && typeof v === 'object' ? { ...v, m: ((q) => [q.a, q.b, q.c, q.d, q.e, q.f])(new DOMMatrix([c, s, -s, c, x, y]).multiply(new DOMMatrix([1, 0, 0, 1, -box[0], -box[1]])).multiply(new DOMMatrix(it.m)).multiply(new DOMMatrix(v.m))) } : v); return { ...it, m: [1, 0, 0, 1, 0, 0], path: bentPath(had.ops[k], of, bones, M, move, hard), fill: lie(it.fill), stroke: lie(it.stroke), width: it.width * Math.hypot(it.m[0], it.m[1]) }; });
  drawItems(ctx, { ...clip.data, items: bent }, t);
}
export function activate(api) {
  api.clips.add({ kind: 'drawing', name: 'Drawing', made: true, defaults: { box: [0, 0, 100, 100], items: [], ...START }, size: (c) => [c.data.box[2], c.data.box[3]], skin, draw(ctx, c, t) { ctx.translate(-c.data.box[0], -c.data.box[1]); drawItems(ctx, c.data, t); } });
  const mine = () => selectedClips().filter((c) => c.kind === 'drawing'), rows = [];
  api.properties.add({
    id: 'drawing', title: 'Trim', order: 11, when: (l) => l.some((c) => c.kind === 'drawing'), applied: () => mine().some((c) => ['start', 'end', 'shift'].some((k) => c.data[k] !== undefined && c.data[k] !== START[k])), clear: () => { for (const c of mine()) for (const k of Object.keys(START)) delete c.data[k]; },
    mount(b) { rows.length = 0; for (const [k, o] of [['start', { label: 'Start', unit: '%', min: 0, max: 100, step: 0.5 }], ['end', { label: 'End', unit: '%', min: 0, max: 100, step: 0.5 }], ['shift', { label: 'Offset', unit: '%', min: -400, max: 400 }], ['fills', { label: 'Fill Comes On', type: 'check', moves: false, tip: 'As the line is nearly round' }]]) { const r = control({ ...o, value: START[k], holders: () => mine().map((c) => [c.data, k, c]) }); rows.push(r); b.append(r.el); } },
    render() { for (const r of rows) r.render(); },
  });
  const isSvg = (m) => /\.svg$/i.test(m?.name || ''), menu = 'E&xtensions/Dra&wings', svgClip = () => selectedClips().find((c) => c.kind === 'image' && isSvg(mediaOf(ed.project, c)));
  api.commands.add('drawings.open', async () => { for (const f of (await window.bridge.media.choose()) || []) if (/\.svg$/i.test(f.name || f.path || '')) addDrawing(await (await fetch(f.url)).text(), { name: (f.name || 'Drawing').replace(/\.svg$/i, '') }); else flash('Only SVG files can be opened as layers'); }, { label: '&SVG as Layers…', menu, dialog: true });
  api.commands.add('drawings.break', async () => { const c = svgClip(), m = mediaOf(ed.project, c), text = await (await fetch(urlOf(m))).text(), t = 0; addDrawing(text, { at: c.at, length: c.length, x: valueAt(c.x, t), y: valueAt(c.y, t), scale: valueAt(c.scaleX, t), name: c.name }); const f = findClip(ed.project, c.id); f.track.hidden = f.track.clips.length === 1 ? true : f.track.hidden; if (!f.track.hidden) c.opacity = 0; changed('doc'); }, { label: '&Break SVG Clip into Layers', menu, enabled: () => !!svgClip() });
  api.agent.tool({
    name: 'draw_svg', kind: 'edit', description: 'Draws SVG markup as clips, sharp at any size: one for each top-level group (named by its id), all hanging on a null, so each can be moved, turned, keyframed (edit_clips), posed (pose_bones, pose_pins) or trimmed (data: { start, end } in percent, with keys). A circle with an id starting "pivot" inside a group sets the point it turns about and isn\'t drawn. Text, pictures, clipping, masks and filters are left out. layers: false makes one clip of it all. scale is in percent; without it the drawing fits the frame.',
    input_schema: { type: 'object', properties: { svg: { type: 'string' }, at: { type: 'number', description: 'Seconds' }, length: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, scale: { type: 'number' }, layers: { type: 'boolean' }, name: { type: 'string' } }, required: ['svg'] },
    run(i) { const r = addDrawing(i.svg, { ...i, at: i.at === undefined ? undefined : Math.round(i.at * TICKS), length: i.length && Math.round(i.length * TICKS) }); return { clips: r.clips.map((c) => ({ id: c.id, name: c.name, size: c.data.box.slice(2) })), null: r.hub?.id || null, left_out: r.left }; },
  });

}
