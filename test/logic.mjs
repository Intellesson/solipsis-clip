// The rules of time and of the timeline, without the app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 've-logic-'));
// The page's modules, with the one thing they need from the page said here.
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
fs.writeFileSync(path.join(dir, 'brand.js'), "export const ID = 'videoeditor'; export const IDS = ['videoeditor'];");
for (const f of ['time.js', 'model.js', 'track-names.js', 'registry.js']) fs.copyFileSync(path.join(root, 'app/js', f), path.join(dir, f));
const T = await import(pathToFileURL(path.join(dir, 'time.js'))), M = await import(pathToFileURL(path.join(dir, 'model.js')));
let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok   ${name}`); };
const S = T.TICKS, project = () => { const p = M.newProject(); p.media.push({ id: 'm9', kind: 'video', path: 'x', name: 'x', length: 10 * S }); return p; };
const clip = (p, at, len, from = 0) => { const c = M.newClip({ id: M.nextId(p, 'c'), kind: 'video', media: 'm9', at: at * S, length: len * S, in: from * S }); M.placeClip(p, p.tracks[0], c); return c; };

test('an hour of 29.97 does not drift', () => { const r = [30000, 1001]; for (const f of [1, 107892, 1078920]) assert.equal(T.frameOf(T.atFrame(f, r), r), f); });
test('timecode reads back', () => { for (const r of [[24, 1], [25, 1], [30000, 1001], [60, 1]]) for (const f of [0, 1, 59, 12345]) assert.equal(T.readTime(T.timecode(T.atFrame(f, r), r), r), T.atFrame(f, r)); });
test('making room trims, splits and removes', () => { const p = project(); clip(p, 0, 4); clip(p, 4, 1); clip(p, 5, 4); M.clearRange(p, p.tracks[0], 3 * S, 6 * S); assert.deepEqual(p.tracks[0].clips.map((c) => [c.at / S, c.length / S, c.in / S]), [[0, 3, 0], [6, 3, 1]]); });
test('a clip put where another is leaves it whole, and goes on the nearest track with room', () => {
  const p = project(), a = clip(p, 0, 9), track = p.tracks[0], n = p.tracks.length, b = clip(p, 3, 2), on = p.tracks.find((t) => t.clips.includes(b));
  assert.deepEqual([a.at / S, a.length / S, a.in / S], [0, 9, 0]); assert.notEqual(on, track); assert.equal(on.kind, track.kind); assert.equal(p.tracks.length, n + 1);
  const c = clip(p, 6, 2); assert.equal(p.tracks.length, n + 1); assert.ok(p.tracks.some((t) => t !== track && t.clips.includes(c))); assert.equal(track.clips.length, 1);
});
test('a trim never goes past the media', () => { const p = project(), c = clip(p, 2, 3, 1); M.trimHead(p, c, -5 * S); assert.equal(c.in, 0); assert.equal(c.at, S); M.trimTail(p, c, 100 * S); assert.equal(c.length, 10 * S); });
test('a split keeps keyframes where they were', () => { const p = project(), c = clip(p, 1, 6); c.x = { k: [[0, 0, 'linear'], [6 * S, 60, 'linear']] }; const r = M.splitClip(p, p.tracks[0], c, 3 * S); assert.equal(M.valueAt(r.x, 0), 20); assert.equal(M.valueAt(c.x, 2 * S), 20); });
test('a damaged project is refused, an odd one is mended', () => { assert.throws(() => M.readProject('{')); assert.throws(() => M.readProject('{"format":"else","tracks":[]}')); const p = M.readProject(JSON.stringify({ format: 'videoeditor', version: 1, size: ['a', -5], rate: [0, 0], tracks: [{ clips: [{ at: -5, length: 'x' }, null] }] })); assert.equal(p.size[0], 1920); assert.equal(p.tracks[0].clips.length, 2); });
test('what is not known is kept', () => { const p = project(), c = clip(p, 0, 1); c.ext.other = { a: 1 }; c.effects.push({ id: 'e1', kind: 'not-here', on: true, params: { z: 3 } }); const q = M.readProject(M.writeProject(p)); assert.deepEqual(q.tracks[0].clips[0].ext.other, { a: 1 }); assert.equal(q.tracks[0].clips[0].effects[0].params.z, 3); });
const nested = () => { const p = project(), a = clip(p, 0, 4, 2), b = M.newClip({ id: M.nextId(p, 'c'), kind: 'precomp', at: 4 * S, length: 4 * S }); b.comp = { size: [640, 360], markers: [{ at: S, name: '' }], tracks: [{ ...M.newTrack(M.nextId(p, 't'), 'picture', 'V1'), clips: [M.newClip({ id: M.nextId(p, 'c'), kind: 'video', media: 'm9', at: S, length: 2 * S })] }] }; M.placeClip(p, p.tracks[0], b); return { p, a, b }; };
const N = await import(pathToFileURL(path.join(dir, 'track-names.js')));
test('a track is called by what is on it until it is named', () => { const p = M.newProject(), on = (kind) => { const t = M.addTrack(p, 'picture'); t.clips.push(M.newClip({ id: M.nextId(p, 'c'), kind })); return t; }, one = on('image'), two = on('image'); M.addTrack(p, 'sound'); assert.deepEqual(p.tracks.map((t) => N.trackName(p, t)), ['Image Track 2', 'Image Track 1', 'Video Track 1', 'Audio Track 1', 'Audio Track 2']); one.name = 'Mine'; assert.deepEqual([one, two].map((t) => N.trackName(p, t)), ['Mine', 'Image Track 1']); });
test('a pre-comp split plays on where it was cut, with ids of its own', () => { const { p, b } = nested(), r = M.splitClip(p, p.tracks[0], b, 6 * S); assert.equal(r.in, 2 * S); const ids = M.everyClip(p).map((c) => c.id); assert.equal(new Set(ids).size, ids.length); });
test('a pre-comp stretched keeps what is in it in proportion', () => { const { p, b } = nested(); M.stretchClip(p, b, 8 * S); assert.equal(b.speed, 0.5); const [x] = M.laidOut(p).filter((q) => b.comp.tracks[0].clips.includes(q.clip)); assert.deepEqual([x.at / S, x.length / S], [6, 4]); });
test('a pre-comp opened is a project sharing the rest', () => { const { p, b } = nested(), v = M.insideOf(p, b); assert.equal(v.media, p.media); assert.deepEqual(v.size, [640, 360]); const n = p.next; M.nextId(v, 'c'); assert.equal(p.next, n + 1); });
test('past its ends a pre-comp holds its first and last moment', () => { const c = { at: 100, in: 0, length: 50, speed: 1, comp: { tracks: [{ clips: [{ at: 0, length: 60, speed: 1 }] }] } }; assert.equal(M.compTime(c, 120), 20); assert.equal(M.compTime(c, 155), 55); assert.equal(M.compTime(c, 190), 59); assert.equal(M.compTime(c, 90), 0); assert.equal(M.compTime({ ...c, in: 20 }, 90), 10); });
test('what is in a pre-comp is cleaned on opening too', () => { const { p, b } = nested(); b.comp.tracks[0].clips.push({ id: b.id, at: -9, length: 'x' }, null); b.comp.size = ['a']; const q = M.readProject(M.writeProject(p)), c = q.tracks[0].clips.find((x) => x.comp), ids = M.everyClip(q).map((x) => x.id); assert.equal(new Set(ids).size, ids.length); assert.ok(c.comp.tracks[0].clips.every((x) => x.at >= 0 && x.length > 0)); assert.deepEqual(c.comp.size, q.size); });
const { createRequire } = await import('node:module'), C = createRequire(import.meta.url)('../electron/credits.js');
test('credits: a cap warns at 80% and stops past it, a blank one never does', () => { const caps = C.cleanCaps({ request: 100, day: 1000 }), so = { day: 700, month: 9e6 }, at = (c) => { const j = C.judge(caps, so, c); return [j.over.length, j.near.length]; }; assert.equal(caps.month, null); assert.deepEqual(at(50), [0, 0]); assert.deepEqual(at(80), [0, 1]); assert.deepEqual(at(100), [0, 2]); assert.deepEqual(at(101), [1, 1]); assert.deepEqual(at(301), [2, 0]); assert.equal(C.judge(C.cleanCaps({ day: 0 }), { day: 0, month: 0 }, 1).over.length, 1); });
test('credits: today and this month', () => { const now = new Date(2026, 5, 10, 12).getTime(), at = (d, h) => new Date(2026, 5, d, h).getTime(); assert.deepEqual(C.totals([{ at: at(10, 1), credits: 5 }, { at: at(9, 23), credits: 7 }, { at: new Date(2026, 4, 31, 23).getTime(), credits: 9 }], now), { day: 5, month: 12 }); });
fs.copyFileSync(path.join(root, 'app/extensions/timeline/marks.js'), path.join(dir, 'marks.js'));
const { marksFor, shortTime } = await import(pathToFileURL(path.join(dir, 'marks.js')));
test('the ruler: marks fall on frames, half seconds too, with room for their words, finer the closer it is', () => {
  for (const fps of [24, 25, 30, 30000 / 1001, 50, 60]) { let was = 1e9; for (let s = 1; s <= fps * 120; s *= 1.2) {
    const m = marksFor(s, fps), px = s / fps, n = Math.round(fps), least = m.sub || m.major;
    assert.ok(m.major * px >= 86 && m.major % n === 0 && (!m.sub || (m.sub * px >= 26 && m.major % m.sub === 0)) && (!m.tick || m.tick * px >= 5), `${fps} ${s}`);
    assert.ok(least <= was, `${fps} ${s}: ${least} after ${was}`); was = least;
    if (s >= 90 && n % 2 === 0) assert.ok(m.sub && (n / 2) % m.sub === 0, `${fps} ${s}: the half second is written`);
  } assert.equal(was, 1); }
  assert.equal(shortTime(45, marksFor(200, 30)), '15f'); assert.equal(shortTime(75, marksFor(80, 30)), '2.5s'); assert.equal(shortTime(5400, marksFor(1, 30)), '3m');
});
fs.rmSync(dir, { recursive: true });
console.log(`${n} passed`);
