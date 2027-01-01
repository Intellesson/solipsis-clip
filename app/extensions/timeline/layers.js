// Items extensions put on the timeline's tracks (api.timeline.layer), as bars
// the user can pick, move, trim, copy and delete. An extension says what its
// items are and what a change does to them; the rest is done here, once: hit
// testing, locked tracks, snapping, undo, and Edit > Cut, Copy, Paste,
// Duplicate and Delete.
//
// layer: { id, name, items(), set?(item, { at, length }), duplicate?(item) -> key,
//   remove?(item), copy?(item) -> data, paste?(data, t) -> key, open?(item, x, y),
//   menu?(item) -> popup() items, pick?(item), begin?(item) (a drag of it starts), setKey?(item, k, t) -> k }
// item: { key, clip or track (an id), at, length, row?, color?, tip?, off?, min?, max?,
//   y?, h?, room?, point?, wide?, line?, fine?, label?, keys?: [{ t, k }], dim?, still?, loose?, from?, to? }
//   Times are the timeline's, in ticks. An item of a clip stays within it. y and h put it
//   that many pixels down the track instead of in a row; keys are its keyframes, still
//   can't be picked, loose may leave its clip (min and max say how far), from and to are
//   what can be seen of it. room: it is in what its layer's room() makes under the clip's name. point:
//   it is one moment, drawn as a flag; wide is how many pixels its name may take (of a bar too). line:
//   drawn down the clip at its ends. fine: not kept to whole frames.
// A layer may also have a say in the clips themselves (pre-comps do): height(clip, base) ->
//   pixels, sheet(ctx, clip, place) drawn on the clip, buttons(clip) -> [{ icon, on, tip,
//   run }] in its title, clipMenu(clip) -> popup() items (clipMenuEnd: before Delete), openClip(clip) for a double-click,
//   room(clip) -> pixels kept free under the clip's name, whatever else is in it moving down, tall(track) ->
//   how tall a track without clips must be, snaps() -> [{ at, clip, key }], places other things snap to.
//   spanMenu([from, to], at) -> popup() items for a right-click inside the stretch highlighted on the ruler,
//   trackMenu(track, t) -> popup() items for a right-click on a track where no clip is, openTrack(at) -> true for a
//   double-click there; clipMenu is given the time clicked too.
// And it may have rows of its own under a track's clips (keyframe-rows does): under(track) -> pixels,
//   drawUnder(ctx, track, { y, h, W, css }), underKey(track) (a string that changes when what is beside
//   them must be made again) with underHead(track) -> an element, and for the pointer there pressUnder(at),
//   hoverUnder(at) -> a cursor, menuUnder(at, x, y), openUnder(at), at.under being the place in the rows.
//   trackButtons(track) -> [{ icon, on, title, run, label?, open? }] (label a word before the icon) go before the track's name, holdsKeys(clip) says its
//   keyframes are shown there, let() that something else was pressed, and edit(what) -> true takes an Edit command.

import { ed, changed, checkpoint, select, undo } from '/js/editor.js';
import { timelineLayers } from '/js/registry.js';
import { findClip, endOf } from '/js/model.js';
import { frameTicks } from '/js/time.js';
import { popup } from '/js/popup.js';
import { flash } from '/js/app.js';
import { rows, xOf, tOf, snapped, redraw, RULER } from './index.js';
import { dragging } from './edit.js';
import { highlighted, highlight } from './highlight.js';

const TOP = 16, FOOT = 15, STEP = 8;       // under the clip's name, over its keyframes
let picked = null, hovered = null;         // { layer, key }
let copied = null;                         // { layer, data }: what Paste puts back, until a clip is copied
const say = (id, err) => { console.error(`${id}:`, err); return null; };
const trackOf = (it) => (it.clip ? findClip(ed.project, it.clip)?.track : ed.project.tracks.find((t) => t.id === it.track)) || null;
const same = (a, b) => !!a && !!b && a.layer === b.layer && a.key === b.key;

