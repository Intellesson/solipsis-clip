// The commands on clips: Edit, Clip and the timeline's own, with After
// Effects's names and shortcuts where it has them.

import { ed, changed, checkpoint, select, selectedClips, setTime, endTime } from '/js/editor.js';
import { endOf, freshIds, splitClip, trimHead, trimTail, placeClip, ripple, nextId, findClip, addTrack, newClip, mediaOf, keyTimes, clipAt, trackBeyond } from '/js/model.js';
import { frameTicks, snapFrame, fpsOf } from '/js/time.js';
import { ask } from '/js/dialog.js';
import { importFiles } from '/js/media.js';
import { freeTrack } from '/js/apply.js';
import { inField } from '/js/app.js';
import { editItem, pickedItem } from './layers.js';
import { zoom, fitAll, snapOn, setSnap, trackMenu } from './index.js';

let clipboard = [];
const some = () => ed.sel.size > 0;
const frame = () => Math.round(frameTicks(ed.project.rate));
const picked = () => [...ed.sel].map((id) => findClip(ed.project, id)).filter((f) => f && !f.track.locked);
// The selected clips at the playhead, or whatever is there if none is selected.
const under = () => { const list = picked().filter(({ clip }) => clip.at < ed.t && endOf(clip) > ed.t); return list.length || some() ? list : ed.project.tracks.filter((t) => !t.locked).map((track) => ({ track, clip: clipAt(track, ed.t) })).filter((x) => x.clip && x.clip.at < ed.t); };
const fresh = (c) => freshIds(ed.project, structuredClone(c));
function copy() { const list = picked(); if (!list.length) return false; const first = Math.min(...list.map((x) => x.clip.at)); clipboard = list.map(({ clip, track }) => ({ clip: structuredClone(clip), offset: clip.at - first, track: track.id, kind: track.kind })); return true; }
function remove(label, closing) {
  const list = picked();
  if (!list.length) return;
  checkpoint(label);
  for (const { clip, track } of list.sort((a, b) => b.clip.at - a.clip.at)) { track.clips.splice(track.clips.indexOf(clip), 1); if (closing) ripple(track, endOf(clip), -clip.length); }
  select([]); changed('doc');
}
function paste() {
  const p = ed.project;
  if (!clipboard.length) return;
  checkpoint('Paste');
  const made = clipboard.map((x) => { const track = p.tracks.find((t) => t.id === x.track && !t.locked) || p.tracks.find((t) => t.kind === x.kind && !t.locked) || addTrack(p, x.kind), c = fresh(x.clip); c.at = snapFrame(ed.t, p.rate) + x.offset; placeClip(p, track, c); return c; });
  select(made.map((c) => c.id)); changed('doc');
}
function split() {
  const list = under();
  if (!list.length) return;
  checkpoint('Split Clip');
  const made = list.map(({ track, clip }) => splitClip(ed.project, track, clip, ed.t)).filter(Boolean);
  select(made.map((c) => c.id)); changed('doc');
}
function trim(end) {
  const list = under();
  if (!list.length) return;
  checkpoint(end ? 'Trim End' : 'Trim Start');
  for (const { clip } of list) if (end) trimTail(ed.project, clip, ed.t - endOf(clip), frame()); else trimHead(ed.project, clip, ed.t - clip.at, frame());
  changed('doc');
}
function moveTo(end) {
  const list = picked();
  if (!list.length) return;
  checkpoint('Move');
  const edge = end ? Math.max(...list.map((x) => endOf(x.clip))) : Math.min(...list.map((x) => x.clip.at)), d = Math.max(ed.t - edge, -Math.min(...list.map((x) => x.clip.at)));
  for (const { clip, track } of list) track.clips.splice(track.clips.indexOf(clip), 1);
  for (const { clip, track } of list) { clip.at += d; placeClip(ed.project, track, clip); }
  changed('doc');
}
// To the very start, as they are to each other. Nothing there is cut: a clip with
// something in its way goes on a free track over it, or a new one.
const early = () => Math.min(...picked().map((x) => x.clip.at));
function toStart() {
  const p = ed.project, list = picked(), d = early();
  if (!list.length || !d) return;
  checkpoint('Move to Start');
  for (const { clip, track } of list) track.clips.splice(track.clips.indexOf(clip), 1);
  for (const { clip, track } of list) { clip.at -= d; placeClip(p, track.clips.some((c) => c.at < endOf(clip) && endOf(c) > clip.at) ? freeTrack(p, track.kind, clip.at, clip.length) : track, clip); }
  changed('doc');
}
// Clips to the track above or below. One in the way is passed over, never cut;
// with no room anywhere that way they get a track of their own.
const inOrder = (way) => picked().sort((a, b) => way * (ed.project.tracks.indexOf(b.track) - ed.project.tracks.indexOf(a.track)));
const canShift = (way) => inOrder(way).some(({ track, clip }) => trackBeyond(ed.project, track, clip, way) !== undefined);
function shift(way) {
  const p = ed.project, list = inOrder(way);
  if (!canShift(way)) return;
  checkpoint(way < 0 ? 'Move Up' : 'Move Down');
  for (const { clip, track } of list) {
    let to = trackBeyond(p, track, clip, way);
    if (to === undefined) continue;
    if (!to) {
      to = addTrack(p, track.kind);
      p.tracks.splice(p.tracks.indexOf(to), 1);
      const kin = p.tracks.filter((t) => t.kind === track.kind);
      p.tracks.splice(way < 0 ? p.tracks.indexOf(kin[0]) : p.tracks.indexOf(kin.at(-1)) + 1, 0, to);
    }
    track.clips.splice(track.clips.indexOf(clip), 1); placeClip(p, to, clip);
  }
  changed('doc');
}
function jump(way) {
  const p = ed.project, spots = new Set([0, endTime(), ...p.markers.map((m) => m.at)]);
  for (const t of p.tracks) for (const c of t.clips) { spots.add(c.at); spots.add(endOf(c)); }
  for (const c of selectedClips()) for (const k of keyTimes(c)) spots.add(c.at + k);
  const list = [...spots].map((t) => snapFrame(t, p.rate)).sort((a, b) => a - b), to = way < 0 ? list.filter((t) => t < ed.t).at(-1) : list.find((t) => t > ed.t);
  if (to !== undefined) setTime(to);
}
function detach() {
  const p = ed.project, list = picked().filter(({ clip }) => clip.kind === 'video' && mediaOf(p, clip)?.sound);
  if (!list.length) return;
  checkpoint('Detach Audio');
  const made = list.map(({ clip }) => {
    const free = p.tracks.find((t) => t.kind === 'sound' && !t.locked && !t.clips.some((c) => c.at < endOf(clip) && endOf(c) > clip.at)) || addTrack(p, 'sound');
    const c = newClip({ id: nextId(p, 'c'), kind: 'audio', name: clip.name, media: clip.media, at: clip.at, in: clip.in, length: clip.length, speed: clip.speed, gain: structuredClone(clip.gain), pan: structuredClone(clip.pan), fadeIn: clip.fadeIn, fadeOut: clip.fadeOut });
    clip.gain = 0; clip.fadeIn = clip.fadeOut = 0;
    placeClip(p, free, c);
    return c;
  });
  select(made.map((c) => c.id)); changed('doc');
}
async function replace() {
  const list = picked().filter(({ clip }) => clip.media);
  if (!list.length) return;
  const [m] = await importFiles(await window.bridge.media.choose(true));
  if (!m) return;
  checkpoint('Replace Media');
  for (const { clip } of list) if ((m.kind === 'audio') === (clip.kind === 'audio')) { clip.media = m.id; clip.kind = m.kind; clip.in = 0; if (m.length) clip.length = Math.min(clip.length, snapFrame(m.length / clip.speed, ed.project.rate)); }
  changed('doc');
}
async function rename() {
  const [f] = picked();
  if (!f) return;
  const r = await ask('Rename Clip', [{ key: 'name', label: 'Name', text: true, value: f.clip.name }]);
  if (r?.name) { checkpoint('Rename Clip'); f.clip.name = r.name; changed('doc'); }
}
function area(which) {
  const end = Math.max(endTime(), frame()), r = ed.range ? [...ed.range] : [0, end];
  if (which) r[1] = Math.max(frame(), ed.t + frame()); else r[0] = ed.t;
  if (r[1] <= r[0]) { if (which) r[0] = 0; else r[1] = Math.max(end, r[0] + frame()); }
  ed.range = r; changed('time');
}

