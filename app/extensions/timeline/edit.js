// The pointer on the timeline: the playhead, the work area, selecting, moving
// and trimming clips, dragging keyframes.

import { ed, changed, checkpoint, select, setTime, selectedClips } from '/js/editor.js';
import { endOf, trimHead, trimTail, placeClip, freshIds, stretchClip, keyTimes, eachValue, isAnimated, findClip, trackOf } from '/js/model.js';
import { menuTree } from '/js/menus.js';
import { BLENDS } from '/js/render.js';
import { secs, snapFrame, frameTicks } from '/js/time.js';
import { seek } from '/js/player.js';
import { currentTool } from '/js/toolbar.js';
import { popup } from '/js/popup.js';
import { run, canRun } from '/js/commands.js';
import { pressItem, pressButton, hoverItem, openItem, openClip, openTrack, clipRows, clipRowsEnd, spanRows, heightOf, snapSpots, inUnder, letUnder, holdsKeys } from './layers.js';
import { highlight } from './highlight.js';
import { handle, rowTall } from '/js/playhead.js';
import { placeOf, scrubTo, snapped, redraw, RULER, rows, xOf, tOf, scrollBy, scrolled, follow, hold } from './index.js';

let act = null;            // what is being dragged: { move(e), up(), clips?, line?, box? }
export const dragging = () => act;
const EDGE = 6, least = () => Math.round(frameTicks(ed.project.rate));

// The clip's edge under x: 'in', 'out' or null.
export const edgeOf = (clip, x) => { if (!clip) return null; const a = xOf(clip.at), b = xOf(endOf(clip)), reach = Math.min(EDGE, (b - a) / 4); return x - a < reach ? 'in' : b - x < reach ? 'out' : null; };
// An edge just outside a clip counts too.
export function near(at) {
  if (at.clip || !at.track) return { clip: at.clip, edge: edgeOf(at.clip, at.x) };
  const row = rows().find((r) => r.track === at.track), c = at.track.clips.filter((k) => at.y < row.y + heightOf(k, row.base)).find((k) => Math.abs(xOf(k.at) - at.x) < EDGE / 2 || Math.abs(xOf(endOf(k)) - at.x) < EDGE / 2);
  return c ? { clip: c, edge: Math.abs(xOf(c.at) - at.x) < EDGE / 2 ? 'in' : 'out' } : { clip: null, edge: null };
}
const keyUnder = (at) => {
  const row = rows().find((r) => r.track === at.track);
  if (!row || !at.track) return null;
  const foot = (c) => row.y + heightOf(c, row.base) - at.y;
  for (const c of at.track.clips) if (ed.sel.has(c.id) && !holdsKeys(c) && foot(c) > 0 && foot(c) <= 15) { const k = keyTimes(c).find((t) => Math.abs(xOf(c.at + t) - at.x) < 6); if (k !== undefined) return { clip: c, t: k }; }
  return null;
};

