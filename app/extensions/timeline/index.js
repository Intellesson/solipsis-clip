// The timeline: a canvas with the ruler and the clips, and the tracks' own
// buttons beside it. Tools may take over its clicks (a tool's timeline: { down,
// move, up, draw }); otherwise clips are selected, moved and trimmed here
// (edit.js). Commands on clips are in commands.js, what extensions put on the
// tracks in layers.js.

import { ed, changed, checkpoint, setTime, select, endTime } from '/js/editor.js';
import { trackSpot, endOf, keyTimes, mediaOf } from '/js/model.js';
import { trackName, trackKinds, addTrackOf } from '/js/track-names.js';
import { secs, ticks, snapFrame, timecode, fpsOf, frameTicks, atFrame } from '/js/time.js';
import { thumb, isMissing } from '/js/media.js';
import { transitions, timelineMarks, timelineButtons } from '/js/registry.js';
import { currentTool } from '/js/toolbar.js';
import { popup } from '/js/popup.js';
import { seek } from '/js/player.js';
import { ID } from '/js/brand.js';
import { handle, rowTall } from '/js/playhead.js';
import { untouched, addMedia, makeDropped, addEffect, addTransition, presetOf } from '/js/apply.js';
import { confirm } from '/js/dialog.js';
import { question } from '/js/asking.js';
import { highlight, highlighted, drawHighlight } from './highlight.js';
import { pointer, dragging, clipMenu, menuItem } from './edit.js';
import { bindComp, mediaIn } from './comp.js';
import { marksFor, shortTime } from './marks.js';
import { bindSwipe } from './swipe.js';
import { soundIn, drawSound } from './sound.js';
import { drawItems, drawSheet, heightOf, roomOf, tallest, itemMenu, followSelection, snapSpots, underHeight, underKey, underHeads, trackButtons, trackMenuRows, spanRows, holdsKeys, drawUnder, inUnder } from './layers.js';
import { addCommands } from './commands.js';

export let RULER = rowTall() + 18;   // two rows: the playhead's, then the one to highlight in
const HEIGHT = { picture: 54, sound: 46, label: 40 }, SNAP = `${ID}.snap`;
const EYE = '<path d="M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.8"/>', NOEYE = '<path d="M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8zM2.5 13.5l11-11"/>';
const SPEAKER = '<path d="M2.5 6v4H5l3.5 3V3L5 6zM10.8 5.8a3 3 0 0 1 0 4.4M12.6 4a5.6 5.6 0 0 1 0 8"/>', MUTED = '<path d="M2.5 6v4H5l3.5 3V3L5 6zM11 6l3.5 4M14.5 6L11 10"/>';
const BIN = '<path d="M3 4.5h10M6.2 4.3V3h3.6v1.3M4.4 4.5l.6 8.5h6l.6-8.5M6.9 7v3.7M9.1 7v3.7"/>';
const UP = '<path d="M8 12.5v-9M4.5 7L8 3.5 11.5 7"/>', DOWN = '<path d="M8 3.5v9M4.5 9L8 12.5 11.5 9"/>';
const LOCK = '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>', OPEN = '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.6-1.3"/>';
const MAGNET = '<path d="M3.5 2.5v5a4.5 4.5 0 0 0 9 0v-5h-3v5a1.5 1.5 0 0 1-3 0v-5zM3.5 5h3M9.5 5h3"/>';
const svg = (d) => `<svg viewBox="0 0 16 16">${d}</svg>`;

let box, canvas, ctx, heads, mark, bar, W = 0, H = 0, top = 0, queued = false;
export let snapOn = true;
try { snapOn = localStorage.getItem(SNAP) !== 'off'; } catch { /* on */ }

