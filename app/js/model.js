// The project as plain data: made, checked on opening, and the changes that
// have to keep it whole (trim, split, clearing room). No DOM, no state.
//
// project: { format, version, name, size, rate, background, media, tracks, markers, master, ext }
// track: { id, kind: 'picture' | 'sound' | 'label', name, hidden, muted, solo, locked, gain, pan, clips,
//   holds? (the kind of clip it was added for), labels? (labels.js; a label track has no clips) }
//   (the first picture track is in front)
// clip: { id, kind, name, media?, at, in, length, speed, x, y, scaleX, scaleY,
//   rotation, anchorX, anchorY, opacity, blend, gain, pan, fadeIn, fadeOut,
//   effects, masks, transIn?, transOut?, data, ext, comp? }
//   at and length are on the timeline; in is where it starts in its media.
//   Only when used: time (where in its media it is, in ticks, a value like the
//   others: it takes the place of in and speed), parent { id, m } (the clip it
//   moves with; m puts it where it was), matte { id, mode }, motionBlur.
// comp: { size, tracks, markers }: a pre-comp's contents, tracks of its own whose
//   time starts at 0 (in and speed say which of it plays, and how fast).
//   insideOf() gives it as a project.
//
// Any number that can change over time is a number, or { k: [[time, value,
// ease]] } with times counted from the clip's start (animated()).
// What isn't known is kept, so a project from a copy with more extensions
// loses nothing here.

import { ID, IDS } from './brand.js';
import { TICKS } from './time.js';

const num = (v, or, lo = -1e15, hi = 1e15) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const int = (v, or, lo, hi) => Math.round(num(v, or, lo, hi));
const str = (v, or = '', max = 400) => (typeof v === 'string' ? v.slice(0, max) : or);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v, max = 20000) => (Array.isArray(v) ? v.slice(0, max) : []);
export const EASES = ['linear', 'ease', 'in', 'out', 'hold'];
// An ease drawn by hand: a curve from 0, 0 to 1, 1 by its two handles.
const cleanEase = (e) => (EASES.includes(e) ? e : Array.isArray(e) && e.length === 4 && e.every(Number.isFinite) ? [num(e[0], 0, 0, 1), num(e[1], 0, -20, 20), num(e[2], 1, 0, 1), num(e[3], 1, -20, 20)] : 'linear');

export const newProject = () => ({
  format: ID, version: 1, name: 'Untitled', size: [1920, 1080], rate: [30, 1], background: '#000000', media: [],
  tracks: [newTrack('t1', 'picture', 'V1'), newTrack('t2', 'sound', 'A1')], markers: [], master: 1, next: 3, ext: {},
});
export const newTrack = (id, kind, name) => ({ id, kind, name, hidden: false, muted: false, solo: false, locked: false, gain: 1, pan: 0, clips: [] });
export const newClip = (o) => ({
  name: '', at: 0, in: 0, length: 5 * TICKS, speed: 1, x: 0, y: 0, scaleX: 100, scaleY: 100, rotation: 0, anchorX: 0, anchorY: 0,
  opacity: 100, blend: 'normal', gain: 1, pan: 0, fadeIn: 0, fadeOut: 0, effects: [], masks: [], data: {}, ext: {}, ...o,
});
// An id never used in this project before.
export const nextId = (p, letter) => `${letter}${p.next++}`;