export function addCommands(api) {
  const add = (id, label, fn, o = {}) => api.commands.add(id, fn, { label, ...o });
  const edit = { menu: 'Edit' }, clip = { menu: 'Clip', enabled: some };
  add('edit.cut', 'Cu&t', () => { if (!inField('cut') && !editItem('cut') && copy()) remove('Cut', false); }, { ...edit, accelerator: 'CmdOrCtrl+X' });
  add('edit.copy', '&Copy', () => { if (!inField('copy') && !editItem('copy')) copy(); }, { ...edit, accelerator: 'CmdOrCtrl+C' });
  add('edit.paste', '&Paste', () => { if (!inField('paste') && !editItem('paste')) paste(); }, { ...edit, accelerator: 'CmdOrCtrl+V' });
  add('edit.duplicate', '&Duplicate', () => { if (editItem('duplicate')) return; const at = ed.t, end = Math.max(...picked().map((x) => endOf(x.clip))); if (!copy()) return; ed.t = end; paste(); ed.t = at; changed('time'); }, { ...edit, accelerator: 'CmdOrCtrl+D', enabled: () => some() || !!pickedItem() });
  add('edit.delete', 'De&lete', () => { if (!editItem('delete')) remove('Delete', false); }, { ...edit, accelerator: 'Delete', enabled: () => some() || !!pickedItem() });
  add('edit.ripple-delete', '&Ripple Delete', () => remove('Ripple Delete', true), { ...edit, accelerator: 'Shift+Delete', enabled: some });
  add('edit.select-all', 'Select &All', () => { if (!inField('selectAll')) select(ed.project.tracks.filter((t) => !t.locked).flatMap((t) => t.clips.map((c) => c.id))); }, { ...edit, accelerator: 'CmdOrCtrl+A', separator: true });
  add('edit.deselect', 'D&eselect All', () => select([]), { ...edit, accelerator: 'CmdOrCtrl+Shift+A' });
  add('clip.split', '&Split Clip', split, { menu: 'Clip', accelerator: 'CmdOrCtrl+Shift+D' });
  add('clip.trim-in', 'Trim S&tart to Playhead', () => trim(false), { menu: 'Clip', accelerator: 'Alt+[' });
  add('clip.trim-out', 'Trim &End to Playhead', () => trim(true), { menu: 'Clip', accelerator: 'Alt+]' });
  add('clip.move-in', '&Move Start to Playhead', () => moveTo(false), { ...clip, accelerator: '[' });
  add('clip.move-out', 'M&ove End to Playhead', () => moveTo(true), { ...clip, accelerator: ']' });
  add('clip.move-up', 'Move &Up', () => shift(-1), { menu: 'Clip', accelerator: 'Alt+Up', enabled: () => canShift(-1) });
  add('clip.move-down', 'Move Do&wn', () => shift(1), { menu: 'Clip', accelerator: 'Alt+Down', enabled: () => canShift(1) });
  add('clip.move-start', 'Move to Start', toStart, { menu: 'Clip', enabled: () => picked().length > 0 && early() > 0 });
  add('clip.rename', '&Rename…', rename, clip);
  add('clip.detach-audio', '&Detach Audio', detach, clip);
  add('clip.replace', 'Repla&ce Media…', replace, clip);
  add('timeline.add-picture', 'Add &Video Track', () => { checkpoint('Add Track'); addTrack(ed.project, 'picture'); changed('doc'); }, { menu: 'Clip/&Tracks' });
  add('timeline.add-sound', 'Add &Audio Track', () => { checkpoint('Add Track'); addTrack(ed.project, 'sound'); changed('doc'); }, { menu: 'Clip/&Tracks' });
  add('timeline.add-track', 'Add &Other Track…', () => { const b = document.querySelector('.tl-bar .add'), r = b?.getBoundingClientRect(); if (r) trackMenu(r.left, r.bottom); }, { menu: 'Clip/&Tracks' });
  add('play.prev-edit', 'Pre&vious Edit or Keyframe', () => jump(-1), { menu: 'Playback', accelerator: 'J', separator: true });
  add('play.next-edit', 'Ne&xt Edit or Keyframe', () => jump(1), { menu: 'Playback', accelerator: 'K' });
  add('play.area-start', '&Begin Work Area', () => area(0), { menu: 'Playback', accelerator: 'B', separator: true });
  add('play.area-end', 'E&nd Work Area', () => area(1), { menu: 'Playback', accelerator: 'N' });
  add('play.area-clear', '&Clear Work Area', () => { ed.range = null; changed('time'); }, { menu: 'Playback', enabled: () => !!ed.range });
  add('timeline.in', 'Zoom Timeline In', () => zoom(1.2), { menu: 'View', accelerator: '=', separator: true });
  add('timeline.out', 'Zoom Timeline Out', () => zoom(1 / 1.2), { menu: 'View', accelerator: '-' });
  add('timeline.fit', 'Fit Timeline', fitAll, { menu: 'View', accelerator: 'Shift+Z' });
  add('timeline.snap', 'Snap', () => { setSnap(!snapOn); changed('view'); }, { menu: 'View', checked: () => snapOn });
}
void fpsOf;