function itemsOf(id) {
  const l = timelineLayers.get(id);
  try { return (l?.items() || []).filter((it) => it && Number.isFinite(it.at) && Number.isFinite(it.length)); } catch (err) { say(id, err); return []; }
}
// What every layer that has the part says of it.
const ask = (part, ...a) => timelineLayers.entries().filter(([, l]) => l[part]).map(([id, l]) => { try { return l[part](...a); } catch (err) { return say(id, err); } }).filter(Boolean);
export const roomOf = (clip) => ask('room', clip).reduce((a, b) => a + b, 0);
export const heightOf = (clip, base) => Math.max(base, ...ask('height', clip, base)) + roomOf(clip);
export const tallest = (track, base) => Math.max(base, ...ask('tall', track));
export const snapSpots = () => ask('snaps').flat();
export const clipRows = (clip, t) => (clip ? ask('clipMenu', clip, t).flat() : []);
// For the highlighted stretch, when the right-click was inside it.
// The clips wholly inside the stretch highlighted, on tracks that aren't locked.
const inSpan = ([a, b]) => ed.project.tracks.filter((t) => !t.locked).flatMap((t) => t.clips).filter((c) => c.at >= a && endOf(c) <= b);
export function spanRows(at) {
  const s = highlighted(); if (!s || at.t < s[0] || at.t > s[1]) return [];
  return [...ask('spanMenu', s, at).flat(), ['Select All in Highlight', () => { const l = inSpan(s); select(l.map((c) => c.id)); if (!l.length) flash('No clip lies wholly inside the highlight.'); }], ['Clear Highlight', () => { highlight(); changed('view'); }], null];
}
export const trackMenuRows = (track, t) => ask('trackMenu', track, t).flat();
export const openTrack = (at) => !at.clip && !!at.track && at.y >= RULER && ask('openTrack', at).length > 0;
export const clipRowsEnd = (clip) => (clip ? ask('clipMenuEnd', clip).flat() : []);
export const openClip = (at) => !!at.clip && ask('openClip', at.clip).length > 0;

// ---------- under the clips ----------
const undersOf = (track) => { let y = 0; return timelineLayers.entries().filter(([, l]) => l.under).map(([id, l]) => { let h = 0; try { h = l.under(track) || 0; } catch (err) { say(id, err); } const r = { id, l, y, h }; y += h; return r; }).filter((u) => u.h > 0); };
export const underHeight = (track) => undersOf(track).reduce((n, u) => n + u.h, 0);
export const underKey = (track) => JSON.stringify([ask('trackButtons', track).flat().map((b) => [b.title, b.on, b.label]), ask('underKey', track)]);
export const underHeads = (track) => undersOf(track).filter((u) => u.l.underHead).map((u) => { try { return u.l.underHead(track); } catch (err) { return say(u.id, err); } }).filter(Boolean);
export const trackButtons = (track) => ask('trackButtons', track).flat();
export const holdsKeys = (clip) => ask('holdsKeys', clip).length > 0;
export function drawUnder(g, row, W, css) { for (const u of undersOf(row.track)) { g.save(); g.beginPath(); g.rect(0, row.y + row.clips + u.y, W, u.h); g.clip(); try { u.l.drawUnder(g, row.track, { y: row.y + row.clips + u.y, h: u.h, W, css }); } catch (err) { say(u.id, err); } g.restore(); } }
// Calls a layer's part when at is in its rows: [what it gave], or null when at isn't in any.
export function inUnder(at, part, ...a) {
  const row = at.y >= RULER && at.track && rows().find((r) => r.track === at.track), off = row ? at.y - row.y - row.clips : -1;
  const u = off >= 0 && undersOf(at.track).find((q) => off >= q.y && off < q.y + q.h);
  if (!u) return null;
  try { return [u.l[part]?.({ ...at, under: off - u.y, top: row.y + row.clips + u.y }, ...a)]; } catch (err) { return [say(u.id, err)]; }
}
export function letUnder() { ask('let'); }