// ---------- time and place ----------
export const xOf = (t) => (secs(t) - ed.timeline.left) * ed.timeline.scale;
export const tOf = (x) => ticks(x / ed.timeline.scale + ed.timeline.left);
// A track is as tall as its tallest clip; most are base (a layer's height() asks for more).
const clipsOf = (track) => track.clips.reduce((n, c) => Math.max(n, heightOf(c, HEIGHT[track.kind])), tallest(track, HEIGHT[track.kind]));
const tallOf = (track) => clipsOf(track) + underHeight(track);
// clips: how much of the row's height is the clips'; the rest is rows a layer has under them.
export const rows = () => { let y = RULER - top; return ed.project.tracks.map((track) => { const clips = clipsOf(track), r = { track, y, h: clips + underHeight(track), clips, base: HEIGHT[track.kind] }; y += r.h; return r; }); };
const tall = () => ed.project.tracks.reduce((n, t) => n + tallOf(t), 0);
// t, or the edge, marker, keyframe or playhead within reach of it.
export function snapped(t, out = new Set(), lengths = [0], fine = false) {
  const p = ed.project, frame = fine ? Math.max(0, Math.round(t)) : snapFrame(t, p.rate);
  if (!snapOn) return { t: frame, line: null };
  const spots = [0, ed.t, ...p.markers.map((m) => m.at), ...(ed.range || [])];
  for (const track of p.tracks) for (const c of track.clips) if (!out.has(c.id)) spots.push(c.at, endOf(c));
  for (const s of snapSpots()) if (!out.has(s.key) && !out.has(s.clip)) spots.push(s.at);
  spots.sort((a, b) => a - b);
  let best = null, reach = ticks(8 / ed.timeline.scale);
  for (const l of lengths) {
    let i = 0, hi = spots.length;
    while (i < hi) { const mid = (i + hi) >> 1; if (spots[mid] < t + l) i = mid + 1; else hi = mid; }
    for (const s of [spots[i - 1], spots[i]]) { const d = Math.abs(t + l - s); if (d < reach) { reach = d; best = { t: s - l, line: s }; } }
  }
  return best && best.t >= 0 ? best : { t: frame, line: null };
}
// Where the playhead goes as it is dragged: a frame, or the keyframe it is beside. Zoomed out, a
// frame or two away from one looks the same as on it. scale: the pixels to a second.
export function scrubTo(t, scale = ed.timeline.scale) {
  const frame = snapFrame(Math.max(0, t), ed.project.rate), reach = ticks(7 / scale);
  if (scale / fpsOf(ed.project.rate) >= 4) return frame;   // the frames can be told apart
  let best = null, near = reach;
  for (const mine of [true, false]) {
    for (const track of ed.project.tracks) for (const c of track.clips) {
      if (ed.sel.has(c.id) !== mine || c.at > t + reach || endOf(c) < t - reach) continue;
      for (const k of keyTimes(c)) { const d = Math.abs(c.at + k - t); if (k >= 0 && k <= c.length && d < near) { near = d; best = c.at + k; } }
    }
    if (best !== null) return best;
  }
  return frame;
}
// A ring round a keyframe the playhead is exactly on.
export function ringKey(g, x, y) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.strokeStyle = css['tl-head']; g.lineWidth = 2; g.stroke(); g.lineWidth = 1; }
export function zoom(k, x = null) {
  const at = x ?? Math.max(0, Math.min(W, xOf(ed.t))), t = ed.timeline.left + at / ed.timeline.scale;
  ed.timeline.scale = Math.max(1, Math.min(fpsOf(ed.project.rate) * 120, ed.timeline.scale * k));
  ed.timeline.left = Math.max(0, t - at / ed.timeline.scale);
  redraw();
}
export function fitAll() { const end = secs(endTime()) || 10; ed.timeline.left = 0; ed.timeline.scale = Math.max(1, (W - 40) / end); redraw(); }
export function scrollBy(dx, dy = 0) { ed.timeline.left = Math.max(0, ed.timeline.left + dx / ed.timeline.scale); top = Math.max(0, Math.min(Math.max(0, tall() + RULER + 24 - H), top + dy)); redraw(); }
// Where the timeline is scrolled to: a drag that goes on past the edge measures from it.
export const scrolled = () => ({ left: ed.timeline.left, top });
// Scrolls towards a pointer at the edge or past it, the faster the further out.
export function follow({ x, y }, up = true) {
  const by = (d) => Math.min(26, 3 + d * 0.35), end = xOf(endTime()) + 60;
  const dx = x < 14 ? -by(14 - x) : x > W - 22 ? Math.min(by(x - W + 22), Math.max(0, end - W)) : 0;
  const dy = !up ? 0 : y < RULER + 12 ? -by(RULER + 12 - y) : y > H - 18 ? by(y - H + 18) : 0;
  if (dx || dy) scrollBy(dx, dy);
}
export function setSnap(on) { snapOn = on; try { localStorage.setItem(SNAP, on ? 'on' : 'off'); } catch { /* for now */ } bar.querySelector('.snap').classList.toggle('active', on); }

// ---------- drawing ----------
export const redraw = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); };
const css = {};
function colours() { const s = getComputedStyle(document.documentElement); for (const k of ['bg', 'bg-deep', 'line', 'text', 'muted', 'accent', 'field', 'hover', 'tl-video', 'tl-image', 'tl-audio', 'tl-made', 'tl-text', 'tl-comp', 'tl-head']) css[k] = s.getPropertyValue(`--${k}`).trim(); css.font = `${11 * (parseFloat(s.fontSize) / 12 || 1)}px ${getComputedStyle(document.body).fontFamily}`; css.small = css.font.replace(/^[\d.]+/, (n) => n * 0.9); }
export const colourOf = (c) => css[`tl-${c.comp ? 'comp' : { video: 'video', image: 'image', audio: 'audio' }[c.kind] || 'made'}`];

