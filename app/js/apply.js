// Putting things on the timeline: media, clips the app makes, effects and
// transitions. The panels, the timeline and the menus all do it through here.

import * as registry from './registry.js';
import { ed, changed, checkpoint, select, endTime, selectedClips } from './editor.js';
import { newClip, nextId, placeClip, addTrack, addTrackAt, endOf, findClip, clipAt, trackOf, mediaOf } from './model.js';
import { nameRate, snapFrame, TICKS, frameTicks } from './time.js';
import { flash } from './app.js';

// The track for a clip of this kind ('picture' or 'sound'): the one asked for,
// the selected clip's, or the last that isn't locked; a new one if there is none.
export function trackFor(kind, wanted = null) {
  const p = ed.project, open = p.tracks.filter((t) => t.kind === kind && !t.locked);
  const got = open.find((t) => t.id === wanted);
  return got || (kind === 'picture' ? open.at(-1) : open[0]) || addTrack(p, kind);
}
export const untouched = () => !ed.project.tracks.some((t) => t.clips.length);

// A free stretch for a clip in front of what is there, on a new track if need be.
export function freeTrack(p, kind, at, length) {
  const free = (t) => !t.locked && !t.clips.some((c) => c.at < at + length && endOf(c) > at), all = p.tracks.filter((t) => t.kind === kind);
  if (kind === 'sound') return all.find(free) || addTrack(p, kind);
  const over = all.findIndex((t) => t.clips.some((c) => c.at < at + length && endOf(c) > at));
  return (over < 0 ? all.filter(free).at(-1) : all.slice(0, over).filter(free).at(-1)) || addTrack(p, kind);
}

