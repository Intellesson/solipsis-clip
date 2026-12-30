// A pre-comp on the timeline outside it: its lanes in its own rectangle, or a line
// for each while it is collapsed. Edit in Place makes the lanes the user's to move.

import { ed } from '/js/editor.js';
import { allClips, clipAt, eachValue, endOf, findClip, freshIds, insideOf, isAnimated, keyTimes, trimHead, trimTail } from '/js/model.js';
import { frameTicks } from '/js/time.js';
import { colourOf, xOf } from '../timeline/index.js';
import { hasMarks, hasNests, laneCount, laneList, placeInside } from './work.js';

const TOP = 18, LANE = 14, MARKS = 11, FOOT = 4;
// How the user has it: kept with the clip, no step of undo.
export const showing = (c) => ({ open: true, edit: false, nests: false, ...c.ext.precomp });
const comps = () => allClips(ed.project).filter((c) => c.comp);
const foot = (c) => (keyTimes(c).length ? 14 : FOOT);
const inner = (c) => laneList(ed.project, c, showing(c).nests);
// path: 'c5/c9', or on through pre-comps inside. { top, view (the project it is in), clip, track }
function at(path) {
  const ids = path.split('/'), top = findClip(ed.project, ids[0])?.clip;
  let view = ed.project, c = top;
  for (const id of ids.slice(1, -1)) { view = insideOf(view, c); c = view && findClip(view, id)?.clip; }
  view = insideOf(view, c);
  const f = view && findClip(view, ids.at(-1));
  return f && { top, view, ...f };
}
const least = () => Math.round(frameTicks(ed.project.rate));