// ---------- on the clips ----------
const BUTTON = 17;
// The buttons in a clip's title, from its right end, as many as there is room for.
function buttonsOf(clip, x, w, W) {
  const right = Math.min(x + w, W) - 8, left = Math.max(0, x), list = ask('buttons', clip).flat();
  return list.slice(0, Math.max(0, Math.floor((right - left - 12) / BUTTON))).map((b, i) => ({ ...b, x: right - (i + 1) * BUTTON }));
}
export function drawSheet(g, clip, place) {
  if (!timelineLayers.values().some((l) => l.sheet || l.buttons)) return;
  const room = roomOf(clip);
  g.save(); ask('sheet', g, clip, { ...place, y: place.y + room, h: place.h - room }); g.restore();
  for (const b of buttonsOf(clip, place.x, place.w, place.W)) {
    g.save(); g.translate(b.x + 2.5, place.y + 2.5);
    g.fillStyle = b.on ? 'rgba(255,255,255,0.92)' : 'rgba(0,0,0,0.42)'; g.beginPath(); g.roundRect(-1.5, -0.5, 15, 13, 3); g.fill();
    g.strokeStyle = b.on ? '#14233a' : '#fff'; g.lineWidth = 1.3; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(b.icon)); g.restore();
  }
}
function buttonAt(at) {
  if (!at.clip || at.y < RULER) return null;
  const row = rows().find((r) => r.track === at.track), x = xOf(at.clip.at);
  if (at.y > row.y + 16) return null;
  return buttonsOf(at.clip, x, xOf(endOf(at.clip)) - x, at.W ?? Infinity).find((b) => at.x >= b.x && at.x < b.x + BUTTON) || null;
}
export function pressButton(at) { const b = buttonAt(at); if (b) b.run(); return !!b; }

// Every item where it is on screen; those of a clip being moved go along with it.
function shown() {
  const list = rows(), out = [], moving = dragging()?.clips;
  for (const id of timelineLayers.ids()) for (const it of itemsOf(id)) {
    for (const gone of [it.clip && moving?.get(it.clip), it.clip && moving?.get(`copy${it.clip}`)].filter((g, i) => !i || g)) {
      const row = gone ? list[gone.row] : list.find((r) => r.track === trackOf(it));
      if (!row) continue;
      const lanes = Math.max(1, Math.floor((row.base - TOP - FOOT + 1) / STEP)), on = gone?.clip || (it.clip && findClip(ed.project, it.clip)?.clip), y = row.y + (on && !it.room ? roomOf(on) : 0) + (it.h ? it.y : TOP + Math.min(it.row || 0, lanes - 1) * STEP), dx = gone ? xOf(gone.at) - xOf(gone.clip.at) : 0;
      const a = xOf(it.at) + dx, b = it.point ? a + (it.wide || 8) : xOf(it.at + it.length) + dx;
      out.push({ layer: id, key: it.key, it, dx, locked: row.track.locked, x0: a, x1: b, y0: y, y1: y + (it.h || STEP) - 1, foot: row.y + (on ? heightOf(on, row.base) : row.clips) - 2, l: it.from === undefined ? -1e6 : xOf(it.from) + dx, r: it.to === undefined ? 1e6 : xOf(it.to) + dx });
    }
  }
  return out;
}
export function itemAt(x, y, still = false) {
  if (y < RULER) return null;
  const s = shown().findLast((q) => (still || !q.it.still) && y >= q.y0 - 1 && y <= q.y1 + 1 && x >= Math.max(q.l, q.x0 - 3) && x <= Math.min(q.r, Math.max(q.x1, q.x0 + 3) + 3));
  if (!s) return null;
  const key = !s.it.still && timelineLayers.get(s.layer).setKey && s.it.keys?.find((k) => Math.abs(xOf(k.t) - x) < 5 && x - s.x0 > 4 && s.x1 - x > 4);
  if (key) return { ...s, part: 'key', k: key };
  const wide = !s.it.off && !s.it.point && s.x1 - s.x0 > 14 && !!timelineLayers.get(s.layer).set;
  return { ...s, part: wide && x - s.x0 < 5 ? 'in' : wide && s.x1 - x < 5 ? 'out' : 'body' };
}
// The picked item as it is now, or null once it is gone or its track locked.
export function pickedItem() {
  const layer = picked && timelineLayers.get(picked.layer), it = layer && itemsOf(picked.layer).find((q) => q.key === picked.key);
  return it && !trackOf(it)?.locked ? { layer, id: picked.layer, it } : null;
}
export function dropPick() { if (picked) { picked = null; redraw(); } }
function pick(id, key) {
  picked = { layer: id, key };
  const now = pickedItem();
  if (!now) return;
  if (now.it.clip && !(ed.sel.size === 1 && ed.sel.has(now.it.clip))) select([now.it.clip]);
  try { now.layer.pick?.(now.it); } catch (err) { say(id, err); }
  redraw();
}
// The selection moved to another clip: the item is let go.
export function followSelection() { const it = pickedItem()?.it; if (picked && (!it || (it.clip && !ed.sel.has(it.clip)))) dropPick(); }