// Puts media on the timeline, one after another from at (the end if none is given).
// point: dropped on the picture there, so each starts at at, in front of what is
// there, with its middle at the point; one that fills the comp goes in the middle.
// fresh: on a new track of its own (one for pictures, one for sound), at that place among the tracks; true is on top.
export function addMedia(list, at = null, wanted = null, point = null, fresh = null) {
  const p = ed.project;
  list = list.filter(Boolean);
  if (!list.length) return [];
  checkpoint('Add to Timeline');
  const video = list.find((m) => m.kind === 'video');
  // The first video in an untouched project says what the project is.
  if (video && !ed.inside.length && untouched()) {
    p.size = [Math.round(video.width / 2) * 2, Math.round(video.height / 2) * 2];
    if (video.fps) p.rate = nameRate(video.fps);
  }
  let t = snapFrame(at ?? (untouched() ? 0 : endTime()), p.rate);
  const made = [], news = {};
  for (const m of list) {
    const kind = m.kind === 'audio' ? 'sound' : 'picture', fit = m.width ? Math.min(1, p.size[0] / m.width, p.size[1] / m.height) : 1;
    const length = m.kind === 'image' ? 5 * TICKS : Math.max(Math.round(frameTicks(p.rate)), Math.floor(m.length / frameTicks(p.rate) + 1e-6) * frameTicks(p.rate));
    const c = newClip({ id: nextId(p, 'c'), kind: m.kind, name: m.name.replace(/\.[^.]+$/, ''), media: m.id, at: t, length: Math.round(length), scaleX: fit * 100, scaleY: fit * 100 });
    if (point && m.width && (m.width * fit < p.size[0] - 1 || m.height * fit < p.size[1] - 1)) { c.x = Math.round(point.x - p.size[0] / 2); c.y = Math.round(point.y - p.size[1] / 2); }
    placeClip(p, fresh !== null ? news[kind] ||= addTrackAt(p, kind, fresh) : point ? freeTrack(p, kind, t, c.length) : trackFor(kind, wanted), c);
    made.push(c); if (!point) t = endOf(c);
  }
  select(made.map((c) => c.id));
  changed('doc');
  return made;
}
// What an extension's panel can have dragged onto the timeline or the picture:
// dataTransfer 'application/x-make' holds 'name key', and makers.get(name)(key, { at, track, point, fresh }) puts it there (fresh as addMedia()'s).
export const makers = new Map();
export function makeDropped(text, where) { const i = text.indexOf(' '), fn = makers.get(text.slice(0, i)); return fn ? fn(text.slice(i + 1), where) : null; }
// A clip the app draws itself, on a free stretch in front of what is at the playhead.
export function addMade(kind, data = {}, more = {}, label = null) {
  const p = ed.project, def = registry.clipKinds.get(kind), at = snapFrame(ed.t, p.rate), length = more.length || 5 * TICKS;
  if (!def) throw new Error(`There is no kind of clip "${kind}".`);
  checkpoint(label || `New ${def.name}`);
  const free = (t) => !t.locked && !t.clips.some((c) => c.at < at + length && endOf(c) > at), pictures = p.tracks.filter((t) => t.kind === 'picture');
  const under = pictures.findIndex((t) => clipAt(t, at)), own = pictures.find((t) => t.holds === kind && !t.clips.length && !t.locked), track = own || (under < 0 ? pictures.filter(free).at(-1) : pictures.slice(0, under).filter(free).at(-1)) || addTrack(p, 'picture');
  const c = newClip({ id: nextId(p, 'c'), kind, name: def.name, at, length, data: { ...structuredClone(def.defaults || {}), ...data }, ...more });
  placeClip(p, track, c);
  select([c.id]);
  changed('doc');
  return c;
}
export const isSound = (kind) => registry.audioEffects.has(kind);
// Why an effect can't go on a clip, or '' when it can. An effect may say so itself:
// needs(clip) -> what it needs instead.
export function whyNot(kind, clip) {
  const p = ed.project, sound = registry.audioEffects.has(kind), def = registry.audioEffects.get(kind) || registry.effects.get(kind);
  if (!def) return '';
  const track = trackOf(p, clip)?.kind, need = sound ? (track === 'sound' || mediaOf(p, clip)?.sound || clip.comp ? '' : 'a clip with sound') : track === 'sound' ? 'a clip with a picture' : def.needs?.(clip) || '';
  return need && `${def.name} can't be used on this type of clip. It needs ${need}.`;
}
export function addEffect(kind, clips = selectedClips(), params = {}) {
  const def = registry.effects.get(kind) || registry.audioEffects.get(kind);
  if (!def) throw new Error(`There is no effect "${kind}".`);
  if (!clips.length) { flash('Select a clip first.'); return null; }
  const why = clips.map((c) => whyNot(kind, c)).find(Boolean);
  clips = clips.filter((c) => !whyNot(kind, c));
  if (!clips.length) { flash(why); return null; }
  checkpoint(def.name);
  let last = null;
  for (const c of clips) {
    last = { id: nextId(ed.project, 'e'), kind, on: true, params: { ...Object.fromEntries(Object.entries(def.params || {}).map(([k, d]) => [k, structuredClone(d.value)])), ...params } };
    // Cleaning works on the picture as it was shot, so it goes first.
    if (def.first) c.effects.unshift(last); else c.effects.push(last);
  }
  ed.effect = last.id;
  changed('doc'); changed('selection');
  // One that works on what another left (after: its kind) says so when there is nothing there.
  if (def.after && !clips.every((c) => c.effects.some((e, i) => e.kind === def.after && c.effects.slice(i).some((x) => x.kind === kind)))) flash(`${def.name} goes after ${registry.effects.get(def.after)?.name || def.after}`);
  return last;
}
// end: at the clip's end. Where another clip follows, that is the start of the next one.
export function addTransition(kind, clip, end = false, length = TICKS) {
  const p = ed.project, def = registry.transitions.get(kind), found = clip && findClip(p, clip.id);
  if (!def) throw new Error(`There is no transition "${kind}".`);
  if (!found) { flash('Select a clip first.'); return; }
  checkpoint(def.name);
  const next = end && found.track.clips.find((c) => c.at === endOf(clip)), to = next || clip, side = end && !next ? 'transOut' : 'transIn';
  const params = Object.fromEntries(Object.entries(def.params || {}).map(([k, d]) => [k, d.value]));
  to[side] = { kind, length: snapFrame(Math.min(length, to.length), p.rate) || to.length, params };
  select([to.id]);
  changed('doc');
}
// What is dragged out of Effects & Presets ('application/x-effect'): an effect's
// kind, or 'transition/' and a transition's, since one of each may share a kind
// (Glitch). [kind, whether it is a transition], or null for nothing we have.
export function presetOf(text) {
  const named = text.startsWith('transition/'), kind = named ? text.slice(11) : text, effect = !named && (registry.effects.has(kind) || registry.audioEffects.has(kind));
  return effect ? [kind, false] : registry.transitions.has(kind) ? [kind, true] : null;
}