// ---------- values that change over time ----------
export const isAnimated = (v) => !!v && Array.isArray(v.k) && v.k.length > 0;
const EASE = { linear: (u) => u, ease: (u) => u * u * (3 - 2 * u), in: (u) => u * u, out: (u) => u * (2 - u), hold: () => 0 };
// The curve [x1, y1, x2, y2] at u: the place on it whose x is u, then its y.
function bezier([a, b, c, d], u) {
  const at = (p, q, s) => ((1 - 3 * q + 3 * p) * s + (3 * q - 6 * p)) * s * s + 3 * p * s;
  let lo = 0, hi = 1, s = u;
  for (let i = 0; i < 30; i++) {
    const x = at(a, c, s) - u;
    if (Math.abs(x) < 1e-6) break;
    if (x > 0) hi = s; else lo = s;
    const g = 3 * a + s * (2 * (3 * c - 6 * a) + s * 3 * (1 - 3 * c + 3 * a)), n = s - x / g;
    s = g > 1e-6 && n > lo && n < hi ? n : (lo + hi) / 2;
  }
  return at(b, d, s);
}
export const easeAt = (e, u) => (Array.isArray(e) ? bezier(e, u) : (EASE[e] || EASE.linear)(u));
// The handles that draw an ease (null for a hold).
export const handlesOf = (e) => (Array.isArray(e) ? e : ({ linear: [1 / 3, 1 / 3, 2 / 3, 2 / 3], ease: [1 / 3, 0, 2 / 3, 1], in: [1 / 3, 0, 2 / 3, 1 / 3], out: [1 / 3, 2 / 3, 2 / 3, 1] })[e] || null);
const mixHex = (a, b, u) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b);
  return `#${x.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (y[i] - v) * u))).toString(16).padStart(2, '0')).join('')}`;
};
const between = (a, b, u) => (typeof a === 'number' && typeof b === 'number' ? a + (b - a) * u
  : Array.isArray(a) && Array.isArray(b) && a.length === b.length ? a.map((v, i) => between(v, b[i], u))
    : /^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b) ? mixHex(a, b, u) : u < 1 ? a : b);
// v at time t (from the clip's start).
export function valueAt(v, t) {
  if (!isAnimated(v)) return v && v.k ? 0 : v;
  const k = v.k;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t < k[i][0]) return between(k[i - 1][1], k[i][1], easeAt(k[i - 1][2], (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  }
  return k[k.length - 1][1];
}
// v with a new value at t: a key there if it is animated, else the plain value.
export function withValue(v, t, value, ease = 'linear') {
  if (!isAnimated(v)) return value;
  const at = v.k.find((e) => e[0] === t);
  const k = v.k.filter((e) => e[0] !== t);
  k.push([t, value, at?.[2] || ease]);
  return { k: k.sort((a, b) => a[0] - b[0]) };
}
export const addKey = (v, t) => (isAnimated(v) ? withValue(v, t, valueAt(v, t)) : { k: [[t, v, 'linear']] });
export function removeKey(v, t) {
  if (!isAnimated(v)) return v;
  const k = v.k.filter((e) => e[0] !== t);
  return k.length ? { k } : valueAt(v, t);
}
// Every animatable value in a clip: fn(holder, key).
export function eachValue(clip, fn) {
  for (const k of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'anchorX', 'anchorY', 'opacity', 'gain', 'pan']) fn(clip, k);
  if (clip.time !== undefined) fn(clip, 'time');
  for (const k of Object.keys(clip.data)) fn(clip.data, k);
  for (const e of clip.effects) for (const k of Object.keys(e.params)) fn(e.params, k);
  for (const m of clip.masks) for (const k of ['path', 'feather', 'opacity', 'expand']) fn(m, k);
}
export const shiftKeys = (clip, d) => eachValue(clip, (o, k) => { if (isAnimated(o[k])) o[k] = { k: o[k].k.map(([t, v, e]) => [Math.round(t + d), v, e]) }; });
export function keyTimes(clip) {
  const out = new Set();
  eachValue(clip, (o, k) => { if (isAnimated(o[k])) for (const e of o[k].k) out.add(e[0]); });
  return [...out].sort((a, b) => a - b);
}