// How wide a name comes out on a bar h tall.
let family = '', pen = null; const widths = new Map();
export function nameWidth(name, h) {
  const key = `${h} ${name}`;
  if (!widths.has(key)) { pen ||= new OffscreenCanvas(1, 1).getContext('2d'); pen.font = `${Math.min(12, h - 3.5)}px ${family || 'sans-serif'}`; if (widths.size > 5000) widths.clear(); widths.set(key, pen.measureText(name).width); }
  return widths.get(key);
}
export function drawItems(g, W, H) {
  const now = g.font.replace(/^.*?px\s*/, '');
  if (now !== family) { family = now; widths.clear(); redraw(); }
  g.save(); g.beginPath(); g.rect(0, RULER, W, H); g.clip();
  const all = shown();
  for (const s of all) if (s.it.point || s.it.line) drawLines(g, s, W);   // under every name
  for (const s of all) {
    if (Math.max(Math.min(s.x1, s.r), s.it.wide ? s.x0 + s.it.wide : -9) < -2 || Math.max(s.x0, s.l) > W + 2) continue;
    if (s.it.h) { drawBar(g, s); continue; }
    const w = Math.max(3, s.x1 - s.x0), mine = same(s, picked) && !s.locked, over = same(s, hovered), color = /^#[0-9a-f]{6}$/i.test(s.it.color) ? s.it.color : '#5ec8ff';
    g.globalAlpha = s.locked ? 0.45 : over ? 1 : 0.9;
    g.beginPath(); g.roundRect(s.x0 + 0.5, s.y0 + 0.5, w - 1, STEP - 2, 2);
    g.fillStyle = s.it.off ? 'rgba(0,0,0,0.35)' : color; g.fill();
    g.lineWidth = mine ? 1.6 : 1; g.strokeStyle = mine ? '#fff' : s.it.off ? color : 'rgba(0,0,0,0.6)'; g.stroke();
    if ((mine || over) && w > 14 && !s.it.off && timelineLayers.get(s.layer)?.set) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(s.x0 + 2, s.y0 + 2, 1.5, STEP - 4); g.fillRect(s.x0 + w - 3.5, s.y0 + 2, 1.5, STEP - 4); }
  }
  g.restore();
}
// An item with a height of its own: a slim bar with its name and keyframes.
function drawBar(g, s) {
  const { it } = s, h = it.h - 1.5, w = Math.max(2, s.x1 - s.x0), mine = same(s, picked) && !s.locked, over = same(s, hovered) && !it.still, l = Math.max(s.l, s.x0, -4);
  g.save();
  g.beginPath(); g.rect(s.l, s.y0 - 1, s.r - s.l, it.h + 2); g.clip();
  g.globalAlpha = it.dim || s.locked ? 0.4 : 1;
  if (it.point || it.line) { drawFlag(g, s, h, w, mine, over); g.restore(); return; }
  g.beginPath(); g.roundRect(s.x0 + 0.5, s.y0 + 0.5, w - 1, h - 1, 2);
  g.fillStyle = CSS.supports('color', it.color) ? it.color : '#5ec8ff'; g.fill();
  g.lineWidth = mine ? 1.6 : 1; g.strokeStyle = mine ? '#fff' : over ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.28)'; g.stroke();
  if (it.label && Math.min(s.x1, s.r) - l > 18) { g.save(); g.beginPath(); g.rect(l, s.y0, Math.min(s.x1, s.r) - l - 3, it.h); g.clip(); g.fillStyle = '#fff'; g.font = g.font.replace(/^[\d.]+px/, `${Math.min(12, it.h - 3.5)}px`); g.textBaseline = 'middle'; g.fillText(it.label, l + 4, s.y0 + h / 2 + 0.5); g.restore(); }
  for (const k of it.keys || []) { const x = xOf(k.t) + s.dx, y = s.y0 + h / 2, r = 3; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fillStyle = '#ffe28a'; g.fill(); g.strokeStyle = '#111'; g.lineWidth = 1; g.stroke(); }
  g.restore();
}

