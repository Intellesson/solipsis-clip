// Masks: the Pen (G) draws and changes them on the selected clip; their
// settings are in Properties. A mask's path is in the clip's own pixels.

import { ed, changed, checkpoint, select, selectedClips } from '/js/editor.js';
import { valueAt, withValue, nextId, trackOf } from '/js/model.js';
import { clipTime, control, el } from '/js/controls.js';
import { inClip, outOf, toScreen, cssVar } from '/js/stage.js';
import { sizeOf } from '/js/render.js';
import { chooseTool } from '/js/toolbar.js';

const one = () => selectedClips().find((c) => trackOf(ed.project, c)?.kind === 'picture' && ed.t >= c.at && ed.t < c.at + c.length);
const maskOf = (c) => c?.masks.find((m) => m.id === ed.mask) || null;
const pathOf = (c, m) => valueAt(m.path, clipTime(c));
const setPath = (c, m, p) => { m.path = withValue(m.path, clipTime(c), p); };
let drawing = null, drag = null, over = null;   // drawing: { clip, points }
const screen = (c, x, y) => { const p = outOf(c, x, y); return toScreen(p.x, p.y); };
const near = (c, x, y, e, r = 8) => { const [a, b] = screen(c, x, y); return Math.hypot(a - e.sx, b - e.sy) < r; };
const start = (name, path) => ({ name, path, mode: 'add', invert: false, feather: 0, opacity: 100, expand: 0 });
function addMask(c, path, name = `Mask ${c.masks.length + 1}`) { checkpoint('New Mask'); const m = { id: nextId(ed.project, 'k'), ...start(name, path) }; c.masks.push(m); ed.mask = m.id; changed('doc'); return m; }
function finish() { const d = drawing; drawing = null; if (d && d.points.length > 2 && ed.sel.has(d.clip)) { const c = one(); if (c) addMask(c, d.points); } changed('view'); }
const rounded = (n) => Math.round(n * 10) / 10;

