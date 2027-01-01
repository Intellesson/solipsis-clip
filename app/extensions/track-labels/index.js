// Labels on the timeline (what they are: /js/labels.js): on a label track, or on a
// clip with sound. A point label is a flag with a line at its moment; a region label a bar,
// made from the stretch highlighted on the ruler, or by linking a point to another. Names that would cover each
// other go in rows, and the track is as tall as they need.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { TICKS, frameTicks, snapFrame, readTime, timecode } from '/js/time.js';
import { nextId, endOf, trackOf, hasSound, findClip } from '/js/model.js';
import { allLabels, labelsOn, linkOf, toMedia } from '/js/labels.js';
import { addTrackOf } from '/js/track-names.js';
import { ask } from '/js/dialog.js';
import { now } from '/js/player.js';
import { nameWidth } from '/ext/timeline/layers.js';
import { highlight } from '/ext/timeline/highlight.js';

const COLOURS = ['#7a5cd6', '#2f8f83', '#c2562f', '#3d74c9', '#a8407f', '#7d8a2e', '#9a6a1f', '#5a6b86'];
// Those of one name (Chorus, Chorus 2) are one colour.
const base = (n) => n.toLowerCase().replace(/[\s\d]+$/, '') || n;
const named = (all) => [...new Set(all.map((l) => base(l.name)))];
const least = () => Math.round(frameTicks(ed.project.rate));
const keyOf = (l) => `${l.clip ? l.clip.id : l.track.id}/${l.id}`;
const find = (key) => allLabels(ed.project).find((l) => keyOf(l) === key) || null;
const heard = (c) => !!c && (trackOf(ed.project, c)?.kind === 'sound' || hasSound(ed.project, c));

