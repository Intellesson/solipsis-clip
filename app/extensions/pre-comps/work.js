// Making pre-comps, and putting their contents back. No page here: the project
// is changed, and whoever calls makes the checkpoint.

import { addTrack, endOf, findClip, insideOf, newClip, newTrack, nextId, placeClip, stretchClip, trimHead, trimTail } from '/js/model.js';

const plain = (t) => t.gain === 1 && !t.pan && !t.hidden && !t.muted && !t.solo;
const free = (t, a, b) => !t.clips.some((c) => c.at < b && endOf(c) > a);
export function trackIn(p, kind, at) {
  const t = newTrack(nextId(p, 't'), kind, `${kind === 'picture' ? 'V' : 'A'}${p.tracks.filter((x) => x.kind === kind).length + 1}`);
  p.tracks.splice(at, 0, t);
  return t;
}

// The clips with these ids become one, where the frontmost of them was; each
// keeps its place, its track's level and its order. Nothing else is moved: if
// another clip is in the way, the pre-comp gets a track of its own.
export function precompose(p, ids, name) {
  const from = p.tracks.map((track) => ({ track, clips: track.clips.filter((c) => ids.includes(c.id)) })).filter((x) => x.clips.length && !x.track.locked), clips = from.flatMap((x) => x.clips);
  if (!clips.length) return null;
  const a = Math.min(...clips.map((c) => c.at)), b = Math.max(...clips.map(endOf)), front = (from.find((x) => x.track.kind === 'picture') || from[0]).track, solo = from.some((x) => x.track.solo);
  const tracks = from.map(({ track, clips: list }) => ({ ...structuredClone({ ...track, clips: [] }), id: nextId(p, 't'), locked: false, clips: list }));
  for (const { track, clips: list } of from) track.clips = track.clips.filter((c) => !list.includes(c));
  for (const c of clips) c.at -= a;
  const usual = front.gain === 1 && !front.pan && !front.hidden && !front.muted && front.solo === solo, host = usual && free(front, a, b) ? front : trackIn(p, front.kind, p.tracks.indexOf(front));
  if (host !== front) host.solo = solo;
  const made = newClip({ id: nextId(p, 'c'), kind: 'precomp', name, at: a, length: b - a, comp: { size: [...p.size], tracks, markers: [] } });
  placeClip(p, host, made);
  return made;
}

// What of its own a pre-comp would lose with its contents put back.
export const ownLook = (c) => ['x', 'y', 'rotation', 'anchorX', 'anchorY'].some((k) => c[k] !== 0) || ['scaleX', 'scaleY', 'opacity'].some((k) => c[k] !== 100) || c.gain !== 1 || c.pan !== 0 || c.blend !== 'normal' || c.effects.length > 0 || c.masks.length > 0 || !!c.transIn || !!c.transOut || c.fadeIn > 0 || c.fadeOut > 0;
// The contents back on the timeline where they play, at the speed they played. Returns their ids.
export function release(p, id) {
  const { clip: c, track: host } = findClip(p, id), a = c.at, b = endOf(c), out = [];
  host.clips.splice(host.clips.indexOf(c), 1);
  let under = p.tracks.indexOf(host), first = true;
  for (const t of c.comp.tracks) {
    const list = [];
    for (const x of t.clips) {
      const at = Math.round(a + (x.at - c.in) / c.speed);
      if (c.speed !== 1) stretchClip(p, x, x.length / c.speed);
      x.at = at;
      if (endOf(x) <= a || x.at >= b) continue;
      if (x.at < a) trimHead(p, x, a - x.at);
      if (endOf(x) > b) trimTail(p, x, b - endOf(x));
      list.push(x);
    }
    if (!list.length) continue;
    const same = first && t.kind === host.kind;
    let to = plain(t) ? (same ? host : t.kind === 'sound' ? p.tracks.find((x) => x.kind === 'sound' && !x.locked && plain(x) && free(x, a, b)) : null) : null;
    if (t.kind === host.kind) first = false;
    if (!to) {
      to = t.kind === 'sound' && host.kind === 'picture' ? addTrack(p, 'sound') : trackIn(p, t.kind, ++under);
      Object.assign(to, { gain: t.gain, pan: t.pan, hidden: t.hidden, muted: t.muted, solo: t.solo });
    }
    for (const x of list) { placeClip(p, to, x); out.push(x.id); }
  }
  return out;
}

// ---------- what is inside, as it falls on the timeline outside ----------
// { lanes: [{ track, depth, clips: [{ clip, path, at, length, from, to, k }], view }], marks: [{ at, name }] }.
// k: outside ticks to one inside; a point t inside is at + (t - clip.at) * k.
export function laneList(p, clip, nests) {
  const lanes = [], marks = [];
  const walk = (q, c, k, o, lo, hi, depth, path) => {
    const view = insideOf(q, c), n = k / c.speed, off = o - c.in * n, seen = (v) => v >= lo && v <= hi;
    for (const m of c.comp.markers) { const at = Math.round(off + m.at * n); if (seen(at)) marks.push({ at, name: m.name, key: `${path}/m${m.at}`, depth }); }
    for (const track of c.comp.tracks) {
      if (!track.clips.length) continue;
      const lane = { track, depth, view, clips: [] };
      lanes.push(lane);
      for (const x of track.clips) {
        const at = off + x.at * n, end = off + endOf(x) * n, from = Math.max(lo, at), to = Math.min(hi, end);
        if (to <= from) continue;
        lane.clips.push({ clip: x, path: `${path}/${x.id}`, at: Math.round(at), length: Math.round(end) - Math.round(at), from: Math.round(from), to: Math.round(to), k: n, off });
        if (nests && x.comp) walk(view, x, n, at, from, to, depth + 1, `${path}/${x.id}`);
      }
    }
  };
  walk(p, clip, 1, clip.at, clip.at, endOf(clip), 0, clip.id);
  return { lanes, marks };
}
// How many lanes that is, without working them out.
export const laneCount = (c, nests) => c.comp.tracks.reduce((n, t) => n + (t.clips.length ? 1 : 0) + (nests ? t.clips.reduce((m, x) => m + (x.comp ? laneCount(x, true) : 0), 0) : 0), 0);
export const hasMarks = (c, nests) => c.comp.markers.length > 0 || (nests && c.comp.tracks.some((t) => t.clips.some((x) => x.comp && hasMarks(x, true))));
export const hasNests = (c) => c.comp.tracks.some((t) => t.clips.some((x) => x.comp));
// A free place for a clip inside, on a track of its kind.
export function placeInside(view, c, kind) {
  const t = view.tracks.find((x) => x.kind === kind && !x.locked && free(x, c.at, endOf(c))) || addTrack(view, kind);
  t.clips.push(c); t.clips.sort((x, y) => x.at - y.at);
  return t;
}
