// Shapes and the layers that are only colour: their kinds of clip, the drawing
// tools (Q) and their settings.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { valueAt } from '/js/model.js';
import { control } from '/js/controls.js';
import { addMade } from '/js/apply.js';
import { toScreen, cssVar } from '/js/stage.js';

const SHAPES = [['rect', 'Rectangle', '<rect x="4.5" y="6" width="15" height="12"/>'], ['ellipse', 'Ellipse', '<ellipse cx="12" cy="12" rx="8" ry="6.5"/>'], ['polygon', 'Polygon', '<path d="M12 4l7.6 5.5-2.9 9H7.3l-2.9-9z"/>'], ['star', 'Star', '<path d="M12 3.5l2.5 5.6 6 .6-4.5 4 1.3 6-5.3-3.1-5.3 3.1 1.3-6-4.5-4 6-.6z"/>'], ['line', 'Line', '<path d="M4.5 19.5l15-15"/>']];
const defaults = { shape: 'rect', w: 400, h: 300, fill: '#ed3533', fillOn: true, stroke: '#ffffff', strokeWidth: 0, radius: 0, points: 5, inner: 45, up: false, drawFrom: 0, drawTo: 100 };
const at = (d, k, t, or = defaults) => valueAt(d[k] ?? or[k], t);
function path(d, t) {
  const p = new Path2D(), v = (k) => at(d, k, t), w = Math.max(1, v('w')), h = Math.max(1, v('h')), o = v('strokeWidth') / 2, shape = v('shape');
  if (shape === 'ellipse') p.ellipse(o + w / 2, o + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === 'line') { p.moveTo(o, v('up') ? o + h : o); p.lineTo(o + w, v('up') ? o : o + h); }
  else if (shape === 'polygon' || shape === 'star') { const n = Math.max(3, Math.round(v('points'))), star = shape === 'star', m = star ? n * 2 : n; for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2 - Math.PI / 2, r = star && i % 2 ? v('inner') / 100 : 1; p[i ? 'lineTo' : 'moveTo'](o + w / 2 + (Math.cos(a) * r * w) / 2, o + h / 2 + (Math.sin(a) * r * h) / 2); } p.closePath(); }
  else p.roundRect(o, o, w, h, Math.min(v('radius'), w / 2, h / 2));
  return p;
}
// How long the outline is, to draw part of it.
function around(d, t) {
  const v = (k) => at(d, k, t), w = Math.max(1, v('w')), h = Math.max(1, v('h')), shape = v('shape');
  if (shape === 'line') return Math.hypot(w, h);
  if (shape === 'ellipse') { const q = ((w - h) / (w + h)) ** 2; return (Math.PI * (w + h) * (1 + (3 * q) / (10 + Math.sqrt(4 - 3 * q)))) / 2; }
  if (shape === 'rect') { const r = Math.min(v('radius'), w / 2, h / 2); return 2 * (w + h) - 8 * r + 2 * Math.PI * r; }
  const n = Math.max(3, Math.round(v('points'))), star = shape === 'star', m = star ? n * 2 : n, pt = (i) => { const a = (i / m) * Math.PI * 2 - Math.PI / 2, r = star && i % 2 ? v('inner') / 100 : 1; return [(Math.cos(a) * r * w) / 2, (Math.sin(a) * r * h) / 2]; };
  let s = 0; for (let i = 0; i < m; i++) { const [a, b] = pt(i), [x, y] = pt((i + 1) % m); s += Math.hypot(x - a, y - b); } return s;
}
const full = { size: (_c, _t, p) => p.size };
export function activate(api) {
  api.clips.add({
    kind: 'shape', name: 'Shape', defaults,
    size: (c, t) => { const s = at(c.data, 'strokeWidth', t); return [Math.max(1, at(c.data, 'w', t)) + s, Math.max(1, at(c.data, 'h', t)) + s]; },
    draw(ctx, c, t) { const d = c.data, p = path(d, t), s = at(d, 'strokeWidth', t); ctx.lineJoin = 'miter'; ctx.lineCap = 'round'; if (at(d, 'fillOn', t) && at(d, 'shape', t) !== 'line') { ctx.fillStyle = at(d, 'fill', t); ctx.fill(p); } if (s > 0) { ctx.strokeStyle = at(d, 'stroke', t); ctx.lineWidth = s; const a = at(d, 'drawFrom', t) / 100, b = at(d, 'drawTo', t) / 100; if (b - a < 0.9999) { if (b <= a) return; const l = around(d, t); ctx.setLineDash([(b - a) * l, l * 2]); ctx.lineDashOffset = -a * l; } ctx.stroke(p); ctx.setLineDash([]); } },
  });
  api.clips.add({ kind: 'solid', name: 'Solid', defaults: { color: '#ed3533' }, ...full, draw(ctx, c, t, p) { ctx.fillStyle = at(c.data, 'color', t, { color: '#000000' }); ctx.fillRect(0, 0, ...p.size); } });
  api.clips.add({
    kind: 'gradient', name: 'Gradient', defaults: { from: '#1b2a4a', to: '#ed3533', angle: 45, radial: false }, ...full,
    draw(ctx, c, t, p) { const [w, h] = p.size, v = (k) => at(c.data, k, t, { from: '#000000', to: '#ffffff', angle: 0, radial: false }), a = (v('angle') * Math.PI) / 180, r = (Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a))) / 2, g = v('radial') ? ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2) : ctx.createLinearGradient(w / 2 - Math.cos(a) * r, h / 2 - Math.sin(a) * r, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); g.addColorStop(0, v('from')); g.addColorStop(1, v('to')); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); },
  });
  // Drawn by render.js: what is beneath it, with its effects.
  api.clips.add({ kind: 'adjustment', name: 'Adjustment Layer', track: 'Effects', defaults: {}, ...full, draw() {} });
  for (const [kind, label, key] of [['solid', '&Solid', 'CmdOrCtrl+Y'], ['gradient', '&Gradient'], ['adjustment', '&Adjustment Layer', 'CmdOrCtrl+Alt+Y']]) api.commands.add(`clip.new-${kind}`, () => addMade(kind), { label, menu: 'Clip/&New', accelerator: key });

  let from = null, to = null;
  const box = (shape) => { let w = to.x - from.x, h = to.y - from.y; if (to.shift) { if (shape === 'line') { const a = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(w, h); w = Math.cos(a) * l; h = Math.sin(a) * l; } else { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; } } return to.alt ? { x: from.x - w, y: from.y - h, w: w * 2, h: h * 2 } : { x: from.x, y: from.y, w, h }; };
  for (const [shape, name, icon] of SHAPES) api.tools.add({
    id: `shape-${shape}`, name, shortcut: 'Q', order: 31, slot: 'shapes', cursor: 'crosshair', icon, description: `Draws ${{ rect: 'a rectangle, with rounded corners if you like', ellipse: 'an ellipse, or a circle with Shift', polygon: 'a polygon of 3 to 24 sides', star: 'a star of 3 to 24 points', line: 'a straight line; Shift keeps it to 45° steps' }[shape]}. Drag in the preview; Alt draws from the middle.`,
    stage: {
      down(e) { from = to = e; }, move(e) { to = e; },
      up() {
        const b = from && box(shape), line = shape === 'line';
        from = null;
        if (!b || Math.hypot(b.w, b.h) < 4) return;
        const [W, H] = ed.project.size, w = Math.round(Math.abs(b.w)), h = Math.round(Math.abs(b.h));
        addMade('shape', { shape, w: Math.max(1, w), h: Math.max(1, h), ...(line && { strokeWidth: 8, up: b.w * b.h < 0 }) }, { name, x: Math.round(b.x + b.w / 2 - W / 2), y: Math.round(b.y + b.h / 2 - H / 2) }, `New ${name}`);
      },
    },
    draw(g, v) { if (!from) return; const b = box(shape), [x, y] = toScreen(Math.min(b.x, b.x + b.w), Math.min(b.y, b.y + b.h)); g.translate(x, y); g.scale(v.zoom, v.zoom); g.strokeStyle = cssVar('--accent', '#2f8cff'); g.lineWidth = 1.5 / v.zoom; g.stroke(path({ shape, w: Math.abs(b.w), h: Math.abs(b.h), up: b.w * b.h < 0 }, 0)); },
  });
  const section = (id, kinds, title, fields) => { let rows = []; api.properties.add({
    id, title, order: 11, when: (clips) => clips.length > 0 && clips.every((c) => kinds.includes(c.kind)),
    mount(b) { rows = fields.map(([key, o, when]) => { const r = control({ ...o, holders: () => selectedClips().filter((c) => kinds.includes(c.kind)).map((c) => [c.data, key, c]) }); b.append(r.el); return { r, when }; }); },
    render(clips) { for (const { r, when } of rows) { r.el.hidden = !!when && !when(clips[0].data); r.render(); } },
  }); };
  section('shape', ['shape'], 'Shape', [
    ['shape', { label: 'Shape', type: 'choice', options: SHAPES.map(([v, t]) => [v, t]), moves: false, value: 'rect' }], ['w', { label: 'Width', min: 1, max: 8192, slider: false, value: 400 }], ['h', { label: 'Height', min: 1, max: 8192, slider: false, value: 300 }],
    ['fillOn', { label: 'Fill', type: 'check', moves: false, value: true }, (d) => d.shape !== 'line'], ['fill', { label: 'Fill Colour', type: 'color', value: '#ed3533' }, (d) => d.fillOn && d.shape !== 'line'], ['strokeWidth', { label: 'Outline', unit: 'px', min: 0, max: 200, value: 0 }], ['stroke', { label: 'Outline Colour', type: 'color', value: '#ffffff' }], ['drawFrom', { label: 'Outline From', unit: '%', min: 0, max: 100, value: 0 }, (d) => d.strokeWidth !== 0], ['drawTo', { label: 'Outline To', unit: '%', min: 0, max: 100, value: 100, tip: 'With keyframes, the outline draws itself' }, (d) => d.strokeWidth !== 0],
    ['radius', { label: 'Corners', unit: 'px', min: 0, max: 500, value: 0 }, (d) => d.shape === 'rect'], ['points', { label: 'Points', min: 3, max: 24, value: 5 }, (d) => ['polygon', 'star'].includes(d.shape)], ['inner', { label: 'Inner Size', unit: '%', min: 5, max: 100, value: 45 }, (d) => d.shape === 'star'],
  ]);
  section('solid', ['solid'], 'Solid', [['color', { label: 'Colour', type: 'color', value: '#ed3533' }]]);
  section('gradient', ['gradient'], 'Gradient', [['from', { label: 'Start', type: 'color', value: '#1b2a4a' }], ['to', { label: 'End', type: 'color', value: '#ed3533' }], ['angle', { label: 'Angle', unit: '°', min: 0, max: 360, value: 45 }, (d) => !d.radial], ['radial', { label: 'Radial', type: 'check', moves: false, value: false }]]);
}
void changed; void checkpoint;