function ruler() {
  const p = ed.project, s = ed.timeline.scale, fps = fpsOf(p.rate);
  ctx.fillStyle = css['bg-deep']; ctx.fillRect(0, 0, W, RULER);
  if (ed.range) { const a = xOf(ed.range[0]), b = xOf(ed.range[1]); ctx.fillStyle = css.accent; ctx.globalAlpha = 0.25; ctx.fillRect(a, 0, b - a, RULER); ctx.globalAlpha = 1; ctx.fillRect(a, 0, 3, RULER); ctx.fillRect(b - 3, 0, 3, RULER); }
  const m = marksFor(s, fps), at = (f) => Math.round(xOf(f * frameTicks(p.rate))) + 0.5, from = ed.timeline.left * fps, to = from + (W / s) * fps;
  const each = (step, fn) => { if (step) for (let i = Math.floor(from / step); i * step <= to; i++) fn(i * step); };
  const line = (tall) => (f) => { const x = at(f); ctx.moveTo(x, RULER - tall); ctx.lineTo(x, RULER); }, full = (f, x) => ctx.fillText(timecode(atFrame(f, p.rate) + 2, p.rate), x, rowTall() / 2);
  ctx.fillStyle = css.text; ctx.strokeStyle = css.muted; ctx.font = css.font; ctx.textBaseline = 'middle'; ctx.lineWidth = 1;
  each(m.major, (f) => full(f, at(f) + 4));
  // Zoomed far in, the time at the left edge while none is near it.
  const next = Math.ceil(from / m.major) * m.major;
  if (at(next) > 90 && at(next - m.major) < -70) full(Math.floor(from / m.n) * m.n, 4);
  ctx.fillStyle = css.muted; ctx.font = css.small;
  each(m.sub, (f) => { if (f % m.major) ctx.fillText(shortTime(f, m), at(f) + 3, RULER - 13); });
  ctx.beginPath(); each(m.tick, line(4)); each(m.sub, line(9)); each(m.half, line(9)); each(m.major, line(RULER - 2));
  ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = css.line; ctx.fillRect(0, RULER - 1, W, 1); ctx.fillRect(0, rowTall(), W, 1);
}
function drawClip(c, x, y, h, ghost = false) {
  const p = ed.project, m = mediaOf(p, c), w = Math.max(2, secs(c.length) * ed.timeline.scale), on = ed.sel.has(c.id), left = Math.max(0, x), right = Math.min(W, x + w);
  if (right <= 0 || left >= W) return;
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.75;
  ctx.beginPath(); ctx.roundRect(x + 0.5, y + 1.5, w - 1, h - 3, 3); ctx.clip();
  ctx.fillStyle = m && isMissing(m) ? '#7a2b2b' : colourOf(c); ctx.fillRect(left, y, right - left, h);
  const head = 15 + roomOf(c), body = h - head - 2, second = (px) => (secs(c.in) + ((px - x) / ed.timeline.scale) * c.speed);
  if (m && m.kind !== 'audio' && w > 24) {
    const wide = Math.max(12, (body * m.width) / Math.max(1, m.height));
    for (let i = Math.floor((left - x) / wide); x + i * wide < right; i++) { const im = thumb(m, second(x + i * wide)); if (im) ctx.drawImage(im, x + i * wide, y + head, wide, body); }
  }
  const heard = soundIn(p, c);
  if (heard.length) {
    const alone = m?.kind === 'audio', wave = alone ? body : body * 0.4, base = y + h - 2;
    if (!alone) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(left, base - wave, right - left, wave); }
    ctx.fillStyle = alone ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.75)';
    drawSound(ctx, heard, { left, right, base, tall: wave, secAt: (px) => secs(c.at) + (px - x) / ed.timeline.scale, per: 1 / ed.timeline.scale });
  }
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(left, y, right - left, 15); if (head > 15) { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(left, y + 15, right - left, head - 15); }
  ctx.fillStyle = '#fff'; ctx.font = css.font; ctx.textBaseline = 'middle';
  const fx = c.effects.filter((e) => e.on).length;
  ctx.fillText(`${fx ? 'fx  ' : ''}${c.kind === 'text' && typeof c.data.text === 'string' ? c.data.text.split('\n')[0].slice(0, 80) : c.name || c.kind}${c.speed !== 1 ? `  ${Math.round(c.speed * 100)}%` : ''}`, left + 6, y + 8.5);
  drawSheet(ctx, c, { x, y, w, h, W, dx: x - xOf(c.at), css });
  for (const [t, from] of [[c.transIn, x], [c.transOut, x + w - secs(c.transOut?.length || 0) * ed.timeline.scale]]) if (t) {
    const tw = secs(t.length) * ed.timeline.scale;
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(from, y + head, tw, body);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(from, y + h); ctx.lineTo(from + tw, y + head); ctx.stroke();
    if (tw > 60) { ctx.fillStyle = '#111'; ctx.save(); ctx.beginPath(); ctx.rect(from, y, tw, h); ctx.clip(); ctx.fillText(transitions.get(t.kind)?.name || t.kind, from + 5, y + head + 9); ctx.restore(); }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2;
  if (c.fadeIn) { ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + secs(c.fadeIn) * ed.timeline.scale, y + head); ctx.stroke(); }
  if (c.fadeOut) { ctx.beginPath(); ctx.moveTo(x + w, y + h); ctx.lineTo(x + w - secs(c.fadeOut) * ed.timeline.scale, y + head); ctx.stroke(); }
  ctx.restore();
  ctx.beginPath(); ctx.roundRect(x + 0.5, y + 1.5, w - 1, h - 3, 3);
  ctx.strokeStyle = on ? '#fff' : 'rgba(0,0,0,0.55)'; ctx.lineWidth = on ? 1.6 : 1; ctx.stroke();
  if (!ghost && !holdsKeys(c)) for (const k of keyTimes(c)) { const kx = x + secs(k) * ed.timeline.scale; if (k < 0 || k > c.length) continue; const at = c.at + k === ed.t, r = on ? 4.2 : 3; ctx.beginPath(); ctx.moveTo(kx, y + h - 8 - r); ctx.lineTo(kx + r, y + h - 8); ctx.lineTo(kx, y + h - 8 + r); ctx.lineTo(kx - r, y + h - 8); ctx.closePath(); ctx.fillStyle = at ? css.accent : '#fff'; ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.stroke(); if (at) ringKey(ctx, kx, y + h - 8); }
}
function draw() {
  if (!canvas?.isConnected) return;
  const d = devicePixelRatio;
  W = canvas.clientWidth; H = canvas.clientHeight;
  if (!W || !H) return;
  const row = rowTall(); if (RULER !== row + 18 || bar.style.height !== `${RULER}px`) { RULER = row + 18; bar.style.height = `${RULER}px`; }
  if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); }
  top = Math.max(0, Math.min(top, Math.max(0, tall() + RULER + 24 - H)));
  // Playing: the playhead stays in sight.
  if (ed.playing) { const x = xOf(ed.t); if (x > W - 20 || x < 0) ed.timeline.left = Math.max(0, secs(ed.t) - 40 / ed.timeline.scale); }
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.fillStyle = css['bg-deep']; ctx.fillRect(0, 0, W, H);
  const list = rows(), tops = list.map((r) => r.h).join();
  if (tops !== lastTops) { lastTops = tops; drawHeads(); }   // zooming can make a track taller
  for (const row of list) {
    const { track, y, h, base } = row;
    ctx.fillStyle = track.kind === 'picture' ? css.bg : css.field; ctx.fillRect(0, y, W, h - 1);
    ctx.save();
    if (track.hidden || track.muted) ctx.globalAlpha = 0.4;
    for (const c of track.clips) if (!dragging()?.clips?.has(c.id)) drawClip(c, xOf(c.at), y, heightOf(c, base));
    ctx.restore();
    drawUnder(ctx, row, W, css);
    if (track.locked) { ctx.strokeStyle = css.muted; ctx.globalAlpha = 0.25; ctx.beginPath(); for (let x = -h; x < W; x += 9) { ctx.moveTo(x, y + h); ctx.lineTo(x + h, y); } ctx.save(); ctx.clip(new Path2D(`M0 ${y}H${W}V${y + h}H0Z`)); ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1; }
  }
  const g = dragging();
  if (g?.clips) for (const [, m] of g.clips) { const r = list[m.row]; if (r) drawClip(m.clip, xOf(m.at), r.y, heightOf(m.clip, r.base), true); }
  ruler();
  const end = xOf(endTime());
  if (end < W) { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(Math.max(0, end), RULER, W - end, H); }
  const view = { xOf, tOf, rows: list, W, H, RULER, css };
  for (const [id, fn] of timelineMarks.entries()) { ctx.save(); try { fn(ctx, view); } catch (err) { console.error(`${id}:`, err); } ctx.restore(); }
  drawItems(ctx, W, H);
  drawHighlight(ctx, view);
  if (g?.line != null) { ctx.fillStyle = '#ffd35c'; ctx.fillRect(Math.round(xOf(g.line)), RULER, 1, H); }
  if (g?.box) { const [a, b, c, e] = g.box; ctx.fillStyle = css.accent; ctx.globalAlpha = 0.18; ctx.fillRect(a, b, c - a, e - b); ctx.globalAlpha = 1; ctx.strokeStyle = css.accent; ctx.lineWidth = 1; ctx.strokeRect(a, b, c - a, e - b); }
  if (dropAt !== null) { ctx.fillStyle = '#ffd35c'; ctx.fillRect(Math.round(xOf(dropAt)), RULER, 2, H); drawNew(list); }
  try { currentTool()?.timeline?.draw?.(ctx, view); } catch (err) { console.error(err); }
  const x = Math.round(xOf(ed.t));
  const { half, neck, tall: tip } = handle(), mid = x + 0.75;
  if (x >= -half - 1 && x <= W + half) { ctx.fillStyle = css['tl-head']; ctx.fillRect(x, 0, 1.5, H); ctx.beginPath(); ctx.moveTo(mid - half, 0); ctx.lineTo(mid + half, 0); ctx.lineTo(mid + half, neck); ctx.lineTo(mid, tip); ctx.lineTo(mid - half, neck); ctx.closePath(); ctx.fill(); }
  heads.style.transform = `translateY(${-top}px)`;
  mark.hidden = into === null; if (into !== null) { const y = Math.max(RULER, Math.min(H - 2, into - 1)); ctx.fillStyle = '#ffd35c'; ctx.fillRect(0, y, W, 2); mark.style.top = `${y}px`; }
}
export const hold = () => canvas;