// A label's line down the clip, where it is to the pixel, one at each end of a bar with a tint between.
function drawLines(g, s, W) {
  const x = Math.round(s.x0), end = s.it.point ? x : Math.round(s.x1), a = Math.max(x, -2), b = Math.min(end, W + 2);
  if (b < -1 || a > W + 1) return;
  g.save(); g.beginPath(); g.rect(s.l, s.y0, s.r - s.l, s.foot - s.y0); g.clip(); if (s.locked || s.it.dim) g.globalAlpha = 0.4;
  if (b > a) { g.save(); g.globalAlpha *= 0.22; g.fillStyle = s.it.color; g.fillRect(a, s.y0, b - a, s.foot - s.y0); g.restore(); }
  for (const l of end > x ? [x, end - 1] : [x]) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(l - 1, s.y0, 3, s.foot - s.y0); g.fillStyle = '#fff'; g.fillRect(l, s.y0, 1, s.foot - s.y0); }
  g.restore();
}
// Its name, on a flag or a bar.
function drawFlag(g, s, h, w, mine, over) {
  const { it } = s, x = Math.round(s.x0), color = CSS.supports('color', it.color) ? it.color : '#5ec8ff', wide = it.wide || w, end = Math.round(s.x1);
  g.fillStyle = color;
  if (!it.point) {
    g.save(); g.globalAlpha *= 0.75; g.fillRect(x, s.y0, Math.max(1, end - x), h); g.restore();
  } else { g.beginPath(); g.roundRect(x, s.y0, wide - 1, h, [0, 3, 3, 0]); g.fill(); }
  g.fillStyle = '#fff'; g.fillRect(x, s.y0, 1, h);
  if (mine || over) { g.lineWidth = mine ? 1.6 : 1; g.strokeStyle = mine ? '#fff' : 'rgba(255,255,255,0.75)'; g.strokeRect(x + 0.5, s.y0 + 0.5, Math.max(2, (it.point ? wide - 1 : end - x) - 1), h - 1); }
  if (!it.label || wide < 12) return;
  // The name of a region wider than the view stays in sight.
  const l = it.point ? x : Math.max(x, Math.min(0, end - wide));
  g.beginPath(); g.rect(l, s.y0 - 1, Math.max(wide - 2, it.point ? 0 : end - l - 2), h + 2); g.clip();
  g.fillStyle = '#fff'; g.font = `${Math.min(12, it.h - 3.5)}px ${family}`; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 2; g.fillText(it.label, l + 4, s.y0 + h / 2 + 0.5);
}

