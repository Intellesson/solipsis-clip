// The Selection tool (V) and the Rotation tool (W), on the preview. On the
// timeline, clips are selected and moved by the timeline itself.

import { ed, changed, checkpoint, select, selectedClips, settle } from '/js/editor.js';
import { valueAt, withValue, trackOf } from '/js/model.js';
import { clipTime } from '/js/controls.js';
import { corners, toScreen, view, outOf, within } from '/js/stage.js';
import { sizeOf, spaceOf, parentOf } from '/js/render.js';

let act = null, lines = [];
const CURSORS = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
const seen = () => selectedClips().filter((c) => { const t = trackOf(ed.project, c); return t?.kind === 'picture' && !t.locked && ed.t >= c.at && ed.t < c.at + c.length; });
const handleAt = (e) => { for (const c of seen()) { const i = corners(c).findIndex(([x, y]) => Math.hypot(x - e.sx, y - e.sy) < 8); if (i >= 0) return { clip: c, i }; } return null; };
const pivot = (c) => { const t = clipTime(c), [w, h] = sizeOf(ed.project, c, t); return outOf(c, w / 2 + valueAt(c.anchorX, t), h / 2 + valueAt(c.anchorY, t)); };
const now = (c, k) => valueAt(c[k], clipTime(c));
const put = (c, k, v) => { c[k] = withValue(c[k], clipTime(c), v); };
// The box a clip fills in the project, for lining up.
const boxOf = (c) => { const [w, h] = sizeOf(ed.project, c, clipTime(c)), p = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => outOf(c, x, y)); return { l: Math.min(...p.map((q) => q.x)), r: Math.max(...p.map((q) => q.x)), t: Math.min(...p.map((q) => q.y)), b: Math.max(...p.map((q) => q.y)) }; };