function down(e) {
  let c = one();
  if (!c) { const hit = e.clip(); if (hit) { select([hit.id]); c = hit; } else return; }
  const at = inClip(c, e.x, e.y), x = rounded(at.x), y = rounded(at.y);
  if (drawing && drawing.clip !== c.id) drawing = null;
  if (drawing) {
    const [f] = drawing.points;
    if (drawing.points.length > 2 && near(c, f[0], f[1], e)) { finish(); return; }
  } else {
    // A mask that is there: its points and handles first, then a new point on it (Alt takes one out).
    for (const m of [maskOf(c), ...c.masks].filter(Boolean)) {
      const path = pathOf(c, m);
      if (m.id === ed.mask) for (const [i, p] of path.entries()) for (const k of [2, 4]) if ((p[k] !== p[0] || p[k + 1] !== p[1]) && near(c, p[k], p[k + 1], e, 7)) { drag = { c, m, i, k, was: structuredClone(path), x, y }; return; }
      const i = path.findIndex((p) => near(c, p[0], p[1], e));
      if (i >= 0) {
        ed.mask = m.id;
        if (e.alt && path.length > 3) { checkpoint('Remove Point'); setPath(c, m, path.filter((_p, n) => n !== i)); changed('doc'); return; }
        drag = { c, m, i, k: 0, was: structuredClone(path), x, y }; changed('selection'); return;
      }
    }
    drawing = { clip: c.id, points: [] };
  }
  drawing.points.push([x, y, x, y, x, y]);
  drag = { fresh: drawing.points.at(-1), c };
}
function move(e) {
  if (!drag) return;
  const at = inClip(drag.c, e.x, e.y), x = rounded(at.x), y = rounded(at.y);
  if (drag.fresh) { const p = drag.fresh; if (Math.hypot(x - p[0], y - p[1]) > 2) { p[4] = x; p[5] = y; p[2] = rounded(2 * p[0] - x); p[3] = rounded(2 * p[1] - y); } return; }
  if (!drag.begun) { drag.begun = true; checkpoint('Change Mask'); }
  const path = structuredClone(drag.was), p = path[drag.i], dx = x - drag.x, dy = y - drag.y;
  if (!drag.k && e.ctrl) { p[4] = x; p[5] = y; p[2] = rounded(2 * p[0] - x); p[3] = rounded(2 * p[1] - y); }
  else if (!drag.k) for (let i = 0; i < 6; i++) p[i] = rounded(p[i] + (i % 2 ? dy : dx));
  else { p[drag.k] = x; p[drag.k + 1] = y; if (!e.alt) { const o = 6 - drag.k; p[o] = rounded(2 * p[0] - x); p[o + 1] = rounded(2 * p[1] - y); } }
  setPath(drag.c, drag.m, path);
  changed('doc');
}
function trace(g, c, path, closed) {
  g.beginPath();
  path.forEach((p, i) => { const a = screen(c, p[0], p[1]); if (!i) { g.moveTo(...a); return; } const q = path[i - 1]; g.bezierCurveTo(...screen(c, q[4], q[5]), ...screen(c, p[2], p[3]), ...a); });
  if (closed && path.length > 1) { const p = path[0], q = path.at(-1); g.bezierCurveTo(...screen(c, q[4], q[5]), ...screen(c, p[2], p[3]), ...screen(c, p[0], p[1])); }
}
function points(g, c, path, handles, accent) {
  g.lineWidth = 1;
  for (const p of path) {
    const [x, y] = screen(c, p[0], p[1]);
    if (handles) for (const k of [2, 4]) if (p[k] !== p[0] || p[k + 1] !== p[1]) { const [a, b] = screen(c, p[k], p[k + 1]); g.strokeStyle = accent; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); g.fillStyle = accent; g.beginPath(); g.arc(a, b, 3, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; g.strokeStyle = accent; g.fillRect(x - 3.5, y - 3.5, 7, 7); g.strokeRect(x - 3.5, y - 3.5, 7, 7);
  }
}
const YELLOW = '#ffd35c';
export function activate(api) {
  api.stage.overlay('masks', (g) => {
    const c = ed.playing ? null : one();
    if (!c) return;
    for (const m of c.masks) { trace(g, c, pathOf(c, m), true); g.strokeStyle = '#000'; g.lineWidth = 2.6; g.stroke(); g.strokeStyle = m.id === ed.mask ? YELLOW : '#d9c27a'; g.lineWidth = 1.2; g.stroke(); }
  });
  api.tools.add({
    id: 'pen', name: 'Pen', shortcut: 'G', order: 32, cursor: 'crosshair', icon: '<path d="M12 3l4.5 9-3 7h-3l-3-7z"/><path d="M12 3v8.5M9.5 19.5h5v1.8h-5z"/><circle cx="12" cy="12.4" r="1"/>',
    stage: { down, move, up() { if (drag?.fresh) changed('view'); drag = null; }, hover(e) { over = e; if (drawing) changed('view'); return 'crosshair'; }, double: finish },
    key(e) { if (e.key === 'Enter' && drawing) { finish(); return true; } if (e.key === 'Escape' && drawing) { drawing = null; changed('view'); return true; } if ((e.key === 'Delete' || e.key === 'Backspace') && drawing) { drawing.points.pop(); if (!drawing.points.length) drawing = null; changed('view'); return true; } if (e.key === 'Delete' && maskOf(one())) { const c = one(); checkpoint('Delete Mask'); c.masks = c.masks.filter((m) => m.id !== ed.mask); ed.mask = null; changed('doc'); return true; } return false; },
    deactivate() { finish(); },
    draw(g) {
      const c = one(), accent = cssVar('--accent', '#2f8cff');
      if (!c) return;
      if (drawing?.clip === c.id) { trace(g, c, drawing.points, false); if (over && !drag) g.lineTo(over.sx, over.sy); g.strokeStyle = '#000'; g.lineWidth = 2.6; g.stroke(); g.strokeStyle = YELLOW; g.lineWidth = 1.2; g.stroke(); points(g, c, drawing.points, true, accent); } else for (const m of c.masks) points(g, c, pathOf(c, m), m.id === ed.mask, accent);
    },
  });
  let body, key = '', rows = [];
  const shape = (kind) => () => {
    const c = one(); if (!c) return;
    const [w, h] = sizeOf(ed.project, c, clipTime(c)), a = w * 0.2, b = h * 0.2, r = w * 0.8, d = h * 0.8, k = 0.5523, mx = w / 2, my = h / 2, rx = (r - a) / 2, ry = (d - b) / 2;
    addMask(c, kind === 'rect' ? [[a, b], [r, b], [r, d], [a, d]].map(([x, y]) => [x, y, x, y, x, y]) : [[mx, b, mx - rx * k, b, mx + rx * k, b], [r, my, r, my - ry * k, r, my + ry * k], [mx, d, mx + rx * k, d, mx - rx * k, d], [a, my, a, my + ry * k, a, my - ry * k]]);
    chooseTool('pen');
  };
  api.commands.add('mask.rect', shape('rect'), { label: 'New &Rectangle Mask', menu: 'Clip/&Mask', accelerator: 'CmdOrCtrl+Shift+N', enabled: () => !!one() });
  api.commands.add('mask.ellipse', shape('ellipse'), { label: 'New &Ellipse Mask', menu: 'Clip/&Mask', enabled: () => !!one() });
  api.properties.add({
    id: 'masks', title: 'Masks', order: 40, when: (clips) => clips.length === 1 && trackOf(ed.project, clips[0])?.kind === 'picture',
    applied: (clips) => clips.some((c) => c.masks.length), clear: (clips) => { for (const c of clips) c.masks = []; ed.mask = null; },
    mount(b) { body = b; key = ''; },
    render([clip]) {
      const now = JSON.stringify([clip.id, clip.masks.map((m) => [m.id, m.name]), ed.mask]);
      if (now !== key) {
        key = now; rows = [];
        body.replaceChildren(...clip.masks.flatMap((m) => {
          const head = el('div', 'fx-head mask-head'), name = el('button', 'fx-name', m.name || 'Mask'), bin = el('button', 'ic', '×'), mine = () => { const c = selectedClips()[0], x = c?.masks.find((q) => q.id === m.id); return x ? [c, x] : null; };
          name.addEventListener('click', () => { ed.mask = ed.mask === m.id ? null : m.id; changed('selection'); });
          bin.title = 'Delete Mask'; bin.addEventListener('click', () => { const g = mine(); if (!g) return; checkpoint('Delete Mask'); g[0].masks.splice(g[0].masks.indexOf(g[1]), 1); changed('doc'); });
          head.append(name, bin);
          if (m.id !== ed.mask) return [head];
          const list = [['mode', { label: 'Mode', type: 'choice', moves: false, value: 'add', options: [['add', 'Add'], ['subtract', 'Subtract'], ['intersect', 'Intersect'], ['none', 'None']] }], ['invert', { label: 'Inverted', type: 'check', moves: false, value: false }], ['path', { label: 'Mask Path', type: 'path', value: [] }], ['feather', { label: 'Feather', unit: 'px', min: 0, max: 400, value: 0 }], ['opacity', { label: 'Opacity', unit: '%', min: 0, max: 100, value: 100 }], ['expand', { label: 'Expansion', unit: 'px', min: -200, max: 200, value: 0 }]].map(([k, o]) => { const r = control({ ...o, holders: () => { const g = mine(); return g ? [[g[1], k, g[0]]] : []; } }); rows.push(r); return r.el; });
          return [head, ...list];
        }));
        const bar = el('div', 'row-buttons');
        for (const [label, fn] of [['Pen', () => { ed.mask = null; chooseTool('pen'); }], ['Rectangle', shape('rect')], ['Ellipse', shape('ellipse')]]) { const x = el('button', 'small', label); x.title = `New Mask: ${label}`; x.addEventListener('click', fn); bar.append(x); }
        body.append(bar);
      }
      for (const r of rows) r.render();
    },
  });
}