// ---------- changing them (the caller makes the undo step) ----------
const listOf = (l) => (l.clip ? l.clip.ext.labels : l.track.labels), raw = (l) => listOf(l).find((x) => x.id === l.id);
const move = (l, x, at, length) => Object.assign(x, l.clip ? toMedia(l.clip, at, length) : { at, length });
const order = (l) => { if (!l.clip) l.track.labels.sort((a, b) => a.at - b.at); };
// A region linked to a point moves that point too, whichever of the two comes first.
function setTo(l, at, length) {
  const x = raw(l), o = linkOf(listOf(l), x), key = l.clip ? 'from' : 'at';
  if (o) { const [a, b] = x[key] <= o[key] ? [x, o] : [o, x], far = o.length; move(l, a, at, 0); move(l, b, at + length, 0); if (far) o.length = far; } else move(l, x, at, length);
  order(l);
}
function drop(l) { if (l.clip) l.clip.ext.labels = l.clip.ext.labels.filter((x) => x.id !== l.id); else l.track.labels = l.track.labels.filter((x) => x.id !== l.id); }
// on: a clip or a label track.
function put(on, name, at, length = 0) {
  const id = nextId(ed.project, 'l');
  if (on.clips) { on.labels = [...(on.labels || []), { id, at, length, name }].sort((a, b) => a.at - b.at); return `${on.id}/${id}`; }
  on.ext.labels = [...(Array.isArray(on.ext.labels) ? on.ext.labels : []), { id, name, ...toMedia(on, at, length) }]; return `${on.id}/${id}`;
}
const of = (on) => (on.clips ? labelsOn(on) : labelsOn({ clips: [on] }).map((l) => ({ ...l, track: trackOf(ed.project, on) })));
const beside = (l) => of(l.clip || l.track).filter((x) => x.id !== l.id);
// On a sound a label is exactly where it is put; on a label track, on a frame.
const spot = (on, t) => (on.clips ? Math.max(0, snapFrame(t, ed.project.rate)) : Math.round(Math.max(on.at, Math.min(endOf(on) - 1, t))));
const start = (on, t, name) => put(on, name, spot(on, t));
const nameFor = (on) => { const n = of(on).map((l) => /^Label (\d+)$/.exec(l.name)?.[1]).filter(Boolean).map(Number); return `Label ${Math.max(0, ...n) + 1}`; };
const askName = async (title, value) => (await ask(title, [{ key: 'name', label: 'Name', text: true, value }]))?.name?.trim() || null;
const again = (id) => ed.project.tracks.find((x) => x.id === id) || findClip(ed.project, id)?.clip;
async function addAt(on, t) { const id = on.id, name = await askName('Add Point Label', nameFor(on)), to = name && again(id); if (!to) return; checkpoint('Add Point Label'); start(to, t, name); changed('doc'); }
// The highlighted stretch as a region, the only way to draw one (the user, 2027-01-01): on the sound or
// label track it was right-clicked on, else the selected sound, if all of it is there; else the label track.
async function addRegion([a, b], { clip, track }) {
  const whole = (c) => c && heard(c) && !trackOf(ed.project, c).locked && a >= c.at && b <= endOf(c), free = (x) => x?.kind === 'label' && !x.locked;
  const on = whole(clip) ? clip : free(track) ? track : selectedClips().find(whole) || ed.project.tracks.find(free), name = await askName('Add Region Label', on ? nameFor(on) : 'Label 1');
  if (!name) return;
  const had = on && again(on.id); checkpoint('Add Region Label'); const to = had || addTrackOf(ed.project, 'label'), at = to.clips ? spot(to, a) : a, end = to.clips ? Math.max(at + least(), snapFrame(b, ed.project.rate)) : b;
  put(to, name, at, end - at); highlight(); changed('doc');
}
async function rename(key) { const l = find(key), name = l && await askName('Rename Label', l.name), now = name && name !== l.name && find(key); if (!now) return; checkpoint('Rename Label'); raw(now).name = name; changed('doc'); }
// At the playhead: on the selected sound there, else the label track, made if there is none.
function here() {
  const t = now(), clip = selectedClips().find((c) => heard(c) && !trackOf(ed.project, c).locked && t >= c.at && t < endOf(c)), track = clip || ed.project.tracks.find((x) => x.kind === 'label' && !x.locked);
  if (track && !ed.playing) { addAt(track, t); return; }
  checkpoint('Add Point Label'); const on = track || addTrackOf(ed.project, 'label'); start(on, t, nameFor(on)); changed('doc');
  if (!track && !ed.playing) rename(keyOf(of(on)[0]));
}
const step = (what, fn) => () => { checkpoint(what); fn(); changed('doc'); };
function link(key, id) { const l = find(key); if (l) raw(l).to = id; }
// As a point again: at its start.
function toPoint(l) { const x = raw(l), at = l.at; delete x.to; move(l, x, at, 0); order(l); }
// At the playhead, never where the mouse is, and wherever was right-clicked on the label track, made if
// there is none (the user, 2027-01-01); a sound has a row of its own for one on itself, if it is under the playhead.
const onTrack = () => { const t = now(), track = ed.project.tracks.find((x) => x.kind === 'label' && !x.locked); if (track) { addAt(track, t); return; } checkpoint('Add Point Label'); const on = addTrackOf(ed.project, 'label'), key = start(on, t, nameFor(on)); changed('doc'); rename(key); };
const adding = (on = null) => [['Add Point Label at Playhead…', on ? (on.locked ? null : () => addAt(on, now())) : onTrack]];
const onSound = (c) => [['Add Point Label to Sound at Playhead…', trackOf(ed.project, c).locked || now() < c.at || now() >= endOf(c) ? null : () => addAt(c, now())]];
function menu({ key }) {
  const l = find(key); if (!l) return [];
  const others = beside(l).filter((x) => x.point && x.at !== l.at), after = others.filter((x) => x.at > l.at), list = [...after, ...others.filter((x) => x.at < l.at).reverse()].slice(0, 20), bars = of(l.clip || l.track).filter((x) => !x.point && !x.linked);
  return [['Rename Label…', () => rename(key)],
    ...(l.point && list.length ? [['Link to', null, list.map((x) => [`${x.name}  ${timecode(x.at, ed.project.rate)}`, step('Link Labels', () => link(key, x.id))])]] : []),
    ...(l.linked ? [['Unlink', step('Unlink Labels', () => { const x = raw(l); delete x.to; x.length = 0; })]] : l.point ? [] : [['Change to Point Label', step('Change to Point Label', () => toPoint(l))]]),
    ...(!l.point && !l.linked && bars.length > 1 ? [['Change All to Point Labels', step('Change to Point Labels', () => { for (const x of bars) toPoint(x); })]] : [])];
}