function scrub(at, e) {
  // Taken by its handle it stays where it is under the pointer, until that moves.
  const off = grabs(at) ? at.x - xOf(ed.t) : 0;
  const go = (x) => seek(e.shiftKey ? snapped(Math.max(0, tOf(x)), new Set()).t : scrubTo(tOf(x)));
  if (!off) go(at.x);
  return { move: (n) => go(n.x - off), up() {} };
}
// The ruler's top row moves the playhead, whose handle is there; the row under the line
// highlights a stretch, all tracks at once. A click there still moves the playhead.
const grabs = (at) => at.y < rowTall() && Math.abs(at.x - Math.round(xOf(ed.t))) <= handle().half + 3;
export const highlights = (at) => at.y >= rowTall() && at.y < RULER;
function highlighter(at, e) {
  const from = snapped(Math.max(0, at.t)).t; let begun = false;
  return { follow: 'ruler', move(n) {
    if (!begun && Math.abs(n.x - at.x) < 4) return;
    begun = true; const t = snapped(Math.max(0, n.t)); highlight(from, t.t); act.line = t.line; redraw();
  }, up() { if (!begun) { highlight(); scrub(at, e); } } };
}
function area(at, which) {
  return { move(n) { const t = snapped(Math.max(0, n.t)), r = [...ed.range]; r[which] = which ? Math.max(r[0] + least(), t.t) : Math.min(r[1] - least(), t.t); ed.range = r; act.line = t.line; changed('time'); redraw(); }, up() {} };
}
// Trims from how things were at the start, so a drag back undoes itself. ripple: what follows keeps to the clip.
// step: false, the undo step is the caller's; free: exactly as far as it is told, without snapping; out: ids it doesn't snap to.
export function trimmer(clip, edge, { ripple = false, step = true, free = false, out: apart = [] } = {}) {
  const p = ed.project, track = findClip(p, clip.id).track, was = structuredClone(clip), ats = new Map(track.clips.map((c) => [c.id, c.at])), from = edge === 'in' ? clip.at : endOf(clip);
  const before = Math.max(0, ...track.clips.filter((c) => c !== clip && endOf(c) <= was.at).map(endOf)), after = Math.min(Infinity, ...track.clips.filter((c) => c !== clip && c.at >= endOf(was)).map((c) => c.at));
  let begun = false;
  return {
    move(n, grab = 0) {
      if (!begun) { begun = true; if (step) checkpoint(ripple ? 'Ripple Trim' : 'Trim'); }
      const want = Math.max(0, n.t - grab), s = free ? { t: want } : snapped(want, new Set([clip.id, ...apart])), out = act || {};
      let to = s.t;
      if (!ripple) to = edge === 'in' ? Math.max(before, to) : Math.min(after, to);
      Object.assign(clip, structuredClone(was));
      for (const c of track.clips) c.at = ats.get(c.id);
      if (edge === 'in') {
        const d = ripple ? trimIn(p, clip, to - from) : trimHead(p, clip, to - from, least());
        if (ripple) for (const c of track.clips) if (c !== clip && c.at > was.at) c.at -= d;
      } else { const d = trimTail(p, clip, to - from, least()); if (ripple) for (const c of track.clips) if (c !== clip && c.at >= endOf(was)) c.at += d; }
      for (const k of ['transIn', 'transOut']) if (clip[k]?.length > clip.length) clip[k].length = clip.length;
      if (!free) out.line = s.line;
      changed('doc');
    },
    up() {},
  };
}
// Alt on the edge of a pre-comp: everything in it is slowed down or sped up to fit.
function stretcher(clip, edge) {
  const p = ed.project, track = findClip(p, clip.id).track, was = structuredClone({ ...clip, comp: undefined }), end = endOf(clip), others = track.clips.filter((c) => c !== clip);
  const before = Math.max(0, ...others.filter((c) => endOf(c) <= was.at).map(endOf)), after = Math.min(Infinity, ...others.filter((c) => c.at >= end).map((c) => c.at));
  let begun = false;
  return {
    move(n, grab = 0) {
      if (!begun) { begun = true; checkpoint('Stretch'); }
      const s = snapped(Math.max(0, n.t - grab), new Set([clip.id])), to = edge === 'in' ? Math.min(end - least(), Math.max(before, s.t)) : Math.max(was.at + least(), Math.min(after, s.t));
      Object.assign(clip, structuredClone(was), { comp: clip.comp });
      stretchClip(p, clip, edge === 'in' ? end - to : to - was.at);
      if (edge === 'in') clip.at = to;
      if (act) act.line = to === s.t ? s.line : null;
      changed('doc');
    },
    up() {},
  };
}
// A ripple trim of the start: the clip stays where it is and gets shorter or longer.
function trimIn(p, clip, d) { const at = clip.at; clip.at = 1e14; const done = trimHead(p, clip, d, least()); clip.at = at; return done; }

