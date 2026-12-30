// Labels on the timeline (what they are: /js/labels.js): bars on a label track, or on a
// clip with sound. A new one lasts until the next, and ends the one it is put in.

import { ed, changed, checkpoint, selectedClips, endTime } from '/js/editor.js';
import { TICKS, frameTicks, snapFrame, readTime, timecode } from '/js/time.js';
import { nextId, endOf, trackOf, hasSound, findClip } from '/js/model.js';
import { allLabels, labelsOn, toMedia } from '/js/labels.js';
import { addTrackOf } from '/js/track-names.js';
import { ask } from '/js/dialog.js';

const COLOURS = ['#7a5cd6', '#2f8f83', '#c2562f', '#3d74c9', '#a8407f', '#7d8a2e', '#9a6a1f', '#5a6b86'];
// Those of one name (Chorus, Chorus 2) are one colour.
const base = (n) => n.toLowerCase().replace(/[\s\d]+$/, '') || n;
const named = (all) => [...new Set(all.map((l) => base(l.name)))];
const least = () => Math.round(frameTicks(ed.project.rate));
const keyOf = (l) => `${l.clip ? l.clip.id : l.track.id}/${l.id}`;
const find = (key) => allLabels(ed.project).find((l) => keyOf(l) === key) || null;
const heard = (c) => !!c && (trackOf(ed.project, c)?.kind === 'sound' || hasSound(ed.project, c));

// ---------- changing them (the caller makes the undo step) ----------
const raw = (l) => (l.clip ? l.clip.ext.labels : l.track.labels).find((x) => x.id === l.id);
function setTo(l, at, length) { const x = raw(l); if (l.clip) Object.assign(x, toMedia(l.clip, at, length)); else { Object.assign(x, { at, length }); l.track.labels.sort((a, b) => a.at - b.at); } }
function drop(l) { if (l.clip) l.clip.ext.labels = l.clip.ext.labels.filter((x) => x.id !== l.id); else l.track.labels = l.track.labels.filter((x) => x.id !== l.id); }
// on: a clip or a label track.
function put(on, name, at, length) {
  const id = nextId(ed.project, 'l');
  if (on.clips) { on.labels = [...(on.labels || []), { id, at, length, name }].sort((a, b) => a.at - b.at); return `${on.id}/${id}`; }
  on.ext.labels = [...(Array.isArray(on.ext.labels) ? on.ext.labels : []), { id, name, ...toMedia(on, at, length) }]; return `${on.id}/${id}`;
}
const of = (on) => (on.clips ? labelsOn(on) : labelsOn(trackOf(ed.project, on)).filter((l) => l.clip === on));
function start(on, t, name, end = null) {
  const near = of(on), hi = on.clips ? Infinity : endOf(on), at = Math.max(on.clips ? 0 : on.at, Math.min(hi - least(), snapFrame(t, ed.project.rate)));
  const same = near.find((l) => Math.abs(l.at - at) < least() / 2);
  if (same) { if (end) setTo(same, at, end - at); raw(same).name = name; return keyOf(same); }
  const in_ = near.findLast((l) => l.at < at && l.at + l.length > at), next = near.find((l) => l.at > at);
  const until = Math.min(hi, end ?? (in_ ? in_.at + in_.length : next ? next.at : on.clips ? Math.max(endTime(), at + 8 * TICKS) : hi));
  if (in_) setTo(in_, in_.at, at - in_.at);
  return put(on, name, at, Math.max(least(), until - at));
}
const nameFor = (on) => { const n = of(on).map((l) => /^Label (\d+)$/.exec(l.name)?.[1]).filter(Boolean).map(Number); return `Label ${Math.max(0, ...n) + 1}`; };
const askName = async (title, value) => (await ask(title, [{ key: 'name', label: 'Name', text: true, value }]))?.name?.trim() || null;
async function addAt(on, t) { const id = on.id, name = await askName('Add Label', nameFor(on)); const now = name && (ed.project.tracks.find((x) => x.id === id) || findClip(ed.project, id)?.clip); if (!now) return; checkpoint('Add Label'); start(now, t, name); changed('doc'); }
async function rename(key) { const l = find(key), name = l && await askName('Rename Label', l.name), now = name && name !== l.name && find(key); if (!now) return; checkpoint('Rename Label'); raw(now).name = name; changed('doc'); }
// At the playhead: on the selected sound there, else the label track, made if there is none.
function here() {
  const t = ed.t, clip = selectedClips().find((c) => heard(c) && !trackOf(ed.project, c).locked && t >= c.at && t < endOf(c)), track = clip || ed.project.tracks.find((x) => x.kind === 'label' && !x.locked);
  if (track && !ed.playing) { addAt(track, t); return; }
  checkpoint('Add Label'); const on = track || addTrackOf(ed.project, 'label'); start(on, t, nameFor(on)); changed('doc');
  if (!track && !ed.playing) rename(keyOf(of(on)[0]));
}