// ---------- where their names go ----------
const HIGH = 15, MOST = 6, GAP = 3, laid = new Map();   // laid: by clip or track, for as long as it stays the same
const onMany = (on) => (on.clips ? on.labels : on.ext?.labels)?.length > 0;
// { rows, by: id -> { row, wide } }. Past MOST rows a name is cut off where the next one begins.
function layOf(on) {
  if (!onMany(on)) return { rows: 0, by: new Map() };
  const scale = ed.timeline.scale / TICKS, list = of(on), key = JSON.stringify([ed.timeline.scale, list.map((l) => [l.id, l.at - (on.at || 0), l.length, nameWidth(l.name, HIGH)])]), was = laid.get(on.id);
  if (was?.key === key) return was;
  const ends = [], last = [], by = new Map();
  for (const l of list) {
    const x = l.at * scale, wide = Math.min(150, nameWidth(l.name, HIGH) + 10), w = Math.max(wide + GAP, l.length * scale), me = { row: ends.findIndex((e) => e <= x + 0.01), wide };
    if (me.row < 0 && ends.length < MOST) me.row = ends.length;
    if (me.row < 0) { me.row = last.reduce((best, q, i) => (q.x < last[best].x ? i : best), 0); const q = last[me.row]; q.me.wide = Math.max(2, Math.min(q.me.wide, x - q.x - 1)); }
    ends[me.row] = x + w; last[me.row] = { x, me }; by.set(l.id, me);
  }
  const got = { key, rows: ends.length, by };
  if (laid.size > 200) laid.clear();
  laid.set(on.id, got); return got;
}