// ---------- extensions' buttons above the tracks ----------
let lastButtons = '';
function drawButtons() {
  const all = [...timelineButtons.entries()], is = (b) => { try { return !!b.on?.(); } catch { return false; } }, key = JSON.stringify(all.map(([id, b]) => [id, b.title, b.label, b.icon, is(b), !!b.menu]));
  const at = bar?.querySelector('.tl-more'); if (!at || (key === lastButtons && at.childElementCount === all.length)) return;
  lastButtons = key;
  at.replaceChildren(...all.map(([id, b]) => {
    const x = document.createElement('button'), on = is(b); x.className = `ic${on ? ' active' : ''}${b.label ? ' worded' : ''}`; x.dataset.id = id; x.innerHTML = svg(b.icon); if (b.label) x.append(b.label); x.title = b.title; if (b.on) x.setAttribute('aria-pressed', on); const menu = () => { const r = x.getBoundingClientRect(); popup(r.left, r.bottom + 2, b.menu()); };
    if (b.menu) { x.classList.add('has-more'); x.setAttribute('aria-haspopup', 'menu'); x.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(); }); }
    x.addEventListener('click', (e) => { const r = x.getBoundingClientRect(); if (b.menu && e.detail && r.right - e.clientX < 10 && r.bottom - e.clientY < 10) menu(); else b.run(); });
    return x;
  }));
}