// ---------- pre-comps ----------
const views = new WeakMap();
// A pre-comp's contents as a project: tracks, size and markers its own, the
// rest (media, frame rate, ids) that of the project it is in. Null for other clips.
export function insideOf(p, clip) {
  const c = clip?.comp;
  if (!c) return null;
  const whole = p.whole || p, had = views.get(c);
  if (had && had.whole === whole && had.clip === clip) return had.view;
  const view = {}, share = (o, k, key = k) => Object.defineProperty(view, k, { enumerable: true, get: () => o[key], set: (v) => { o[key] = v; } });
  for (const k of ['format', 'version', 'rate', 'background', 'media', 'next', 'ext']) share(whole, k);
  share(clip, 'name');
  for (const k of ['size', 'tracks', 'markers']) share(c, k);
  view.master = 1;
  Object.defineProperty(view, 'whole', { value: whole });
  views.set(c, { whole, clip, view });
  return view;
}
// The time inside a pre-comp that shows at t. A transition runs past the clip's ends: where nothing is
// left inside, its first or last frame is held, as a video's is.
export function compTime(c, t) {
  const s = sourceTime(c, t), end = endOf(c); if (t >= c.at && t < end) return s;
  const last = Math.max(sourceTime(c, end - 1), ...c.comp.tracks.flatMap((q) => q.clips.map((x) => endOf(x) - 1)));
  return Math.max(Math.min(0, sourceTime(c, c.at)), Math.min(last, s));
}
// Every track there is, those in pre-comps too, and every clip.
export const everyTrack = (p) => p.tracks.flatMap((t) => [t, ...t.clips.flatMap((c) => (c.comp ? everyTrack(c.comp) : []))]);
export const everyClip = (p) => everyTrack(p).flatMap((t) => t.clips);
// Every clip as it falls on the timeline, pre-comps' own among them: { clip, at, length }.
export function laidOut(p) {
  const out = [], walk = (tracks, k, o, lo, hi) => {
    for (const t of tracks) for (const clip of t.clips) {
      const a = Math.max(lo, o + clip.at * k), b = Math.min(hi, o + endOf(clip) * k), n = k / clip.speed;
      if (b <= a) continue;
      out.push({ clip, at: Math.round(a), length: Math.round(b - a) });
      if (clip.comp) walk(clip.comp.tracks, n, o + clip.at * k - clip.in * n, a, b);
    }
  };
  walk(p.tracks, 1, 0, 0, Infinity);
  return out;
}
// Whether it has a time of its own that runs: a video, a sound, a pre-comp.
export const runsOn = (p, c) => !!c.comp || !!(mediaOf(p, c) && mediaOf(p, c).kind !== 'image');
export const hasSound = (p, c) => (c.comp ? c.comp.tracks.some((t) => !t.muted && t.clips.some((x) => hasSound(p, x))) : !!mediaOf(p, c)?.sound);
// New ids for a copy of a clip, for all that is in it too.
export function freshIds(p, c, ids = null) {
  const top = !ids; ids ||= new Map();
  const old = c.id; c.id = nextId(p, 'c'); ids.set(old, c.id);
  for (const e of c.effects) e.id = nextId(p, 'e');
  for (const m of c.masks) m.id = nextId(p, 'k');
  for (const t of c.comp?.tracks || []) { t.id = nextId(p, 't'); for (const x of t.clips) freshIds(p, x, ids); }
  // What moves with, or is cut out by, a clip that was copied with it goes with the copy.
  const mend = (x) => { for (const k of ['parent', 'matte']) if (x[k] && ids.has(x[k].id)) x[k] = { ...x[k], id: ids.get(x[k].id) }; for (const t of x.comp?.tracks || []) t.clips.forEach(mend); };
  if (top) mend(c);
  return c;
}
// Longer or shorter with everything in it in proportion: what it plays, its
// keyframes, fades and transitions.
export function stretchClip(p, c, length) {
  const f = Math.max(1, length) / c.length, r = (v) => Math.round(v * f);
  eachValue(c, (o, k) => { if (isAnimated(o[k])) o[k] = { k: o[k].k.map(([t, v, e]) => [r(t), v, e]) }; });
  if (runsOn(p, c)) c.speed = Math.min(100, Math.max(0.01, c.speed / f));
  c.fadeIn = r(c.fadeIn); c.fadeOut = r(c.fadeOut);
  for (const k of ['transIn', 'transOut']) if (c[k]) c[k] = { ...c[k], length: Math.max(1, r(c[k].length)) };
  c.length = Math.max(1, Math.round(length));
}

// ---------- looking things up ----------
export const endOf = (c) => c.at + c.length;
export function findClip(p, id) {
  for (const track of p.tracks) { const clip = track.clips.find((c) => c.id === id); if (clip) return { track, clip }; }
  return null;
}
export const mediaOf = (p, clip) => p.media.find((m) => m.id === clip.media) || null;
export const clipAt = (track, t) => track.clips.find((c) => c.at <= t && t < endOf(c)) || null;
export const projectEnd = (p) => p.tracks.reduce((n, t) => t.clips.reduce((m, c) => Math.max(m, endOf(c)), n), 0);
export const allClips = (p) => p.tracks.flatMap((t) => t.clips);
// Where in its media a clip is at timeline time t, in ticks.
export const sourceTime = (c, t) => (c.time === undefined ? c.in + (t - c.at) * c.speed : valueAt(c.time, t - c.at));
// How far a clip's end can go, in timeline ticks (no limit without media that runs).
export function roomAfter(p, c) {
  const m = mediaOf(p, c);
  if (c.time !== undefined) return Infinity;
  return m && m.length > 0 && m.kind !== 'image' ? Math.max(0, Math.floor((m.length - c.in) / c.speed)) : Infinity;
}
export const roomBefore = (p, c) => (runsOn(p, c) && c.time === undefined ? Math.floor(c.in / c.speed) : Infinity);

