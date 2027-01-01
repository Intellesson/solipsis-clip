// The Selection tool (V) and the Rotation tool (W), on the preview. On the
// timeline, clips are selected and moved by the timeline itself.

import { ed, changed, checkpoint, select, selectedClips, settle } from '/js/editor.js';
import { valueAt, withValue, trackOf } from '/js/model.js';
import { clipTime } from '/js/controls.js';
import { chose, corners, covers, inBox, redrawOver, toScreen, view, outOf, within } from '/js/stage.js';
import { clipKinds } from '/js/registry.js';
import { sizeOf, spaceOf, parentOf } from '/js/render.js';

let act = null, lines = [], tap = null, over = null, band = null;   // tap: what a press that never moved comes to
const CURSORS = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'];
const seen = () => selectedClips().filter((c) => { const t = trackOf(ed.project, c); return t?.kind === 'picture' && !t.locked && ed.t >= c.at && ed.t < c.at + c.length; });
// Within a clip that is small on the screen its handles are smaller too, or there would be nowhere to move it by.
const handleAt = (e) => { for (const c of seen()) { const q = corners(c), d = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]), far = inBox(c, e.x, e.y) ? Math.min(8, Math.max(2, Math.min(d(0, 2), d(2, 4)) / 5)) : 8, i = q.findIndex(([x, y]) => Math.hypot(x - e.sx, y - e.sy) < far); if (i >= 0) return { clip: c, i }; } return null; };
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
  const path = (c) => { g.beginPath(); for (const i of [0, 2, 4, 6]) g.lineTo(...corners(c)[i]); g.closePath(); g.stroke(); };
  // What a press here would take.
  if (over && !act && seen().every((c) => c !== over) && trackOf(ed.project, over) && ed.t >= over.at && ed.t < over.at + over.length) { g.lineWidth = 3; g.strokeStyle = '#0006'; path(over); g.lineWidth = 1.5; g.strokeStyle = '#fffc'; path(over); }
  if (band) { const [a, b, c, d] = band, r = [Math.min(a, c) + 0.5, Math.min(b, d) + 0.5, Math.abs(c - a), Math.abs(d - b)]; g.lineWidth = 1; g.fillStyle = '#ffffff1f'; g.strokeStyle = '#fff'; g.fillRect(...r); g.strokeRect(...r); }
  g.strokeStyle = '#ff4fd8'; g.lineWidth = 1;
  for (const [way, at] of lines) { const [x, y] = toScreen(at, at); g.beginPath(); if (way === 'v') { g.moveTo(x, 0); g.lineTo(x, v.H); } else { g.moveTo(0, y); g.lineTo(v.W, y); } g.stroke(); }
}
// What a press moves: the clip that is seen there, or what is selected already (under(), stage.js).
// Shift, or Ctrl, adds to the selection. A press that isn't dragged picks what is seen, if it was
// the selection that would have moved, or takes one that was selected out of it.
function pick(e) {
  const { clip, held } = e.under(), add = e.shift || e.ctrl, on = clip && ed.sel.has(clip.id);
  tap = null; over = null;
  if (add) {
    if (!clip) return [];
    if (on) tap = () => select([clip.id], true); else { select([clip.id], true); chose(); }
    return seen();
  }
  if (held) { if (clip && (!on || ed.sel.size > 1)) tap = () => { select([clip.id]); chose(); }; return held; }
  select(clip ? [clip.id] : []); chose();
  return clip ? seen() : [];
}
// A box over the picture picks what it touches; what fills the picture, only by a press.
function boxer(e) {
  const was = e.shift || e.ctrl ? [...ed.sel] : [], list = ed.project.tracks.filter((t) => t.kind === 'picture' && !t.hidden && !t.locked).flatMap((t) => t.clips).filter((c) => ed.t >= c.at && ed.t < c.at + c.length && !covers(c)).map((c) => ({ c, b: boxOf(c) }));
  return (n) => {
    band = [e.sx, e.sy, n.sx, n.sy];
    const l = Math.min(e.x, n.x), r = Math.max(e.x, n.x), t = Math.min(e.y, n.y), b = Math.max(e.y, n.y), ids = [...new Set([...was, ...list.filter((q) => q.b.l < r && q.b.r > l && q.b.t < b && q.b.b > t).map((q) => q.c.id)])];
    if (ids.length !== ed.sel.size || ids.some((id) => !ed.sel.has(id))) { select(ids); chose(); }
  };
}
const drag = (e, fn) => { let far = false; return (n) => { if (!far && Math.hypot(n.sx - e.sx, n.sy - e.sy) < 3) return; far = true; tap = null; fn(n); }; };
const up = (e) => { act = null; lines = []; band = null; if (tap && e?.event?.type === 'pointerup') tap(); tap = null; settle(); };
const look = (c) => { if (c !== over) { over = c; redrawOver(); } };
const hover = (e) => { const { clip, held } = e.under(); look(held ? null : clip); };
const leave = () => look(null);
export function activate(api) {
  api.tools.add({
    id: 'selection', name: 'Selection', shortcut: 'V', order: 1, handles: true, icon: '<path d="M6 3.5l12 9.5-5.6.7L16 20l-2.6 1.2-3.2-6.4L6 18.5z"/>',
    stage: {
      down(e) { tap = null; const h = handleAt(e); if (h) { act = sizer(e, h); return; } const list = pick(e); act = drag(e, list.length ? mover(e, list) : boxer(e)); },
      move: (e) => act?.(e), up, leave, hover(e) { const h = handleAt(e); if (h) look(null); else hover(e); return h ? CURSORS[h.i] : 'default'; },
      // Text is typed in where it is, in a title too.
      double(e) { const { clip, held } = e.under(), c = clip?.kind === 'text' || clip?.ext.title || held?.length !== 1 ? clip : held[0]; if (c?.kind === 'text' || c?.ext.title) clipKinds.get('text')?.edit?.(c, e); },
    },
    key, draw,
  });
  api.tools.add({
    id: 'rotation', name: 'Rotation', shortcut: 'W', description: 'Drag to turn a clip around its anchor point; Shift keeps to 45° steps.', order: 2, handles: true, cursor: 'grab', icon: '<path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M17.5 2.8v4.4h-4.4"/>',
    stage: { down(e) { tap = null; const list = handleAt(e) ? seen() : pick(e); act = drag(e, list.length ? turner(e, list) : boxer(e)); }, move: (e) => act?.(e), up, leave, hover },
    key, draw,
  });
}