function mover(at, e) {
  const p = ed.project, picked = selectedClips().map((clip) => ({ clip, track: findClip(p, clip.id).track })).filter((x) => !x.track.locked), copy = e.altKey;
  if (!picked.length) return null;
  const first = Math.min(...picked.map((x) => x.clip.at)), own = new Set(copy ? [] : picked.map((x) => x.clip.id)), edges = [...picked.flatMap((x) => [x.clip.at - first, endOf(x.clip) - first]), ...snapSpots().filter((s) => picked.some((x) => x.clip.id === s.clip)).map((s) => s.at - first)], row0 = p.tracks.indexOf(at.track);
  let moved = null;
  return {
    move(n) {
      if (!moved && Math.abs(n.x - at.x) < 4 && Math.abs(n.y - at.y) < 6) return;
      const s = snapped(Math.max(0, first + n.t - at.t), own, edges), d = Math.max(-first, s.t - first);
      const list = rows(), over = list.findIndex((r) => n.y >= r.y && n.y < r.y + r.h), want = over < 0 ? 0 : over - row0;
      // Rows only shift as far as every clip still has a track of its kind.
      let shift = want;
      while (shift && !picked.every((x) => { const t = p.tracks[p.tracks.indexOf(x.track) + shift]; return t && t.kind === x.track.kind && !t.locked; })) shift -= Math.sign(shift);
      moved = new Map(picked.map((x) => [copy ? `copy${x.clip.id}` : x.clip.id, { clip: x.clip, at: x.clip.at + d, row: p.tracks.indexOf(x.track) + shift }]));
      act.clips = moved; act.line = s.line;
      if (n.x > n.W - 24) scrollBy(12); else if (n.x < 16) scrollBy(-12);
      redraw();
    },
    up() {
      if (!moved) { if (!e.shiftKey && !e.ctrlKey && picked.length > 1 && at.clip) select([at.clip.id]); return; }
      const list = [...moved.values()];
      act.clips = null;
      if (!copy && list.every((m) => m.at === m.clip.at && p.tracks[m.row].clips.includes(m.clip))) return;
      checkpoint(copy ? 'Duplicate' : 'Move');
      const placed = list.map((m) => { let c = m.clip; if (copy) c = freshIds(p, structuredClone(m.clip)); else { const f = findClip(p, c.id); f.track.clips.splice(f.track.clips.indexOf(c), 1); } return { c, at: m.at, track: p.tracks[m.row] }; });
      for (const { c, at: t, track } of placed) { c.at = t; placeClip(p, track, c); }
      select(placed.map((x) => x.c.id));
      changed('doc');
    },
  };
}
function keyDrag(k) {
  let from = k.t, begun = false;
  setTime(k.clip.at + k.t);
  return {
    move(n) {
      const to = Math.max(0, Math.min(k.clip.length, snapFrame(n.t, ed.project.rate) - k.clip.at));
      if (to === from) return;
      if (!begun) { begun = true; checkpoint('Move Keyframe'); }
      if (keyTimes(k.clip).includes(to)) return;
      eachValue(k.clip, (o, key) => { if (isAnimated(o[key])) o[key] = { k: o[key].k.map((x) => (x[0] === from ? [to, x[1], x[2]] : x)).sort((a, b) => a[0] - b[0]) }; });
      from = to;
      changed('doc');
    }, up() {},
  };
}
function marquee(at, e) {
  const was = e.shiftKey || e.ctrlKey ? [...ed.sel] : [];
  if (!was.length) select([]);
  const from = scrolled().top;
  return {
    follow: 'box',
    move(n) {
      const x = xOf(at.t), y = at.y + from - scrolled().top;   // where it began, now
      const b = act.box = [Math.min(x, n.x), Math.min(y, n.y), Math.max(x, n.x), Math.max(y, n.y)], hit = [];
      for (const r of rows()) if (r.y < b[3] && r.y + r.h > b[1] && !r.track.locked) for (const c of r.track.clips) if (r.y + heightOf(c, r.base) > b[1] && xOf(c.at) < b[2] && xOf(endOf(c)) > b[0]) hit.push(c.id);
      select([...new Set([...was, ...hit])]);
      redraw();
    }, up() {},
  };
}
function begin(at, e) {
  const p = ed.project;
  if (at.y < RULER) {
    if (ed.range && !grabs(at)) for (const i of [0, 1]) if (Math.abs(xOf(ed.range[i]) - at.x) < 6) return area(at, i);
    return highlights(at) ? highlighter(at, e) : scrub(at, e);
  }
  const rowsOwn = inUnder(at, 'pressUnder', e);
  if (rowsOwn) return rowsOwn[0] || null;
  letUnder();
  if (pressButton(at)) return null;
  const tool = currentTool()?.timeline;
  if (tool?.down) { const own = tool.down({ ...at, ...near(at), snapped, trimmer, event: e, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey }); if (own !== undefined) return own; }
  const item = pressItem(at, e);
  if (item) return item;
  if (at.track?.locked) return null;
  const k = keyUnder(at);
  if (k) return keyDrag(k);
  const n = near(at);
  if (!n.clip) return marquee(at, e);
  if (e.shiftKey || e.ctrlKey) { select([n.clip.id], true); if (!ed.sel.has(n.clip.id)) return null; } else if (!ed.sel.has(n.clip.id)) select([n.clip.id]);
  if (n.edge) { const t = e.altKey && n.clip.comp ? stretcher(n.clip, n.edge) : trimmer(n.clip, n.edge), grab = at.t - (n.edge === 'in' ? n.clip.at : endOf(n.clip)); return { move: (m) => { if (Math.abs(m.x - at.x) > 1) t.move(m, grab); }, up: t.up }; }
  void p;
  return mover({ ...at, clip: n.clip }, e);
}
// While a box (or a keyframe) is dragged: the timeline follows the pointer at its edge, and the
// drag takes in what has come into sight, by the wheel too.
function following(own, where, last) {
  let was = scrolled();
  const step = () => {
    if (act !== own) return;
    if (last.moved) follow(where(last.e), own.follow === 'box');
    const now = scrolled();
    if (now.left !== was.left || now.top !== was.top) { was = now; own.move(where(last.e), last.e); redraw(); }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
export function pointer(canvas) {
  let last = null;
  const where = (e) => ({ ...placeOf(e), W: canvas.clientWidth });
  canvas.addEventListener('pointerdown', (e) => {
    document.activeElement?.blur?.();
    if (e.button === 1) { canvas.setPointerCapture(e.pointerId); let x = e.clientX, y = e.clientY; act = { move: (n, m) => { scrollBy(x - m.clientX, y - m.clientY); x = m.clientX; y = m.clientY; }, up() {} }; return; }
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    act = begin(where(e), e) || null;
    if (act?.follow) { last = { e, x: e.clientX, y: e.clientY, moved: false }; following(act, where, last); }
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    const at = where(e);
    if (act) { if (act.follow && last) { last.e = e; last.moved ||= Math.hypot(e.clientX - last.x, e.clientY - last.y) > 5; } act.move?.(at, e); redraw(); return; }
    const own = inUnder(at, 'hoverUnder');
    if (own) { canvas.style.cursor = own[0] || 'default'; return; }
    const tool = currentTool()?.timeline;
    if (at.y >= RULER && tool?.hover) { const c = tool.hover({ ...at, ...near(at), snapped }); redraw(); if (c) { canvas.style.cursor = c; return; } }
    const over = hoverItem(at, canvas);
    if (over) { canvas.style.cursor = over; return; }
    canvas.style.cursor = at.y < RULER ? (grabs(at) ? 'ew-resize' : highlights(at) ? 'text' : 'default') : keyUnder(at) ? 'pointer' : near(at).edge && !at.track?.locked ? 'ew-resize' : 'default';
  });
  const up = () => { const a = act; if (!a) return; a.up?.(); act = null; redraw(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', (e) => { if (!inUnder(where(e), 'openUnder') && !currentTool()?.timeline?.down && !openItem(where(e), e) && !openClip(where(e))) openTrack(where(e)); });
  canvas.addEventListener('pointerleave', () => { currentTool()?.timeline?.leave?.(); redraw(); });
}
export const menuItem = (label, id) => [label, canRun(id) ? () => run(id) : null];
// The rows of a menu in the menu bar, as a submenu's.
const rowsOf = (list) => list.map((m) => (m.type === 'separator' ? null : m.submenu ? [words(m.label), null, rowsOf(m.submenu)] : [`${m.checked ? '✓ ' : ''}${words(m.label)}`, m.enabled === false ? null : () => run(m.id)]));
const words = (l) => String(l).replace(/&(&?)/g, '$1');
function submenu(...path) {
  let list = menuTree();
  for (const name of path) list = list.find((m) => m.submenu && words(m.label) === name)?.submenu || [];
  return list.length ? [[path.at(-1), null, rowsOf(list)]] : [];
}
function modes() {
  const list = selectedClips().filter((c) => trackOf(ed.project, c)?.kind === 'picture'), now = list[0]?.blend || 'normal';
  return list.length ? [['Blending Mode', null, BLENDS.map(([v, t]) => [`${v === now ? '✓ ' : ''}${t}`, () => { checkpoint('Blending Mode'); for (const c of list) c.blend = v; changed('doc'); }])]] : [];
}
const placeAt = (x) => tOf(x - hold().getBoundingClientRect().left);
export function clipMenu(x, y, clip = null) {
  const item = menuItem, t = placeAt(x), more = clipRows(clip, t), last = clipRowsEnd(clip);
  popup(x, y, [...spanRows({ t, clip, track: clip && trackOf(ed.project, clip) }), ...more, ...(more.length ? [null] : []), ...submenu('Clip', 'Transform'), ...modes(), ...submenu('Effects & Presets'), null, item('Cut', 'edit.cut'), item('Copy', 'edit.copy'), item('Paste', 'edit.paste'), item('Duplicate', 'edit.duplicate'), null, item('Split at Playhead', 'clip.split'), item('Trim Start to Playhead', 'clip.trim-in'), item('Trim End to Playhead', 'clip.trim-out'), null, item('Move Up', 'clip.move-up'), item('Move Down', 'clip.move-down'), item('Move to Start', 'clip.move-start'), null, item('Speed…', 'clip.speed'), item('Rename…', 'clip.rename'), item('Detach Audio', 'clip.detach-audio'), item('Replace Media…', 'clip.replace'), null, ...last, ...(last.length ? [null] : []), item('Delete', 'edit.delete'), item('Ripple Delete', 'edit.ripple-delete')]);
}
void secs;