// ---------- the tracks' buttons ----------
let lastTops = '', lastHeads = '', headsOf = [];
function drawHeads() {
  const key = JSON.stringify(ed.project.tracks.map((t) => [t.id, t.kind, trackName(ed.project, t), t.hidden, t.muted, t.solo, t.locked, tallOf(t), underKey(t)]));
  // Undo puts other objects in their place, alike or not: buttons made for the old ones would change those.
  if (key === lastHeads && headsOf.length === ed.project.tracks.length && headsOf.every((t, i) => t === ed.project.tracks[i])) return;
  lastHeads = key; headsOf = [...ed.project.tracks];
  heads.replaceChildren(...ed.project.tracks.flatMap((t) => {
    const r = document.createElement('div');
    r.className = 'tl-track'; r.dataset.id = t.id; r.style.height = `${clipsOf(t)}px`;
    const name = document.createElement('span');
    name.className = 'tl-name'; name.textContent = name.title = trackName(ed.project, t);
    const b = (what, on, icon, title) => { const x = document.createElement('button'); x.className = `ic${on ? ' on' : ''}`; x.innerHTML = icon.length === 1 ? icon : svg(icon); x.title = title; x.addEventListener('click', () => { checkpoint(title); t[what] = !t[what]; changed('doc'); }); return x; };
    name.addEventListener('click', (e) => { if (t.clips.length) select([...(e.shiftKey || e.ctrlKey ? ed.sel : []), ...t.clips.map((c) => c.id)]); });
    const own = trackButtons(t).map((o) => { const x = document.createElement('button'); x.className = `ic${o.on ? ' on' : ''}`; x.innerHTML = svg(o.icon); if (o.label) { const s = document.createElement('span'); s.textContent = o.label; x.prepend(s); x.classList.add('worded'); } if (o.open !== undefined) x.setAttribute('aria-expanded', o.open); x.title = o.title; x.addEventListener('click', () => o.run()); return x; });
    // The rest in a small grid at the end, the same place for each whatever the track.
    const grid = document.createElement('div'); grid.className = 'tl-grid';
    const mover = (d) => { const x = document.createElement('button'), go = moveOf(t, d); x.className = `ic ${d < 0 ? 'up' : 'down'}`; x.innerHTML = svg(d < 0 ? UP : DOWN); x.title = d < 0 ? 'Move Up' : 'Move Down'; x.disabled = !go; x.addEventListener('click', () => moveOf(t, d)?.()); return x; };
    const grip = document.createElement('span'); grip.className = 'tl-grip'; grip.title = 'Drag to Move Track'; grip.addEventListener('pointerdown', (e) => dragTrack(t, grip, e));
    r.append(grip, ...own, name, grid);
    grid.append(...(t.kind === 'picture' ? [b('hidden', t.hidden, t.hidden ? NOEYE : EYE, t.hidden ? 'Show Track' : 'Hide Track')] : [document.createElement('span')]), ...(t.kind === 'label' ? [document.createElement('span'), document.createElement('span')] : [b('muted', t.muted, t.muted ? MUTED : SPEAKER, t.muted ? 'Unmute Track' : 'Mute Track'), b('solo', t.solo, 'S', 'Solo Track')]), b('locked', t.locked, t.locked ? LOCK : OPEN, t.locked ? 'Unlock Track' : 'Lock Track'));
    const bin = document.createElement('button');
    bin.className = 'ic del'; bin.innerHTML = svg(BIN); bin.title = 'Delete Track'; bin.disabled = ed.project.tracks.length < 2; bin.addEventListener('click', () => deleteTrack(t)); grid.append(mover(-1), mover(1), document.createElement('span'), bin);
    name.addEventListener('dblclick', () => rename(t));
    r.addEventListener('contextmenu', (e) => { e.preventDefault(); trackMenu(e.clientX, e.clientY, t); });
    return [r, ...underHeads(t)];
  }));
}
// The name turns into a field where it is: Enter or a press elsewhere keeps it, Esc doesn't.
function rename(t) {
  const row = rows().find((r) => r.track === t), at = row && Math.min(row.y - RULER, 0) || Math.max(0, row.y + row.clips - H); if (at) scrollBy(0, at);
  const name = heads.querySelector(`.tl-track[data-id="${CSS.escape(t.id)}"] > span.tl-name`); if (!name) return;
  const was = name.textContent, field = document.createElement('input'); let done = false;
  field.className = 'tl-name'; field.value = was; field.maxLength = 200; field.spellcheck = false; field.setAttribute('aria-label', 'Track Name');
  const end = (keep) => {
    if (done) return; done = true;
    const to = field.value.trim(); field.replaceWith(name);
    if (keep && to && to !== was && ed.project.tracks.includes(t)) { checkpoint('Rename Track'); t.name = to; changed('doc'); }
  };
  field.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(e.key === 'Enter'); } });
  field.addEventListener('blur', () => end(true));
  name.replaceWith(field); field.focus({ preventScroll: true }); field.select();
}
const SURE = question('delete-track', 'Ask Before Deleting a Track');
async function deleteTrack(t) {
  const n = t.clips.length || t.labels?.length, what = t.kind === 'label' ? 'label' : 'clip';
  if (ed.project.tracks.length < 2 || !(await confirm(`Delete ${trackName(ed.project, t)}?`, { detail: n ? `${n} ${what}${n > 1 ? 's go' : ' goes'} with it.` : '', ok: 'Delete', again: SURE }))) return;
  const i = ed.project.tracks.indexOf(t); if (i < 0) return;
  checkpoint('Delete Track'); ed.project.tracks.splice(i, 1); select([]); changed('doc');
}
// Moves a track d places down, or up below 0, as far as it may go: among those of its kind, a label track anywhere.
// null where it can't.
function moveOf(t, d) {
  const { tracks } = ed.project, i = tracks.indexOf(t), step = Math.sign(d); let to = i;
  while (i >= 0 && Math.abs(to - i) < Math.abs(d) && tracks[to + step] && (tracks[to + step].kind === t.kind || [t.kind, tracks[to + step].kind].includes('label'))) to += step;
  return to === i ? null : Object.assign(() => { checkpoint('Move Track'); tracks.splice(i, 1); tracks.splice(to, 0, t); changed('doc'); }, { to });
}
// Dragging a track by its handle: a line shows where it will go. Esc gives up.
let into = null;                       // y of that line
function dragTrack(t, grip, e) {
  if (e.button) return;
  e.preventDefault(); grip.setPointerCapture(e.pointerId);
  const from = e.clientY, row = grip.parentElement; let y = from, go = null, on = false, timer = 0;
  const look = () => {
    const at = y - canvas.getBoundingClientRect().top, edge = at < RULER + 14 ? -1 : at > H - 14 ? 1 : 0; if (edge) scrollBy(0, edge * 8);
    const list = rows(), i = list.findIndex((r) => r.track === t); if (i < 0) { end(false); return; }
    const to = list.filter((r, n) => n !== i && r.y + r.h / 2 < at).length;
    go = to === i ? null : moveOf(t, to - i); const r = go && list[go.to]; into = r ? (go.to > i ? r.y + r.h : r.y) : null; redraw();
  };
  const move = (n) => { y = n.clientY; if (!on && Math.abs(y - from) < 4) return; if (!on) { on = true; row.classList.add('dragged'); timer = setInterval(look, 40); } look(); };
  const end = (keep) => { clearInterval(timer); grip.removeEventListener('pointermove', move); removeEventListener('keydown', key, true); row.classList.remove('dragged'); into = null; if (keep) go?.(); redraw(); };
  const key = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(false); } };
  grip.addEventListener('pointermove', move); addEventListener('keydown', key, true);
  grip.onpointerup = () => { grip.onpointerup = grip.onpointercancel = null; if (into !== null || on) end(on && into !== null); else end(false); };
  grip.onpointercancel = () => end(false);
}
// on: over the tracks themselves, at that time; else the list for Add Track.
export function trackMenu(x, y, t = null, on = null) {
  const p = ed.project, more = trackKinds().map((k) => [`${k.name} Track`, () => { checkpoint('Add Track'); addTrackOf(p, k.id); changed('doc'); }]), own = t ? trackMenuRows(t, on) : [];
  popup(x, y, !t ? more : [...(on === null ? [] : spanRows({ t: on, track: t })),
    ['Add Track', null, more], ...(own.length ? [null, ...own] : []),
    ...(t ? [null, ['Rename Track', () => rename(t)], ['Move Up', moveOf(t, -1)], ['Move to Top', moveOf(t, -Infinity)], ['Move Down', moveOf(t, 1)], ['Move to Bottom', moveOf(t, Infinity)], ['Select Clips on Track', t.clips.length ? () => select(t.clips.map((c) => c.id)) : null], null, ['Delete Track…', p.tracks.length > 1 ? () => deleteTrack(t) : null]] : []),
  ]);
}

