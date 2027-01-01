// Labels, on a label track (track.labels = [{ id, at, length, name, to? }]) or on a clip
// with sound (clip.ext.labels = [{ id, from, length, name, to? }], from and length in its
// media, so they stay with the sound however the clip is cut, moved or trimmed).
// A point label has no length. A region label has one, or goes to the point label it is
// linked to (to, its id) and follows it. No DOM: the labels extension shows them.

import { endOf } from './model.js';

const onClip = (c) => (Array.isArray(c.ext?.labels) ? c.ext.labels.filter((l) => l && Number.isFinite(l.from)) : []);
// Where a clip's label is on the timeline, what is cut off left out; null when all of it is.
function place(c, from, length) {
  const a = Math.round(c.at + (from - c.in) / c.speed), b = Math.round(c.at + (from + length - c.in) / c.speed), at = Math.max(c.at, a), end = Math.min(endOf(c), b);
  return length ? (end > at ? { at, length: end - at } : null) : a >= c.at && a < endOf(c) ? { at: a, length: 0 } : null;
}
export const toMedia = (c, at, length) => ({ from: Math.round(c.in + (at - c.at) * c.speed), length: length ? Math.max(1, Math.round(length * c.speed)) : 0 });
// The label l is linked to, among those beside it.
export const linkOf = (list, l) => (l.to && l.to !== l.id && list.find((x) => x.id === l.to)) || null;
function spans(list, key) {
  return list.map((l) => { const o = linkOf(list, l), a = o ? Math.min(l[key], o[key]) : l[key], length = o ? Math.abs(o[key] - l[key]) : Math.max(0, l.length || 0); return { l, a, length, linked: !!o }; });
}
const one = ({ l, linked }, at, track, clip) => ({ id: l.id, name: String(l.name || 'Label'), ...at, point: !at.length, linked, track, ...(clip && { clip }) });
// [{ id, name, at, length, point, linked, track, clip? }] in the timeline's time, in order.
export const labelsOn = (track) => [
  ...spans(track.labels || [], 'at').map((s) => one(s, { at: s.a, length: s.length }, track)),
  ...track.clips.flatMap((clip) => (clip.ext?.labels ? spans(onClip(clip), 'from').map((s) => { const at = place(clip, s.a, s.length); return at && one(s, at, track, clip); }).filter(Boolean) : [])),
].sort((a, b) => a.at - b.at);
export const allLabels = (p) => p.tracks.flatMap(labelsOn).sort((a, b) => a.at - b.at);
// The stretches they mark: the regions, or where a sound or track has only points, from each to the next.
export function stretches(p) {
  const by = new Map(), end = Math.max(0, ...p.tracks.flatMap((t) => t.clips.map(endOf)));
  for (const l of allLabels(p)) { const k = l.clip || l.track; by.set(k, [...(by.get(k) || []), l]); }
  return [...by.values()].flatMap((list) => (list.some((l) => !l.point) ? list.filter((l) => !l.point) : list.map((l, i) => ({ ...l, length: (list[i + 1]?.at ?? (l.clip ? endOf(l.clip) : end)) - l.at })).filter((l) => l.length > 0))).sort((a, b) => a.at - b.at);
}