// A press at (x, y): picks the item there, and gives the drag. Undefined when there is none.
export function pressItem(at, e) {
  const s = itemAt(at.x, at.y);
  if (!s || s.locked) { dropPick(); return undefined; }
  pick(s.layer, s.key);
  const layer = timelineLayers.get(s.layer), was = { ...s.it }, t0 = at.t, least = Math.round(frameTicks(ed.project.rate)), copy = e.altKey && s.part === 'body' && !!layer.duplicate;
  if (s.part === 'key') return keyDrag(s, layer);
  if (!layer.set || s.it.off) return { move() {}, up() {} };
  const clip = was.clip && findClip(ed.project, was.clip)?.clip, within = clip && !was.loose, lo = Math.max(within ? clip.at : 0, copy ? 0 : was.min ?? 0), hi = Math.min(within ? endOf(clip) : Infinity, copy ? Infinity : was.max ?? Infinity);
  let begun = false, key = s.key;
  return {
    move(n) {
      if (!begun && Math.abs(n.x - at.x) < 3) return;
      try {
        if (!begun) { begun = true; layer.begin?.(was); checkpoint(`${copy ? 'Duplicate' : s.part === 'body' ? 'Move' : 'Trim'} ${layer.name}`); if (copy) { key = layer.duplicate(was) ?? key; pick(s.layer, key); } }
        const d = tOf(n.x) - t0, out = new Set(layer.snaps ? [key] : clip ? [clip.id] : []), snap = (t, lengths) => { const got = snapped(t, out, lengths, was.fine); this.line = got.line; return got; }, end = was.at + was.length;
        let a = was.at, b = end;
        if (s.part === 'body') { a = Math.max(lo, Math.min(hi - was.length, snap(was.at + d, [0, was.length]).t)); b = a + was.length; }
        else if (s.part === 'in') a = Math.max(lo, Math.min(end - least, snap(was.at + d).t));
        else b = Math.min(hi, Math.max(was.at + least, snap(end + d).t));
        const it = itemsOf(s.layer).find((q) => q.key === key);
        // set() may name the item anew (an index that changed).
        if (it) { key = layer.set(it, { at: a, length: b - a }) ?? key; picked = { layer: s.layer, key }; changed('doc'); }
      } catch (err) { say(s.layer, err); }
    },
    up() {},
  };
}
// One of an item's keyframes, along with the others there.
function keyDrag(s, layer) {
  let k = s.k.k, begun = false;
  return {
    move(n) {
      if (!begun && Math.abs(n.x - xOf(s.k.t)) < 3) return;
      const it = itemsOf(s.layer).find((q) => q.key === s.key);
      if (!it) return;
      const got = snapped(Math.max(it.at, Math.min(it.at + it.length, tOf(n.x))), new Set([s.key]));
      try { if (!begun) { begun = true; checkpoint('Move Keyframe'); } k = layer.setKey(it, k, got.t) ?? k; this.line = got.line; changed('doc'); } catch (err) { say(s.layer, err); }
    },
    up() {},
  };
}
export function hoverItem(at, canvas) {
  const b = buttonAt(at), all = b ? null : itemAt(at.x, at.y, true), s = all?.it.still ? null : all, was = hovered;
  hovered = s && !s.locked ? { layer: s.layer, key: s.key } : null;
  const tip = b ? b.tip : all ? String(all.it.tip || timelineLayers.get(all.layer).name) : '';
  if (canvas.title !== tip) canvas.title = tip;
  if (!!was !== !!hovered || (was && !same(was, hovered))) redraw();
  if (b) return 'pointer';
  return s ? (s.part === 'key' ? 'pointer' : s.locked || s.it.off || !timelineLayers.get(s.layer).set ? 'default' : s.part === 'body' ? 'grab' : 'ew-resize') : null;
}
export function openItem(at, e) {
  if (buttonAt(at)) return true;
  const s = itemAt(at.x, at.y, true), layer = s && !s.locked && timelineLayers.get(s.layer);
  if (!layer?.open) return false;
  pick(s.layer, s.key);
  try { layer.open(s.it, e.clientX, e.clientY); } catch (err) { say(s.layer, err); }
  return true;
}
export function itemMenu(at, e, item) {
  const s = itemAt(at.x, at.y);
  if (!s || s.locked) { dropPick(); return false; }
  pick(s.layer, s.key);
  const layer = timelineLayers.get(s.layer), own = (layer.menu?.(s.it) || []);
  popup(e.clientX, e.clientY, [...spanRows(at), ...own, ...(own.length ? [null] : []), item('Cut', 'edit.cut'), item('Copy', 'edit.copy'), item('Paste', 'edit.paste'), item('Duplicate', 'edit.duplicate'), null, item('Delete', 'edit.delete')]);
  return true;
}

// Edit's commands, for the picked item: true when they were about one.
export function editItem(what) {
  if (ask('edit', what).length) return true;
  if (what === 'paste') {
    const layer = copied && timelineLayers.get(copied.layer);
    if (!layer?.paste) return false;
    checkpoint(`Paste ${layer.name}`);
    const key = layer.paste(structuredClone(copied.data), ed.t);
    changed('doc');
    // Nowhere to put it: nothing changed, so no step of undo either.
    if (key === undefined || key === null) undo(); else pick(copied.layer, key);
    return true;
  }
  const now = pickedItem();
  if (!now) { if (what === 'copy' || what === 'cut') copied = null; return false; }
  const { layer, id, it } = now;
  if (what === 'copy' || what === 'cut') { if (layer.copy) copied = { layer: id, data: structuredClone(layer.copy(it)) }; if (what === 'copy') return true; }
  if (what === 'duplicate') { if (layer.duplicate) { checkpoint(`Duplicate ${layer.name}`); const key = layer.duplicate(it); changed('doc'); pick(id, key); } return true; }
  if (layer.remove && (what === 'delete' || layer.copy)) { checkpoint(`${what === 'cut' ? 'Cut' : 'Delete'} ${layer.name}`); layer.remove(it); picked = null; changed('doc'); }
  return true;
}
