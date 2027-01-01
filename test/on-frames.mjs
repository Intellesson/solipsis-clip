// Keyframes on whole frames, at every rate. No window.
import { newProject, newClip, addTrack, everyClip } from '../app/js/model.js';
import { strays, putOnFrames } from '../app/js/on-frames.js';
import { atFrame, frameTicks } from '../app/js/time.js';

let bad = 0; const ok = (name, is, got) => { console.log(`${is ? 'ok' : 'FAIL'}  ${name}${is ? '' : ` ${JSON.stringify(got)}`}`); if (!is) bad++; };
const make = (rate, at, times) => { const p = newProject(); p.rate = rate; addTrack(p, 'picture').clips.push(newClip({ id: 'a', kind: 'solid', name: 'a', at, length: atFrame(300, rate), data: {}, opacity: { k: times.map((t, i) => [t, i, 'ease']) } })); return p; };
const keys = (p) => everyClip(p)[0].opacity.k;
for (const rate of [[24, 1], [24000, 1001], [25, 1], [30000, 1001], [30, 1], [50, 1], [60000, 1001], [60, 1]]) {
  const f = frameTicks(rate), at = atFrame(37, rate), good = Array.from({ length: 200 }, (_, n) => atFrame(37 + n, rate) - at);
  const p = make(rate, at, good); ok(`${rate.join('/')}: keyframes on frames are left alone`, !strays(p).size && !putOnFrames(p) && keys(p).every((k, i) => k[0] === good[i]), strays(p).size);
  const q = make(rate, at, Array.from({ length: 60 }, (_, i) => Math.round(i * 0.9 * f))); putOnFrames(q); const t = keys(q).map((k) => k[0]); ok('  those between go to the nearest, one to a frame', !strays(q).size && t.length === new Set(t).size && t.every((x) => good.includes(x)), t.length);
}
const p = make([30, 1], 0, [0, Math.round(0.4 * frameTicks([30, 1]))]); putOnFrames(p); ok('a keyframe already on the frame stays, not one moved onto it', keys(p).length === 1 && keys(p)[0][1] === 0, keys(p));
const q = make([30, 1], 0, [0, 100]); ok('those told to be left are', !putOnFrames(q, strays(q)) && keys(q)[1][0] === 100, keys(q));
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