let began = null;   // { key, was }: a clip as it was when its drag began, so dragging back undoes itself
export const layer = {
  id: 'inside', name: 'Clip',
  height(c, base) { const s = c.comp && showing(c); return s?.open ? Math.max(base, TOP + (hasMarks(c, s.nests) ? MARKS : 0) + laneCount(c, s.nests) * LANE + foot(c)) : 0; },
  items() {
    const out = [];
    for (const c of comps()) {
      const s = showing(c);
      if (!s.open) continue;
      let y = TOP + (hasMarks(c, s.nests) ? MARKS : 0);
      for (const { track, clips } of inner(c).lanes) {
        clips.forEach((x) => {
          const before = track.clips[track.clips.indexOf(x.clip) - 1], after = track.clips[track.clips.indexOf(x.clip) + 1], end = x.at + x.length;
          out.push({
            key: x.path, clip: c.id, at: x.at, length: x.length, from: x.from, to: x.to, y, h: LANE, label: x.clip.name || x.clip.kind, color: colourOf(x.clip), dim: track.hidden || track.muted, still: !s.edit || track.locked, loose: true, tip: x.clip.name,
            // It stops at its neighbours and at the ends of the rectangle.
            min: Math.max(Math.round(x.off), before ? Math.round(x.off + endOf(before) * x.k) : 0, x.at >= c.at ? c.at : 0), max: Math.min(after ? Math.round(x.off + after.at * x.k) : Infinity, end <= endOf(c) ? endOf(c) : Infinity),
            keys: keyTimes(x.clip).filter((k) => k >= 0 && k <= x.clip.length).map((k) => ({ k, t: Math.round(x.off + (x.clip.at + k) * x.k) })),
          });
        });
        y += LANE;
      }
    }
    return out;
  },
  sheet(g, c, { x, y, w, h, dx }) {
    if (!c.comp) return;
    const s = showing(c), X = (t) => xOf(t) + dx, { lanes, marks } = inner(c);
    g.beginPath(); g.rect(x + 1, y + 16, w - 2, h - 18); g.clip();
    g.fillStyle = 'rgba(6,10,18,0.55)'; g.fillRect(x, y + 16, w, h);
    if (s.open) {
      const top = y + TOP + (hasMarks(c, s.nests) ? MARKS : 0);
      lanes.forEach((l, i) => { g.fillStyle = l.depth ? `rgba(140,180,255,${Math.min(0.2, 0.09 * l.depth)})` : i % 2 ? 'rgba(255,255,255,0.045)' : 'transparent'; g.fillRect(x, top + i * LANE - 1, w, LANE); });
    } else {
      // As many lines as there are lanes, in what room there is.
      const room = h - 22 - (keyTimes(c).length ? 10 : 0), step = Math.min(10, room / Math.max(1, lanes.length)), thick = Math.max(1, Math.min(6, step - 1.5));
      lanes.forEach((l, i) => { for (const k of l.clips) { g.globalAlpha = l.track.hidden || l.track.muted ? 0.35 : 0.95; g.fillStyle = colourOf(k.clip); const a = X(k.from), b = Math.max(a + 1.5, X(k.to)), yy = y + 20 + i * step; g.fillRect(a, yy, b - a, thick); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(a, yy, 1, thick); g.fillRect(a, yy, b - a, 0.6); } });
      g.globalAlpha = 1;
    }
    for (const m of marks) {
      const mx = Math.round(X(m.at)) + 0.5, my = y + TOP;
      g.strokeStyle = 'rgba(255,211,92,0.55)'; g.lineWidth = 1; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(mx, my); g.lineTo(mx, y + h - 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffd35c'; g.beginPath(); g.moveTo(mx - 3.5, my - 1); g.lineTo(mx + 3.5, my - 1); g.lineTo(mx + 3.5, my + 3); g.lineTo(mx, my + 7); g.lineTo(mx - 3.5, my + 3); g.fill();
      if (s.open && m.name) g.fillText(m.name, mx + 6, my + 3.5);
    }
  },
  // Places other things snap to: the edges, keyframes and markers inside, shown or not.
  snaps() {
    const out = [];
    for (const c of comps()) {
      const { lanes, marks } = inner(c);
      for (const m of marks) out.push({ at: m.at, clip: c.id, key: m.key });
      for (const { clips } of lanes) for (const x of clips) {
        for (const t of [x.at, x.at + x.length]) if (t >= c.at && t <= endOf(c)) out.push({ at: t, clip: c.id, key: x.path });
        for (const k of keyTimes(x.clip)) { const t = Math.round(x.off + (x.clip.at + k) * x.k); if (t >= x.from && t <= x.to) out.push({ at: t, clip: c.id, key: x.path }); }
      }
    }
    return out;
  },
  begin() { began = null; },
  set({ key }, { at: a, length }) {
    const f = at(key), list = inner(f.top).lanes.flatMap((l) => l.clips), now = list.find((x) => x.path === key), { clip: c, view } = f;
    if (began?.key !== key) began = { key, was: structuredClone(c), at: now.at, end: now.at + now.length };
    Object.assign(c, structuredClone(began.was));
    const head = a - began.at, tail = a + length - began.end, inside = (d) => Math.round(d / now.k);
    if (Math.abs(head - tail) <= 1) c.at = Math.max(0, c.at + inside(head));
    else if (head) trimHead(view, c, inside(head), Math.max(1, inside(least())));
    else trimTail(view, c, inside(tail), Math.max(1, inside(least())));
    for (const k of ['transIn', 'transOut']) if (c[k]?.length > c.length) c[k].length = c.length;
  },
  setKey({ key }, k, t) {
    const { clip: c, top } = at(key), x = inner(top).lanes.flatMap((l) => l.clips).find((q) => q.path === key), to = Math.max(0, Math.min(c.length, Math.round((t - x.off) / x.k) - c.at));
    if (to === k || keyTimes(c).includes(to)) return k;
    eachValue(c, (o, n) => { if (isAnimated(o[n])) o[n] = { k: o[n].k.map((e) => (e[0] === k ? [to, e[1], e[2]] : e)).sort((p, q) => p[0] - q[0]) }; });
    return to;
  },
  duplicate({ key }) { const { clip, track, view } = at(key), c = freshIds(view, structuredClone(clip)); placeInside(view, c, track.kind); return [...key.split('/').slice(0, -1), c.id].join('/'); },
  remove({ key }) { const { clip, track } = at(key); track.clips.splice(track.clips.indexOf(clip), 1); },
  copy({ key }) { const { clip, track } = at(key); return { clip: structuredClone(clip), kind: track.kind }; },
  // Into the pre-comp at the playhead that is open to be edited in place.
  paste({ clip, kind }, t) {
    const top = ed.project.tracks.filter((k) => !k.locked).map((k) => clipAt(k, t)).find((c) => c?.comp && showing(c).edit);
    if (!top) return null;
    const view = insideOf(ed.project, top), c = freshIds(view, structuredClone(clip));
    c.at = Math.max(0, Math.round(top.in + (t - top.at) * top.speed));
    placeInside(view, c, kind);
    return `${top.id}/${c.id}`;
  },
};
export { hasNests };
