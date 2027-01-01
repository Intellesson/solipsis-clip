// What undo keeps comes back whole, and a clip left alone is kept once.
import assert from 'node:assert';
import fs from 'node:fs';
import { newProject, newClip, addTrack } from '../app/js/model.js';
import { packer, open, steps } from '../app/js/undo-store.js';
const check = (name, fn) => { fn(); console.log('ok ', name); }, plain = (v) => JSON.parse(JSON.stringify(v));
const p = newProject(); p.tracks = []; for (let i = 0; i < 40; i++) addTrack(p, 'picture').clips.push(newClip({ id: `c${i}`, kind: 'text', name: `n${i}`, at: i, length: 1000, data: { text: 'é "quoted" \u2028 😀', x: { k: Array.from({ length: 2000 }, (_, k) => [k, k / 3, 'ease']) } } }));
const pack = packer(), a = pack(p), was = plain(p);
check('it comes back whole, in its own order', () => assert.deepStrictEqual(open(a), was));
p.tracks.find((t) => t.clips.length).clips[0].name = 'changed'; const b = pack(p);
check('a change is in the next, not in the last', () => { assert.deepStrictEqual(open(b), plain(p)); assert.deepStrictEqual(open(a), was); });
check('opening gives copies', () => { const x = open(a); x.tracks.at(-1).clips[0].name = 'mine'; assert.deepStrictEqual(open(a), was); });
check('a clip gone and a track moved', () => { p.tracks[5].clips.length = 0; p.tracks.unshift(p.tracks.pop()); assert.deepStrictEqual(open(pack(p)), plain(p)); });
check('the number of steps is kept within reason', () => assert.deepStrictEqual([steps(250), steps(1), steps(1e9), steps('x'), steps(null)], [250, 10, 5000, 100, 100]));
if (global.gc) check('a thousand steps of small changes stay small', () => {
  const big = packer(), kept = [], heap = () => { global.gc(); return process.memoryUsage().heapUsed / 1e6; }, before = heap(), one = JSON.stringify(p).length / 1e6;
  for (let i = 0; i < 1000; i++) { p.tracks[i % 30].clips[0] && (p.tracks[i % 30].clips[0].name = `s${i}`); kept.push(big(p)); }
  const used = heap() - before; console.log(`     project ${one.toFixed(1)} MB as text, 1,000 steps ${used.toFixed(0)} MB`); assert(kept.length === 1000 && used < one * 60);
});
for (const f of process.argv.slice(2)) check('a real project comes back whole', () => { const q = JSON.parse(fs.readFileSync(f, 'utf8')); assert.deepStrictEqual(open(packer()(q)), q); });
console.log('all passed');
