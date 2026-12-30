// The chapter on the timeline: a clip for the picture, one for each sound.

import { allClips, addTrack, endOf, newClip, nextId, placeClip, ripple, trackOf, valueAt } from '/js/model.js';
import { secs, snapFrame, ticks, TICKS } from '/js/time.js';
import { canvasDims } from './flow/canvassizes.js';
import { KEY, lengthsOf, wholeDesign } from './chapter.js';

// A clip's place in the video, as a value with keys far outside the clip: cutting,
// trimming and changing the speed then carry it along as they do any keys.
const FAR = 1e6 * TICKS;
const clock = () => ({ k: [[-FAR, -FAR, 'linear'], [FAR, FAR, 'linear']] });
export const videoTime = (clip, t) => secs(valueAt(clip.data.clock ?? 0, t));

const asTicks = (p, l) => ({ lead: ticks(l.lead), start: ticks(l.start), length: ticks(l.length), total: Math.max(1, snapFrame(ticks(l.total), p.rate)) });
export const flowClips = (p) => allClips(p).filter((c) => c.kind === KEY);
const measure = (p, pack) => { const f = wholeDesign(pack.design, pack.totalSec), d = canvasDims(f); return { f, size: [d.w, d.h], fps: f.fps || 30, l: lengthsOf(f) }; };

function soundClip(p, s, at, l, track) {
  const m = p.media.find((x) => x.id === s.media);
  if (!m || m.length <= l.start) return;
  placeClip(p, track, newClip({ id: nextId(p, 'c'), kind: 'audio', name: s.name, media: m.id, at: at + l.lead, in: l.start, length: Math.min(l.length, m.length - l.start) }));
}
const trackNamed = (p, name, muted) => { const t = addTrack(p, 'sound'); t.name = name; t.muted = muted; return t; };

// Lays a chapter out in an empty project.
export function layOut(p, pack) {
  const { f, size, fps, l: sec } = measure(p, pack);
  p.size = size; p.rate = [fps, 1];
  const l = asTicks(p, sec), pictures = p.tracks.find((t) => t.kind === 'picture') || addTrack(p, 'picture');
  placeClip(p, pictures, newClip({ id: nextId(p, 'c'), kind: KEY, name: pack.title || 'NarrativeFlow', at: 0, length: l.total, data: { clock: clock() } }));
  let voice = p.tracks.find((t) => t.kind === 'sound');
  for (const s of pack.sounds) {
    if (s.voice && voice) { voice.name = s.name; soundClip(p, s, 0, l, voice); voice = null; } else soundClip(p, s, 0, l, trackNamed(p, s.name, !f.includeMedia));
  }
}

// After a change of the design or the chapter: what still lies as it was laid
// follows it. What the user has cut, trimmed or moved is left alone.
export function follow(p, before, pack) {
  const was = measure(p, before), now = measure(p, pack), a = asTicks(p, was.l);
  if (p.size.join() === was.size.join()) p.size = now.size;
  if (p.rate[1] === 1 && p.rate[0] === was.fps) p.rate = [now.fps, 1];
  const b = asTicks(p, now.l), pictures = flowClips(p), main = pictures.length === 1 ? pictures[0] : null;
  const whole = main && Math.abs(main.length - a.total) < TICKS / 20 && main.speed === 1 && Math.abs(videoTime(main, 0)) < 1e-3;
  const at = main ? main.at : 0;
  if (whole && main.length !== b.total) {
    const end = endOf(main), track = trackOf(p, main);
    ripple(track, end, b.total - main.length);
    main.length = b.total;
  }
  for (const s of pack.sounds) {
    const clips = allClips(p).filter((c) => c.media === s.media), m = p.media.find((x) => x.id === s.media);
    if (!clips.length) {
      if (whole && !before.sounds.some((x) => x.id === s.id)) soundClip(p, s, at, b, trackNamed(p, s.name, !now.f.includeMedia));
      continue;
    }
    if (!s.voice && was.f.includeMedia !== now.f.includeMedia) for (const c of clips) trackOf(p, c).muted = !now.f.includeMedia;
    const [c] = clips;
    if (!whole || clips.length > 1 || !m || c.speed !== 1 || Math.abs(c.at - at - a.lead) > 2 || Math.abs(c.in - a.start) > 2 || m.length <= b.start) continue;
    const old = before.sounds.find((x) => x.id === s.id);
    if (Math.abs(c.length - Math.min(a.length, (old?.length ?? m.length) - a.start)) > 2) continue;
    Object.assign(c, { at: at + b.lead, in: b.start, length: Math.min(b.length, m.length - b.start) });
  }
}