// ---------- changes that keep a track whole ----------
const sort = (track) => track.clips.sort((a, b) => a.at - b.at);
// Moves a clip's start by d (positive: later), its content staying put.
export function trimHead(p, c, d, least = 1) {
  d = Math.round(Math.max(-Math.min(roomBefore(p, c), c.at), Math.min(d, c.length - least)));
  c.at += d; c.length -= d;
  if (runsOn(p, c)) c.in = Math.max(0, Math.round(c.in + d * c.speed));
  shiftKeys(c, -d);
  return d;
}
export function trimTail(p, c, d, least = 1) {
  const length = Math.round(Math.max(least, Math.min(c.length + d, roomAfter(p, c))));
  d = length - c.length;
  c.length = length;
  return d;
}
// Cuts a clip in two at t; returns the new right-hand one, or null.
export function splitClip(p, track, c, t) {
  if (t <= c.at || t >= endOf(c)) return null;
  const right = structuredClone(c), d = t - c.at;
  freshIds(p, right);
  right.at = t; right.length = c.length - d;
  if (runsOn(p, c)) right.in = Math.round(c.in + d * c.speed);
  shiftKeys(right, -d);
  delete right.transIn; right.fadeIn = 0;
  c.length = d; delete c.transOut; c.fadeOut = 0;
  track.clips.push(right);
  sort(track);
  return right;
}
// Plays a clip at another speed: the same stretch of its media, in more or less
// time, its keyframes with it. What follows moves along, or (no ripple) the
// clip stops where the next begins. The stretch is remembered, so a dragged
// setting doesn't lose a frame at each step.
const stretches = new WeakMap();
export function setSpeed(p, track, c, speed, { ripple: along = true, frame = 1 } = {}) {
  speed = Math.min(100, Math.max(0.01, speed));
  const was = endOf(c), old = c.speed, kept = stretches.get(c), same = kept && kept.length === c.length && kept.speed === old && kept.in === c.in, span = same ? kept.span : c.length * old;
  c.speed = speed;
  let length = Math.min(Math.max(1, Math.round(Math.round(span / speed / frame) * frame)), Math.max(1, Math.floor(roomAfter(p, c) / frame + 1e-6) * frame));
  length = Math.max(Math.round(frame), Math.round(length));
  if (!along) length = Math.min(length, Math.min(Infinity, ...track.clips.filter((x) => x !== c && x.at >= was).map((x) => x.at)) - c.at);
  eachValue(c, (o, k) => { if (isAnimated(o[k])) o[k] = { k: o[k].k.map(([t, v, e]) => [Math.round((t * old) / speed), v, e]) }; });
  c.length = length;
  stretches.set(c, { length, speed, in: c.in, span });
  if (along) for (const x of track.clips) if (x !== c && x.at >= was) x.at = Math.max(0, x.at + length - (was - c.at));
  sort(track);
}
// Makes room on a track from a to b: what is there is trimmed, split or taken out.
export function clearRange(p, track, a, b, keep = new Set()) {
  for (const c of [...track.clips]) {
    if (keep.has(c.id) || endOf(c) <= a || c.at >= b) continue;
    if (c.at < a && endOf(c) > b) { const right = splitClip(p, track, c, b); trimTail(p, c, a - endOf(c)); void right; } else if (c.at < a) trimTail(p, c, a - endOf(c));
    else if (endOf(c) > b) trimHead(p, c, b - c.at);
    else track.clips.splice(track.clips.indexOf(c), 1);
  }
}
// Puts a clip on a track, and never cuts what is there: with something in its way it goes on
// the nearest track with room, in front for a picture and below for a sound, or a new one there.
// Returns the track.
export function placeClip(p, track, c) {
  const free = (t) => !t.clips.some((x) => x !== c && x.id !== c.id && x.at < endOf(c) && endOf(x) > c.at);
  if (!free(track)) {
    const i = p.tracks.indexOf(track), front = track.kind === 'picture', on = front ? p.tracks.slice(0, Math.max(0, i)).reverse() : p.tracks.slice(i + 1);
    if (track.clips.includes(c)) track.clips.splice(track.clips.indexOf(c), 1);
    track = on.find((t) => t.kind === track.kind && !t.locked && (!t.holds || t.holds === c.kind) && free(t)) || (i < 0 ? addTrack(p, track.kind) : addTrackAt(p, track.kind, front ? i : i + 1));
  }
  if (!track.clips.includes(c)) track.clips.push(c);
  sort(track);
  return track;
}
// The track a clip goes to when it moves up (way -1) or down (1): the next of
// its kind with room for it. null: they are all full; undefined: it is at the end.
export function trackBeyond(p, track, c, way) {
  const on = p.tracks.slice(way < 0 ? 0 : p.tracks.indexOf(track) + 1, way < 0 ? p.tracks.indexOf(track) : undefined).filter((t) => t.kind === track.kind && !t.locked);
  if (!on.length) return undefined;
  if (way < 0) on.reverse();
  return on.find((t) => !t.clips.some((x) => x.at < endOf(c) && endOf(x) > c.at)) || null;
}
// Everything from t on moves by d on a track.
export function ripple(track, t, d) { for (const c of track.clips) if (c.at >= t) c.at = Math.max(0, c.at + d); sort(track); }
export const trackOf = (p, clip) => p.tracks.find((t) => t.clips.includes(clip));
export function addTrack(p, kind) {
  const n = p.tracks.filter((t) => t.kind === kind).length + 1, t = newTrack(nextId(p, 't'), kind, `${{ picture: 'V', label: 'L' }[kind] || 'A'}${n}`);
  // A label track goes between the pictures and the sound.
  if (kind === 'picture') p.tracks.unshift(t); else if (kind === 'label') { const i = p.tracks.findIndex((x) => x.kind === 'sound'); p.tracks.splice(i < 0 ? p.tracks.length : i, 0, t); } else p.tracks.push(t);
  return t;
}