function mover(e, list) {
  // What moves with something else that is being moved isn't moved twice.
  list = list.filter((c) => { for (let u = parentOf(ed.project, c); u; u = parentOf(ed.project, u)) if (list.includes(u)) return false; return true; });
  const was = list.map((c) => ({ c, x: now(c, 'x'), y: now(c, 'y') })), box = boxOf(list[0]), [W, H] = ed.project.size;
  let begun = false;
  return (n) => {
    let dx = n.x - e.x, dy = n.y - e.y;
    if (!begun) { if (Math.hypot(n.sx - e.sx, n.sy - e.sy) < 3) return; begun = true; checkpoint('Move'); }
    if (n.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    lines = [];
    if (!n.ctrl) {
      const near = 7 / view().zoom, fit = (d, at, to) => { for (const a of at) for (const s of to) if (Math.abs(a + d - s) < near) return [s - a, s]; return null; };
      const x = fit(dx, [(box.l + box.r) / 2, box.l, box.r], [W / 2, 0, W]), y = fit(dy, [(box.t + box.b) / 2, box.t, box.b], [H / 2, 0, H]);
      if (x) { dx = x[0]; lines.push(['v', x[1]]); } if (y) { dy = y[0]; lines.push(['h', y[1]]); }
    }
    for (const q of was) { const [ax, ay] = within(q.c, dx, dy); put(q.c, 'x', Math.round((q.x + ax) * 10) / 10); put(q.c, 'y', Math.round((q.y + ay) * 10) / 10); }
    changed('doc');
  };
}
function sizer(e, { clip, i }) {
  const o = pivot(clip), up_ = spaceOf(ed.project, clip, clipTime(clip)), a = (now(clip, 'rotation') * Math.PI) / 180 + Math.atan2(up_.b, up_.a), local = (p) => { const x = p.x - o.x, y = p.y - o.y; return [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)]; };
  const from = local(e), sx = now(clip, 'scaleX'), sy = now(clip, 'scaleY'), across = i === 3 || i === 7, down = i === 1 || i === 5;
  let begun = false;
  return (n) => {
    if (!begun) { begun = true; checkpoint('Scale'); }
    const to = local(n), kx = Math.abs(from[0]) > 1 ? to[0] / from[0] : 1, ky = Math.abs(from[1]) > 1 ? to[1] / from[1] : 1;
    const free = n.shift || clip.ext.uniform === false, k = (to[0] * from[0] + to[1] * from[1]) / Math.max(1, from[0] ** 2 + from[1] ** 2), r = (v) => Math.round((Math.abs(v) < 0.1 ? 0.1 : v) * 100) / 100;
    if (across || down || free) { if (clip.ext.uniform !== false) clip.ext.uniform = false; if (!down) put(clip, 'scaleX', r(sx * kx)); if (!across) put(clip, 'scaleY', r(sy * ky)); } else { put(clip, 'scaleX', r(sx * k)); put(clip, 'scaleY', r(sy * k)); }
    changed('doc');
  };
}
function turner(e, list) {
  const was = list.map((c) => ({ c, o: pivot(c), r: now(c, 'rotation') }));
  let begun = false;
  return (n) => {
    if (!begun) { begun = true; checkpoint('Rotate'); }
    for (const q of was) { const d = ((Math.atan2(n.y - q.o.y, n.x - q.o.x) - Math.atan2(e.y - q.o.y, e.x - q.o.x)) * 180) / Math.PI; let r = q.r + (((d + 540) % 360) - 180); if (n.shift) r = Math.round(r / 45) * 45; put(q.c, 'rotation', Math.round(r * 10) / 10); }
    changed('doc');
  };
}
const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function key(e) {
  const d = NUDGE[e.key], list = seen();
  if (!d || !list.length || e.ctrlKey || e.altKey) return false;
  checkpoint('Nudge', 'nudge');
  for (const c of list) { const [ax, ay] = within(c, d[0] * (e.shiftKey ? 10 : 1), d[1] * (e.shiftKey ? 10 : 1)); put(c, 'x', now(c, 'x') + ax); put(c, 'y', now(c, 'y') + ay); }
  changed('doc');
  return true;
}
function draw(g, v) {
  g.strokeStyle = '#ff4fd8'; g.lineWidth = 1;
  for (const [way, at] of lines) { const [x, y] = toScreen(at, at); g.beginPath(); if (way === 'v') { g.moveTo(x, 0); g.lineTo(x, v.H); } else { g.moveTo(0, y); g.lineTo(v.W, y); } g.stroke(); }
}
const pick = (e) => { const c = e.clip(); if (!c) { if (!e.shift) select([]); return []; } if (e.shift) select([c.id], true); else if (!ed.sel.has(c.id)) select([c.id]); return ed.sel.has(c.id) ? seen() : []; };
const up = () => { act = null; lines = []; settle(); };
export function activate(api) {
  api.tools.add({
    id: 'selection', name: 'Selection', shortcut: 'V', order: 1, handles: true, icon: '<path d="M6 3.5l12 9.5-5.6.7L16 20l-2.6 1.2-3.2-6.4L6 18.5z"/>',
    stage: {
      down(e) { const h = handleAt(e); if (h) { act = sizer(e, h); return; } const list = pick(e); act = list.length ? mover(e, list) : null; },
      move: (e) => act?.(e), up, hover(e) { const h = handleAt(e); return h ? CURSORS[h.i] : 'default'; },
      double(e) { const c = e.clip(); if (c?.kind === 'text') document.querySelector('#properties [data-text]')?.focus(); },
    },
    key, draw,
  });
  api.tools.add({
    id: 'rotation', name: 'Rotation', shortcut: 'W', description: 'Drag to turn a clip around its anchor point; Shift keeps to 45° steps.', order: 2, handles: true, cursor: 'grab', icon: '<path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M17.5 2.8v4.4h-4.4"/>',
    stage: { down(e) { const list = handleAt(e) ? seen() : pick(e); act = list.length ? turner(e, list) : null; }, move: (e) => act?.(e), up },
    key,
  });
}