export function activate(api) {
  api.timeline.track({ id: 'label', name: 'Label', kind: 'label' });
  api.timeline.layer({
    id: 'labels', name: 'Label',
    room: (c) => (onMany(c) ? layOf(c).rows * HIGH : 0),
    tall: (track) => (track.kind === 'label' && onMany(track) ? 10 + layOf(track).rows * HIGH : 0),
    items() {
      const all = allLabels(ed.project), names = named(all), lay = new Map();
      return all.map((l) => {
        const on = l.clip || l.track; if (!lay.has(on)) lay.set(on, layOf(on).by);
        const { row, wide } = lay.get(on).get(l.id);
        return { key: keyOf(l), ...(l.clip ? { clip: l.clip.id, y: 16 + row * HIGH, room: true, fine: true } : { track: l.track.id, y: 5 + row * HIGH }), h: HIGH, wide, point: l.point, line: true, at: l.at, length: l.length, label: l.name, tip: `${l.name}  ${timecode(l.at, ed.project.rate)}`, color: COLOURS[names.indexOf(base(l.name)) % COLOURS.length] };
      });
    },
    set({ key }, { at, length }) { const l = find(key); if (l) setTo(l, at, length); },
    duplicate({ key }) { const l = find(key); return put(l.clip || l.track, l.name, l.at, l.length); },
    remove({ key }) { const l = find(key); if (l) drop(l); },
    copy({ key }) { const l = find(key); return { name: l.name, length: l.length, on: (l.clip || l.track).id }; },
    paste(d, t) {
      const clip = selectedClips().find((c) => heard(c) && t >= c.at && t < endOf(c)), on = clip || ed.project.tracks.find((x) => x.id === d.on && x.kind === 'label') || ed.project.tracks.find((x) => x.kind === 'label');
      if (!on || (on.clips ? on : trackOf(ed.project, on)).locked) return null;
      return put(on, d.name, spot(on, t), on.clips ? d.length : Math.min(d.length, endOf(on) - t));
    },
    open({ key }) { rename(key); },
    menu,
    clipMenu: (c) => [...adding(), ...(heard(c) ? onSound(c) : [])],
    spanMenu: (span, at) => [['Add Region Label…', () => addRegion(span, at)]],
    trackMenu: (track) => adding(track?.kind === 'label' ? track : null),
    openTrack: (at) => { if (at.track.kind !== 'label' || at.track.locked) return false; addAt(at.track, now()); return true; },
    trackButtons: (track) => (track.kind === 'label' ? [{ icon: '<path d="M8 3v10M3 8h10"/>', title: 'Add Point Label at Playhead (Shift+M)', run: () => { if (!track.locked) addAt(track, now()); } }] : []),
    snaps: () => allLabels(ed.project).flatMap((l) => [l.at, l.at + l.length].map((at) => ({ at, key: keyOf(l), clip: l.clip?.id }))),
  });
  api.commands.add('labels.add', here, { label: 'Add Point &Label', menu: 'Playback', accelerator: 'Shift+M' });
  api.menus.add({ path: 'E&xtensions/&Labels', label: '&Add Point Label', command: 'labels.add' });
  api.agent.tool({
    name: 'labels', kind: 'edit',
    description: 'Point labels (one moment, such as a beat) and region labels (a stretch, such as a verse), on a label track or on a clip with sound, where they are kept exactly and move with it (get_project lists them too). Markers are something else: points on the ruler. action "list" gives them; "add" puts labels ({ name, start, end }: without end it is a point) on a clip or a label track by its id, or on the first label track, made if there is none; "set" renames or moves one by its id; "link" makes the first of ids a region that goes to the second, and so on along the list, following them when they move; "unlink" makes them points again; "delete" takes some away.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'set', 'link', 'unlink', 'delete'] }, on: { type: 'string', description: 'a clip or a label track' }, labels: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, start: { type: 'string', description: 'h:m:s:f, or seconds as 1.5s' }, end: { type: 'string' } }, required: ['name', 'start'] } }, ids: { type: 'array', items: { type: 'string' } }, name: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' } }, required: ['action'] },
    run({ action, on, labels = [], ids = [], name, start: from, end }) {
      const p = ed.project, time = (s, what) => { const t = readTime(String(s), p.rate); if (!Number.isFinite(t)) throw new Error(`${what} isn't a time.`); return t; }, get = (id) => { const l = allLabels(p).find((x) => x.id === id); if (!l) throw new Error(`There is no label ${id}.`); if (l.track.locked) throw new Error(`Label ${id} is on a locked track.`); return l; };
      if (action === 'add') {
        if (!labels.length) throw new Error('labels is missing.');
        let to = on ? p.tracks.find((t) => t.id === on && t.kind === 'label') || findClip(p, on)?.clip : p.tracks.find((t) => t.kind === 'label' && !t.locked);
        if (on && !to) throw new Error(`${on} is not a clip or a label track.`);
        if (to && !to.clips && !heard(to)) throw new Error(`${on} has no sound: labels go on a sound or a label track.`);
        if (to && (to.clips ? to : trackOf(p, to)).locked) throw new Error('Its track is locked.');
        const list = labels.map((l) => { const a = time(l.start, 'start'), b = l.end === undefined ? null : time(l.end, 'end'); if (b !== null && b <= a) throw new Error(`"${l.name}" ends before it starts.`); if (to && !to.clips && (a < to.at || a >= endOf(to))) throw new Error(`"${l.name}" isn't within ${on}.`); return { name: String(l.name).trim() || 'Label', a, b }; });
        checkpoint('Add Labels'); to ||= addTrackOf(p, 'label'); for (const l of list) { const a = spot(to, l.a), b = l.b === null ? a : to.clips ? Math.max(a + least(), snapFrame(l.b, p.rate)) : Math.min(endOf(to), l.b); put(to, l.name, a, b - a); } changed('doc');
      } else if (action === 'set') {
        const l = get(ids[0]), a = from === undefined ? l.at : time(from, 'start'), b = end === undefined ? a + l.length : time(end, 'end'); if (end !== undefined && b <= a) throw new Error('It ends before it starts.');
        checkpoint('Change Label'); if (name?.trim()) raw(l).name = name.trim(); setTo(l, a, b - a); changed('doc');
      } else if (action === 'link') {
        const list = ids.map(get); if (list.length < 2) throw new Error('ids needs two labels or more.'); if (list.some((l) => (l.clip || l.track) !== (list[0].clip || list[0].track))) throw new Error('They are not on the same sound or track.');
        checkpoint('Link Labels'); list.slice(0, -1).forEach((l, i) => { raw(l).to = list[i + 1].id; }); changed('doc');
      } else if (action === 'unlink') { const list = ids.map(get); if (!list.length) throw new Error('ids is missing.'); checkpoint('Unlink Labels'); for (const l of list) toPoint(l); changed('doc');
      } else if (action === 'delete') { const list = ids.map(get); if (!list.length) throw new Error('ids is missing.'); checkpoint('Delete Labels'); for (const l of list) drop(l); changed('doc'); }
      return allLabels(p).map((l) => `${l.id} ${l.point ? `point ${timecode(l.at, p.rate)} (${(l.at / TICKS).toFixed(3)} s)` : `region ${timecode(l.at, p.rate)}-${timecode(l.at + l.length, p.rate)} (${(l.at / TICKS).toFixed(2)} s, ${(l.length / TICKS).toFixed(2)} s long)${l.linked ? ' linked' : ''}`} "${l.name}" on ${l.clip ? `clip ${l.clip.id}` : `track ${l.track.id}`}`).join('\n') || 'No labels.';
    },
  });
}
