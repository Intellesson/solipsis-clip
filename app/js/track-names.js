// What a track is called: by what is on it ("Text Track 1"), worked out as it is
// asked for, until the user names it. Such a track is stored as V1, A1…

import { clipKinds } from './registry.js';

const OWN = /^[VA]\d+$/;
export const unnamed = (t) => OWN.test(t.name);
const MEDIA = { video: 'Video', image: 'Image', audio: 'Audio' };
// A clip kind may say another word for its track (track).
const wordOf = (kind) => MEDIA[kind] || clipKinds.get(kind)?.track || clipKinds.get(kind)?.name || 'Video';
function typeOf(t) {
  if (t.kind === 'sound') return 'Audio';
  const n = new Map();
  for (const c of t.clips) { const w = wordOf(c.kind); n.set(w, (n.get(w) || 0) + 1); }
  // One with film on it is a video track; else what there is most of.
  return !n.size || n.has('Video') ? 'Video' : [...n].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
// Pictures are counted from the lowest up, sound from the highest down.
export function trackName(p, t) {
  if (!unnamed(t)) return t.name;
  const type = typeOf(t), like = p.tracks.filter((x) => x.kind === t.kind && unnamed(x) && typeOf(x) === type), i = like.indexOf(t);
  return `${type} Track ${t.kind === 'sound' ? i + 1 : like.length - i}`;
}
