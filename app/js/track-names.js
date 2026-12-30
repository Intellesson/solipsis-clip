// What a track is called: by what is on it ("Text Track 1"), worked out as it is
// asked for, until the user names it. Such a track is stored as V1, A1…

import { clipKinds, trackTypes } from './registry.js';
import { addTrack } from './model.js';

const OWN = /^[VAL]\d+$/;
export const unnamed = (t) => OWN.test(t.name);
const MEDIA = { video: 'Video', image: 'Image', audio: 'Audio' };
// A clip kind may say another word for its track (track).
const wordOf = (kind) => MEDIA[kind] || clipKinds.get(kind)?.track || clipKinds.get(kind)?.name || 'Video';
function typeOf(t) {
  if (t.kind === 'sound') return 'Audio';
  if (t.kind === 'label') return 'Label';
  if (!t.clips.length && t.holds) return wordOf(t.holds);
  const n = new Map();
  for (const c of t.clips) { const w = wordOf(c.kind); n.set(w, (n.get(w) || 0) + 1); }
  // One with film on it is a video track; else what there is most of.
  return !n.size || n.has('Video') ? 'Video' : [...n].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
// Pictures are counted from the lowest up, sound from the highest down.
export function trackName(p, t) {
  if (!unnamed(t)) return t.name;
  const type = typeOf(t), like = p.tracks.filter((x) => x.kind === t.kind && unnamed(x) && typeOf(x) === type), i = like.indexOf(t);
  return `${type} Track ${t.kind !== 'picture' ? i + 1 : like.length - i}`;
}
// Every kind of track there can be: [{ id, name, kind }]. Video, Audio and what extensions
// add first, then one for each kind of clip the app makes.
export function trackKinds() {
  const out = [{ id: 'video', name: 'Video', kind: 'picture' }, { id: 'audio', name: 'Audio', kind: 'sound' }, ...trackTypes.entries().map(([id, t]) => ({ id, name: t.name, kind: t.kind }))], had = new Set(out.map((k) => k.name));
  const made = clipKinds.entries().filter(([, d]) => d.made !== false).map(([id]) => ({ id, name: wordOf(id), kind: 'picture' })).sort((a, b) => a.name.localeCompare(b.name));
  for (const k of made) if (!had.has(k.name)) { had.add(k.name); out.push(k); }
  return out;
}
export function addTrackOf(p, id) {
  const k = trackKinds().find((x) => x.id === id) || trackKinds()[id === 'sound' ? 1 : 0], t = addTrack(p, k.kind);
  if (k.kind === 'label') t.labels = []; else if (k.kind === 'picture' && k.id !== 'video') t.holds = k.id;
  return t;
}
