// Labels: named stretches, on a label track (track.labels = [{ id, at, length, name }])
// or on a clip with sound (clip.ext.labels = [{ id, from, length, name }], from and length
// in its media, so they stay with the sound however the clip is cut, moved or trimmed).
// No DOM: the timeline shows them through the labels extension.

import { endOf } from './model.js';

const onClip = (c) => (Array.isArray(c.ext?.labels) ? c.ext.labels.filter((l) => l && Number.isFinite(l.from) && l.length > 0) : []);
// Where a clip's label is on the timeline, what is cut off left out; null when all of it is.
function place(c, l) {
  const at = Math.max(c.at, Math.round(c.at + (l.from - c.in) / c.speed)), end = Math.min(endOf(c), Math.round(c.at + (l.from + l.length - c.in) / c.speed));
  return end > at ? { at, length: end - at } : null;
}
export const toMedia = (c, at, length) => ({ from: Math.round(c.in + (at - c.at) * c.speed), length: Math.max(1, Math.round(length * c.speed)) });
// [{ id, name, at, length, track, clip? }] in the timeline's time, in order.
export const labelsOn = (track) => [...(track.labels || []).map((l) => ({ id: l.id, name: l.name, at: l.at, length: l.length, track })), ...track.clips.flatMap((clip) => onClip(clip).map((l) => { const at = place(clip, l); return at && { id: l.id, name: String(l.name || 'Label'), ...at, track, clip }; }).filter(Boolean))].sort((a, b) => a.at - b.at);
export const allLabels = (p) => p.tracks.flatMap(labelsOn).sort((a, b) => a.at - b.at);
