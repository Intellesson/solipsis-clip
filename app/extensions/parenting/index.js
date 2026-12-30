// Parenting: a clip that moves with another (clip.parent, kept by render.js
// setParent), and Null, an invisible clip for others to hang on.

import { ed, changed, checkpoint, selectedClips, select } from '/js/editor.js';
import { trackOf, nextId, newClip, placeClip, addTrack, endOf } from '/js/model.js';
import { parentOf, setParent, matrixOf, sizeOf } from '/js/render.js';
import { control, clipTime } from '/js/controls.js';
import { toScreen, outOf } from '/js/stage.js';
import { valueAt } from '/js/model.js';

const seen = () => selectedClips().filter((c) => trackOf(ed.project, c)?.kind === 'picture');
const timeIn = (c) => Math.max(0, Math.min(c.length - 1, clipTime(c)));
// Everything that could be c's parent: on the timeline with it, and not one that hangs on it.
export function choices(c) {
  const p = ed.project, all = p.tracks.filter((t) => t.kind === 'picture').flatMap((t) => t.clips);
  return all.filter((o) => { if (o === c) return false; for (let u = o; u; u = parentOf(p, u)) if (u === c) return false; return true; });
}
export function activate(api) {
  api.clips.add({ kind: 'null', name: 'Null', defaults: {}, size: () => [100, 100], draw() {} });
  const tie = (c, id) => { const to = id ? choices(c).find((o) => o.id === id) : null; return (id && !to) || setParent(ed.project, c, to, timeIn(c)); };
  // Hangs what is selected on a new null in its middle, over the same time.
  api.commands.add('parent.null', () => {
    const l = seen(), p = ed.project; checkpoint('Parent to New Null');
    const at = l.length ? Math.min(...l.map((c) => c.at)) : ed.t, length = l.length ? Math.max(...l.map(endOf)) - at : 5 * 705600000, mid = l.map((c) => { const [w, h] = sizeOf(p, c, timeIn(c)); return matrixOf(p, c, timeIn(c)).transformPoint(new DOMPoint(w / 2, h / 2)); });
    const n = newClip({ id: nextId(p, 'c'), kind: 'null', name: 'Null', at, length, ...(l.length && { x: mid.reduce((s, q) => s + q.x, 0) / l.length - p.size[0] / 2, y: mid.reduce((s, q) => s + q.y, 0) / l.length - p.size[1] / 2 }) });
    const track = addTrack(p, 'picture'); placeClip(p, track, n);
    for (const c of l) setParent(p, c, n, timeIn(c));
    select([n.id]); changed('doc');
  }, { label: 'Parent to New &Null', menu: 'Clip/&Parent' });
  api.commands.add('parent.last', () => { const l = seen(), to = l.at(-1); checkpoint('Parent'); for (const c of l) if (c !== to) tie(c, to.id); changed('doc'); }, { label: 'Parent to &Last Selected', menu: 'Clip/&Parent', enabled: () => seen().length > 1 });
  api.commands.add('parent.none', () => { checkpoint('Remove Parent'); for (const c of seen()) if (c.parent) setParent(ed.project, c, null, timeIn(c)); changed('doc'); }, { label: '&Remove Parent', menu: 'Clip/&Parent', enabled: () => seen().some((c) => c.parent) });
  for (const [c, t] of [['parent.null', 'Parent to New &Null'], ['parent.none', '&Remove Parent']]) api.menus.add({ path: 'E&xtensions/&Parenting', label: t, command: c });
  const box = { get id() { return seen()[0]?.parent?.id || ''; }, set id(v) { for (const c of seen()) tie(c, v); } };
  let row;
  api.properties.add({
    id: 'parenting', title: 'Parent', order: 22, when: () => seen().length > 0, applied: () => seen().some((c) => c.parent), clear: () => { for (const c of seen()) if (c.parent) setParent(ed.project, c, null, timeIn(c)); },
    mount(b) { row = control({ label: 'Parent', tip: 'The clip this one moves, turns and grows with', type: 'choice', moves: false, value: '', options: () => [['', 'None'], ...(seen()[0] ? choices(seen()[0]).map((c) => [c.id, c.name || c.kind]) : [])], holders: () => (seen().length ? [[box, 'id']] : []) }); b.append(row.el); },
    render() { row.render(); },
  });
  // Lines from each selected clip to what it hangs on, and the nulls themselves.
  api.stage.overlay('parenting', (g) => {
    const p = ed.project, mid = (c) => { const t = clipTime(c), [w, h] = sizeOf(p, c, t), o = outOf(c, w / 2 + valueAt(c.anchorX, t), h / 2 + valueAt(c.anchorY, t)); return toScreen(o.x, o.y); }, on = (c) => ed.t >= c.at && ed.t < endOf(c);
    g.lineWidth = 1.5;
    for (const c of seen()) for (let a = c, b = parentOf(p, c); b && on(c); a = b, b = parentOf(p, b)) { const [x, y] = mid(a), [u, v] = mid(b); g.strokeStyle = '#ffd34d'; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(u, v, 4, 0, 7); g.stroke(); }
    if (ed.playing) return;
    for (const t of p.tracks) if (!t.hidden) for (const c of t.clips) if (c.kind === 'null' && on(c)) { const q = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => { const o = outOf(c, x, y); return toScreen(o.x, o.y); }), [x, y] = mid(c); g.strokeStyle = ed.sel.has(c.id) ? '#ffd34d' : 'rgba(255,211,77,0.55)'; g.beginPath(); q.forEach((s, i) => g[i ? 'lineTo' : 'moveTo'](...s)); g.closePath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7); g.stroke(); }
  });
}