// A new track at a place among the tracks (a number), kept to where its kind goes:
// pictures over sound. true: where one goes by itself.
export const trackSpot = (p, kind, i) => {
  const sound = p.tracks.findIndex((t) => t.kind === 'sound'), first = sound < 0 ? p.tracks.length : sound, last = p.tracks.findLastIndex((t) => t.kind === 'picture') + 1;
  if (typeof i !== 'number') return kind === 'sound' ? p.tracks.length : 0;
  return kind === 'sound' ? Math.max(first, Math.min(p.tracks.length, i)) : Math.max(0, Math.min(last, i));
};
export function addTrackAt(p, kind, i = true) {
  const to = trackSpot(p, kind, i), t = addTrack(p, kind);
  p.tracks.splice(p.tracks.indexOf(t), 1); p.tracks.splice(to, 0, t);
  return t;
}

// ---------- opening ----------
const animated = (v, or) => {
  if (Number.isFinite(v)) return v;
  if (Array.isArray(v?.k)) {
    const k = list(v.k).filter((e) => Array.isArray(e) && Number.isFinite(e[0]) && e[1] !== undefined).map((e) => [Math.round(e[0]), e[1], cleanEase(e[2])]).sort((a, b) => a[0] - b[0]);
    if (k.length) return { k };
  }
  return or;
};
function cleanClip(c, id) {
  const base = newClip({}), out = { ...base, ...obj(c), id: str(c.id) || id, kind: str(c.kind, 'solid', 60), name: str(c.name) };
  out.at = int(c.at, 0, 0); out.in = int(c.in, 0, 0); out.length = int(c.length, TICKS, 1); out.speed = num(c.speed, 1, 0.01, 100);
  for (const k of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'anchorX', 'anchorY', 'opacity', 'gain', 'pan']) out[k] = animated(c[k], base[k]);
  out.fadeIn = int(c.fadeIn, 0, 0); out.fadeOut = int(c.fadeOut, 0, 0); out.blend = str(c.blend, 'normal', 40);
  out.data = obj(c.data); out.ext = obj(c.ext);
  out.effects = list(c.effects, 200).filter((e) => e && typeof e.kind === 'string').map((e) => ({ ...e, on: e.on !== false, params: obj(e.params) }));
  out.masks = list(c.masks, 200).filter((m) => m && (Array.isArray(m.path) || m.path?.k)).map((m) => ({ mode: 'add', invert: false, feather: 0, opacity: 100, expand: 0, ...m }));
  for (const k of ['transIn', 'transOut']) if (out[k] && !(typeof out[k].kind === 'string' && out[k].length > 0)) delete out[k];
  delete out.comp;
  if (out.time !== undefined) { out.time = animated(out.time, null); if (out.time === null) delete out.time; }
  if (out.parent !== undefined && !(typeof out.parent?.id === 'string' && Array.isArray(out.parent.m) && out.parent.m.length === 6 && out.parent.m.every(Number.isFinite))) delete out.parent;
  if (out.matte !== undefined && typeof out.matte?.id !== 'string') delete out.matte;
  return out;
}
const DEEPEST = 20;
const sizeFrom = (v, or) => [int(v?.[0], or[0], 16, 8192), int(v?.[1], or[1], 16, 8192)];
const marks = (v) => list(v).filter((m) => m && Number.isFinite(m.at)).map((m) => ({ at: Math.round(m.at), name: str(m.name) }));
const trackKind = (k) => (['sound', 'label'].includes(k) ? k : 'picture');
const labels = (p, v) => list(v, 5000).filter((l) => l && Number.isFinite(l.at)).map((l) => ({ id: str(l.id) || nextId(p, 'l'), at: int(l.at, 0, 0), length: int(l.length, TICKS, 0), name: str(l.name, 'Label'), ...(typeof l.to === 'string' && { to: l.to }) })).sort((a, b) => a.at - b.at);
function cleanTracks(p, tracks, seen, deep = 0) {
  const out = [];
  for (const t of list(tracks, 200)) {
    if (!t || !Array.isArray(t.clips)) continue;
    const track = { ...newTrack(str(t.id) || nextId(p, 't'), trackKind(t.kind), str(t.name, 'Track')), ...t, clips: [] };
    track.kind = trackKind(t.kind); if (track.kind === 'label') track.labels = labels(p, t.labels); else delete track.labels; if (typeof t.holds !== 'string') delete track.holds; track.gain = num(t.gain, 1, 0, 4); track.pan = num(t.pan, 0, -1, 1);
    if (track.kind !== 'label') for (const c of t.clips) {
      const clip = cleanClip(c || {}, str(c?.id) || nextId(p, 'c'));
      if (seen.has(clip.id)) clip.id = nextId(p, 'c');
      seen.add(clip.id);
      if (c?.comp && deep < DEEPEST) clip.comp = { ...obj(c.comp), size: sizeFrom(c.comp.size, p.size), tracks: cleanTracks(p, c.comp.tracks, seen, deep + 1), markers: marks(c.comp.markers) };
      track.clips.push(clip);
    }
    sort(track);
    out.push(track);
  }
  return out;
}
export function readProject(text) {
  let v;
  try { v = JSON.parse(text); } catch { throw new Error("This isn't a project file, or it is damaged."); }
  if (!v || !IDS.includes(v.format) || !Array.isArray(v.tracks)) throw new Error("This isn't a project of this app.");
  if (v.version > 1) throw new Error('This project was made by a newer version.');
  const p = { ...newProject(), ...v, format: ID, version: 1, tracks: [] };
  p.name = str(v.name, 'Untitled');
  p.size = sizeFrom(v.size, [1920, 1080]);
  p.rate = Number.isInteger(v.rate?.[0]) && Number.isInteger(v.rate?.[1]) && v.rate[0] > 0 && v.rate[1] > 0 ? v.rate.slice(0, 2) : [30, 1];
  p.background = /^#[0-9a-f]{6}$/i.test(v.background) ? v.background : '#000000';
  p.media = list(v.media).filter((m) => m && typeof m.id === 'string' && typeof m.path === 'string');
  p.markers = marks(v.markers);
  p.master = num(v.master, 1, 0, 4); p.ext = obj(v.ext);
  // Ids carry on from the highest there is, whatever the file says.
  let top = 0;
  JSON.stringify(v, (k, x) => { if (k === 'id' && /^[a-z]\d+$/.test(x)) top = Math.max(top, Number(x.slice(1))); return x; });
  p.next = Math.max(int(v.next, 1, 1), top + 1);
  p.tracks = cleanTracks(p, v.tracks, new Set());
  if (!p.tracks.length) p.tracks = newProject().tracks;
  return p;
}
export const writeProject = (p) => JSON.stringify(p, null, 1);
