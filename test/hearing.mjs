// What works from the sound (beats, silences, lining up, who speaks), colour tables, the outline that draws itself.
import { start, js, ok, run } from './copy.mjs';

await run(async () => {
  await start();
  const r = await js(`const { beatsIn } = await import('/ext/beat-markers/beats.js'), { quiet } = await import('/ext/cut-silence/index.js'), { offset, speakers } = await import('/ext/line-up/match.js'), H = await import('/ext/sound-shapes/hear.js'), L = await import('/ext/grading/looks.js');
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, n = 16000 * 16, x = new Float32Array(n), beat = 60 / 128;
    for (let i = 0; i < n; i++) { const t = i / 16000, q = (t + 0.2) % beat; x[i] = (q < 0.08 ? Math.sin(q * 400) * 0.8 : 0) + (rnd() - 0.5) * 0.02; }
    const beats = beatsIn(x), off = beats.beats.slice(2, -2).map((t) => { const q = (t + 0.2) % beat; return Math.min(q, beat - q); });
    const talk = new Float32Array(1000).map((_v, i) => (i < 200 || (i > 420 && i < 700) || i > 715 ? 0.1 + rnd() * 0.1 : 0.002)), gaps = quiet(talk);
    const a = new Float32Array(2000).map(() => (rnd() < 0.08 ? 0.5 : 0.02) * rnd()), b = a.slice(337).map((v) => v * 0.3 + rnd() * 0.004), c = new Float32Array(1500).map(() => (rnd() < 0.08 ? 0.5 : 0.02) * rnd()), o = offset(a, b), other = offset(a, c);
    const one = new Float32Array(1200).map((_v, i) => (i < 400 || i > 800 ? 0.3 : 0.02)), two = one.map((v) => (v > 0.1 ? 0.01 : 0.2)), who = speakers([one, two]);
    const tone = Float32Array.from({ length: 16000 }, (_v, i) => Math.sin((i / 16000) * 2 * Math.PI * 1000) * 0.5), g = await H.bands(tone), row = [...g.slice(30 * H.BANDS, 31 * H.BANDS)], top = row.indexOf(Math.max(...row));
    const cube = L.readCube('TITLE "x"\\nLUT_3D_SIZE 2\\n' + [0, 1].flatMap((B) => [0, 1].flatMap((G) => [0, 1].map((R) => [1 - R, G, B].join(' ')))).join('\\n')); let bad = ''; try { L.readCube('hello'); } catch (e) { bad = e.message; }
    // A LUT and a curve on a plain colour, and half an outline.
    const e = await app.load('editor'), A = await app.load('apply'), R = await app.load('render'), m = await app.load('model'); const p = m.newProject(); p.size = [200, 100]; e.openProject(p);
    const b64 = btoa(String.fromCharCode(...cube.values)), c1 = A.addMade('solid', { color: '#ff4000' }, {}); const px = async (x = 100, y = 50) => { const cv = await R.frameCanvas(app.ed.project, 1, null, {}); return [...cv.getContext('2d').getImageData(x, y, 1, 1).data]; };
    c1.effects = [{ id: 'e1', kind: 'lut', on: true, params: { lut: { name: 'x', n: 2, data: b64 }, amount: 100 } }]; const lut = await px(); c1.effects = [{ id: 'e2', kind: 'curves', on: true, params: { all: [[0, 1], [1, 0]], amount: 100 } }]; const curve = await px();
    const q = m.newProject(); q.size = [200, 100]; e.openProject(q); A.addMade('shape', { shape: 'line', w: 160, h: 1, strokeWidth: 10, drawTo: 50 }, {}); const near = await px(60, 50), far = await px(150, 50);
    return { bpm: beats.bpm, off: Math.max(...off), gaps, o, other: other.sure, who, top, bad, lut, curve, near, far };`);
  ok('finds the tempo, and each beat within 25 ms', Math.abs(r.bpm - 128) < 0.6 && r.off < 0.025, [r.bpm, r.off]);
  ok('finds the pause, not a gap between words', r.gaps.length === 1 && Math.abs(r.gaps[0][0] - 2.12) < 0.06 && Math.abs(r.gaps[0][1] - 4.09) < 0.06, r.gaps);
  ok('lines two recordings up, and knows when they have nothing in common', Math.abs(r.o.by - 337) <= 1 && r.o.sure > 0.5 && r.other < 0.2, [r.o, r.other]);
  ok('knows who is speaking', r.who.map((w) => w[1]).join() === '0,1,0' && Math.abs(r.who[1][0] - 400) < 25, r.who);
  ok('hears how high a note is', Math.abs(r.top - 38) <= 1, r.top);
  ok('reads a LUT, refuses what isn\'t one', !!r.bad && Math.abs(r.lut[0]) < 4 && Math.abs(r.lut[1] - 64) < 4, [r.bad, r.lut]);
  ok('a curve turns the colours over', r.curve[0] < 4 && Math.abs(r.curve[1] - 191) < 4 && r.curve[2] > 251, r.curve);
  ok('half an outline is half drawn', r.near[0] > 200 && r.far[0] < 20, [r.near, r.far]);
  const k = await js(`const { follow, fewest, band } = await import('/ext/sound-keys/loud.js'), { drive } = await import('/ext/sound-keys/index.js');
    const l = new Float32Array(400).map((_v, i) => (i >= 100 && i < 200 ? 0.4 : 0.001)), f = follow(l), few = fewest(f), hum = Float32Array.from({ length: 16000 }, (_v, i) => Math.sin((i / 16000) * 2 * Math.PI * 80)), loud = (x) => Math.sqrt(x.slice(4000).reduce((s, v) => s + v * v, 0) / 12000);
    return { before: f[90], in: f[150], after: f[260], few: few.length, bass: loud(band(hum, 16000, 'bass')), treble: loud(band(hum, 16000, 'treble')), nothing: Math.max(...follow(new Float32Array(100))) };`);
  ok('follows how loud it is, in few keyframes', k.before === 0 && k.in > 0.95 && k.after < 0.1 && k.few < 14 && k.nothing === 0, k);
  ok('hears the bass alone', k.bass > 0.4 && k.treble < 0.1, k);
});