export function activate(api) {
  api.timeline.track({ id: 'label', name: 'Label', kind: 'label' });
  api.timeline.layer({
    id: 'labels', name: 'Label',
    items() { const all = allLabels(ed.project), names = named(all); return all.map((l) => ({ key: keyOf(l), ...(l.clip ? { clip: l.clip.id, y: 16, h: 15 } : { track: l.track.id, y: 5, h: 29 }), at: l.at, length: l.length, label: l.name, tip: l.name, color: COLOURS[names.indexOf(base(l.name)) % COLOURS.length] })); },
    set({ key }, { at, length }) { const l = find(key); if (l) setTo(l, at, length); },
    duplicate({ key }) { const l = find(key); return put(l.clip || l.track, l.name, l.at, l.length); },
    remove({ key }) { const l = find(key); if (l) drop(l); },
    copy({ key }) { const l = find(key); return { name: l.name, length: l.length, on: (l.clip || l.track).id }; },
    paste(d, t) {
      const clip = selectedClips().find((c) => heard(c) && t >= c.at && t < endOf(c)), on = clip || ed.project.tracks.find((x) => x.id === d.on && x.kind === 'label') || ed.project.tracks.find((x) => x.kind === 'label');
      if (!on || (on.clips ? on : trackOf(ed.project, on)).locked) return null;
      return put(on, d.name, t, on.clips ? d.length : Math.min(d.length, endOf(on) - t));
    },
    open({ key }) { rename(key); },
    menu: ({ key }) => [['Rename Label…', () => rename(key)]],
    clipMenu: (c, t) => (heard(c) ? [['Add Label Here…', trackOf(ed.project, c).locked ? null : () => addAt(c, t ?? ed.t)]] : []),
    trackMenu: (track, t) => (track.kind === 'label' ? [['Add Label Here…', track.locked ? null : () => addAt(track, t ?? ed.t)]] : []),
    openTrack: (at) => { if (at.track.kind !== 'label' || at.track.locked) return false; addAt(at.track, at.t); return true; },
    trackButtons: (track) => (track.kind === 'label' ? [{ icon: '<path d="M8 3v10M3 8h10"/>', title: 'Add Label at Playhead (Shift+M)', run: () => { if (!track.locked) addAt(track, ed.t); } }] : []),
    snaps: () => allLabels(ed.project).flatMap((l) => [l.at, l.at + l.length].map((at) => ({ at, key: keyOf(l), clip: l.clip?.id }))),
  });
  api.commands.add('labels.add', here, { label: 'Add &Label', menu: 'Playback', accelerator: 'Shift+M' });
  api.menus.add({ path: 'E&xtensions/&Labels', label: '&Add Label', command: 'labels.add' });
  api.agent.tool({
    name: 'labels', kind: 'edit',
    description: 'Named stretches of the timeline, such as the verses and choruses of a song, on a label track or on a clip with sound (get_project lists them too). action "list" gives them; "add" puts labels ({ name, start, end }) on a clip or a label track by its id, or on the first label track, made if there is none; "set" renames or moves one by its id; "delete" takes some away.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'set', 'delete'] }, on: { type: 'string', description: 'a clip or a label track' }, labels: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, start: { type: 'string', description: 'h:m:s:f, or seconds as 1.5s' }, end: { type: 'string' } }, required: ['name', 'start'] } }, ids: { type: 'array', items: { type: 'string' } }, name: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' } }, required: ['action'] },
    run({ action, on, labels = [], ids = [], name, start: from, end }) {
      const p = ed.project, time = (s, what) => { const t = readTime(String(s), p.rate); if (!Number.isFinite(t)) throw new Error(`${what} isn't a time.`); return snapFrame(t, p.rate); }, get = (id) => { const l = allLabels(p).find((x) => x.id === id); if (!l) throw new Error(`There is no label ${id}.`); if (l.track.locked) throw new Error(`Label ${id} is on a locked track.`); return l; };
      if (action === 'add') {
        if (!labels.length) throw new Error('labels is missing.');
        let to = on ? p.tracks.find((t) => t.id === on && t.kind === 'label') || findClip(p, on)?.clip : p.tracks.find((t) => t.kind === 'label' && !t.locked);
        if (on && !to) throw new Error(`${on} is not a clip or a label track.`);
        if (to && !to.clips && !heard(to)) throw new Error(`${on} has no sound: labels go on a sound or a label track.`);
        if (to && (to.clips ? to : trackOf(p, to)).locked) throw new Error('Its track is locked.');
        const list = labels.map((l) => { const a = time(l.start, 'start'), b = l.end === undefined ? null : time(l.end, 'end'); if (b !== null && b <= a) throw new Error(`"${l.name}" ends before it starts.`); if (to && !to.clips && (a < to.at || a >= endOf(to))) throw new Error(`"${l.name}" isn't within ${on}.`); return { name: String(l.name).trim() || 'Label', a, b }; });
        checkpoint('Add Labels'); to ||= addTrackOf(p, 'label'); for (const l of list) start(to, l.a, l.name, l.b); changed('doc');
      } else if (action === 'set') {
        const l = get(ids[0]), a = from === undefined ? l.at : time(from, 'start'), b = end === undefined ? (from === undefined ? l.at + l.length : a + l.length) : time(end, 'end'); if (b <= a) throw new Error('It ends before it starts.');
        checkpoint('Change Label'); if (name?.trim()) raw(l).name = name.trim(); setTo(l, a, b - a); changed('doc');
      } else if (action === 'delete') { const list = ids.map(get); if (!list.length) throw new Error('ids is missing.'); checkpoint('Delete Labels'); for (const l of list) drop(l); changed('doc'); }
      return allLabels(p).map((l) => `${l.id} ${timecode(l.at, p.rate)}-${timecode(l.at + l.length, p.rate)} (${(l.at / TICKS).toFixed(2)} s, ${(l.length / TICKS).toFixed(2)} s long) "${l.name}" on ${l.clip ? `clip ${l.clip.id}` : `track ${l.track.id}`}`).join('\n') || 'No labels.';
    },
  });
}