// ---------- dropping ----------
let dropAt = null, dropping = null;    // dropping: { kind, spot } while media or a title is over the tracks
const STRIP = 26;
// Where what is dropped at y would go on a track of its own: between two tracks, above
// them all, or in the space below, which there always is while something is dragged.
// { i, y }, i as addMedia()'s fresh; null over a track. Not in a project with nothing in it yet.
function newSpot(y, kind) {
  if (untouched()) return null;
  const p = ed.project, list = rows(), end = list.at(-1).y + list.at(-1).h;
  let i = null;
  if (y >= stripTop(end)) i = true; else if (y < RULER + 6) i = 0; else { const at = list.findIndex((r) => Math.abs(r.y - y) < 6); if (at >= 0) i = at; }
  if (i === null) return null;
  const to = trackSpot(p, kind, i);
  return { i, y: Math.max(RULER + 1, list[to]?.y ?? end) };
}
const stripTop = (end) => Math.max(RULER, Math.min(end, H - STRIP));
function drawNew(list) {
  if (!dropping || untouched()) return;
  const { kind, spot } = dropping, y = stripTop(list.at(-1).y + list.at(-1).h) + 0.5, h = Math.min(H - y - 1, 40), on = !!spot, word = `New ${kind === 'sound' ? 'Audio' : 'Video'} Track`;
  ctx.fillStyle = css['bg-deep']; ctx.fillRect(0, y, W, H - y);
  ctx.strokeStyle = ctx.fillStyle = on ? '#ffd35c' : css.muted; ctx.lineWidth = 1; ctx.setLineDash([5, 4]); ctx.strokeRect(3.5, y + 2, W - 7, h - 4); ctx.setLineDash([]);
  ctx.font = css.font; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(word, W / 2, y + h / 2 + 0.5); ctx.textAlign = 'left';
  if (on) { ctx.fillStyle = '#ffd35c'; ctx.fillRect(0, spot.y - 2, W, 3); }
}
const placeOf = (e) => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, row = rows().find((q) => y >= q.y && y < q.y + q.h); return { x, y, t: tOf(x), track: row?.track || null, clip: row && y > RULER ? row.track.clips.find((c) => c.at <= tOf(x) && endOf(c) > tOf(x) && y < row.y + heightOf(c, row.base)) || null : null }; };
function bindDrop() {
  const takes = (e) => ['Files', 'application/x-media', 'application/x-effect', 'application/x-make'].some((k) => e.dataTransfer.types.includes(k));
  // What is dragged isn't told until it is dropped, only its type.
  const kindOf = ({ types, items }) => (types.includes('application/x-media-sound') || (types.includes('Files') && items.length && [...items].every((i) => i.type.startsWith('audio/'))) ? 'sound' : 'picture');
  const spotOf = (e, y) => (e.dataTransfer.types.includes('application/x-effect') ? null : newSpot(y, kindOf(e.dataTransfer)));
  canvas.addEventListener('dragover', (e) => { if (!takes(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const at = placeOf(e); dropAt = snapped(Math.max(0, at.t)).t; dropping = e.dataTransfer.types.includes('application/x-effect') ? null : { kind: kindOf(e.dataTransfer), spot: spotOf(e, at.y) }; redraw(); });
  canvas.addEventListener('dragleave', () => { dropAt = dropping = null; redraw(); });
  canvas.addEventListener('drop', async (e) => {
    if (!takes(e)) return;
    e.preventDefault();
    const at = placeOf(e), t = snapped(Math.max(0, at.t)).t, d = e.dataTransfer, fresh = spotOf(e, at.y)?.i ?? null;
    dropAt = dropping = null; redraw();
    if (d.types.includes('application/x-make')) { makeDropped(d.getData('application/x-make'), { at: t, track: at.track?.id, fresh }); return; }
    if (d.types.includes('application/x-effect')) {
      const got = presetOf(d.getData('application/x-effect')), kind = got?.[0];
      if (!at.clip || !got) return;
      if (got[1]) addTransition(kind, at.clip, at.t > at.clip.at + at.clip.length / 2); else { const on = ed.sel.has(at.clip.id) ? null : [at.clip]; if (on) select([at.clip.id]); addEffect(kind, on || undefined); }
      return;
    }
    const list = await mediaIn(d);
    addMedia(list, t, at.track?.id, null, fresh);
  });
}
export { placeOf };

export function activate(api) {
  api.css('timeline.css');
  addCommands(api);
  bindComp(api);
  api.regions.add({
    id: 'timeline', name: 'Timeline', place: 'bottom',
    mount(body) {
      body.innerHTML = `<div class="tl"><div class="tl-left"><div class="tl-bar"><button class="ic add" title="Add Track">${svg('<path d="M8 3v10M3 8h10"/>')}</button><button class="ic snap" title="Snap">${svg(MAGNET)}</button><span class="tl-more"></span><span class="grow"></span><button class="ic out" title="Zoom Out (-)">${svg('<path d="M3.5 8h9"/>')}</button><button class="ic all" title="Fit Timeline (Shift+Z)">${svg('<path d="M2 4v8M14 4v8M4.5 8h7M6.5 6l-2 2 2 2M9.5 6l2 2-2 2"/>')}</button><button class="ic in" title="Zoom In (=)">${svg('<path d="M8 3.5v9M3.5 8h9"/>')}</button></div><div class="tl-heads"><div></div></div></div><canvas></canvas></div>`;
      box = body.firstChild; canvas = box.querySelector('canvas'); ctx = canvas.getContext('2d'); heads = box.querySelector('.tl-heads > div'); mark = document.createElement('div'); mark.className = 'tl-into'; mark.hidden = true; box.querySelector('.tl-left').append(mark); bar = box.querySelector('.tl-bar');
      bar.querySelector('.add').addEventListener('click', (e) => { const r = e.currentTarget.getBoundingClientRect(); trackMenu(r.left, r.bottom); });
      bar.querySelector('.snap').addEventListener('click', () => setSnap(!snapOn)); setSnap(snapOn);
      bar.querySelector('.out').addEventListener('click', () => zoom(1 / 1.2)); bar.querySelector('.in').addEventListener('click', () => zoom(1.2)); bar.querySelector('.all').addEventListener('click', fitAll);
      // Two fingers go the way they move (the larger way, so a crooked swipe doesn't
      // drift); Shift turns a mouse's wheel sideways, a pinch or Ctrl zooms.
      const wheel = (e) => { e.preventDefault(); const r = canvas.getBoundingClientRect(); if (e.ctrlKey || e.altKey) zoom(Math.exp(-e.deltaY * 0.002), Math.max(0, e.clientX - r.left)); else if (e.shiftKey) scrollBy(e.deltaY || e.deltaX); else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) scrollBy(e.deltaX); else scrollBy(0, e.deltaY); };
      box.addEventListener('wheel', wheel, { passive: false });
      api.onDispose(bindSwipe(box, { scrollBy, step: (d) => api.commands.run(d < 0 ? 'play.prev' : 'play.next') }));
      pointer(canvas);
      canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); const at = placeOf(e), own = at.track && at.y >= RULER ? [] : spanRows(at); if (own.length) { popup(e.clientX, e.clientY, own.slice(0, -1)); return; } if (inUnder(at, 'menuUnder', e.clientX, e.clientY)) return; if (itemMenu(at, e, menuItem)) return; if (at.clip) { if (!ed.sel.has(at.clip.id)) select([at.clip.id]); clipMenu(e.clientX, e.clientY, at.clip); } else trackMenu(e.clientX, e.clientY, at.track, at.t); });
      bindDrop();
      const esc = (e) => { if (e.key === 'Escape' && highlighted() && !document.querySelector('dialog[open], .flyout.menu')) { highlight(); redraw(); } };
      window.addEventListener('keydown', esc); api.onDispose(() => window.removeEventListener('keydown', esc));
      colours();
      const ro = new ResizeObserver(redraw); ro.observe(canvas); api.onDispose(() => ro.disconnect());
      // A theme puts its colours on through the page's styles, a moment after it is chosen.
      let soon = 0;
      const mo = new MutationObserver(() => { clearTimeout(soon); soon = setTimeout(() => { colours(); redraw(); }, 60); });
      mo.observe(document.head, { childList: true, subtree: true, characterData: true }); mo.observe(document.documentElement, { attributes: true });
      api.onDispose(() => mo.disconnect());
      lastHeads = lastTops = ''; lastButtons = ''; drawButtons();
    },
    render(kinds) {
      drawButtons();
      if (kinds.has('open') || kinds.has('inside')) highlight();
      if (kinds.has('selection')) followSelection();
      if (kinds.has('style')) colours();
      if (['doc', 'open', 'inside', 'style', 'selection', 'view'].some((k) => kinds.has(k))) drawHeads();
      if (kinds.has('open') && ed.project.tracks.some((t) => t.clips.length)) requestAnimationFrame(fitAll);
      redraw();
    },
  });
}
export { setTime, seek, frameTicks };
