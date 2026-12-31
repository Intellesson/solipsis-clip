// Going round without a gap, and what Loop Test says of a join.
import path from 'node:path';
import { apart, pictureJoin, soundJoin } from '../app/extensions/loop-test/join.js';
import { dir, ff, T, start, js, ok, wait, until, run } from './copy.mjs';
ok('an ordinary step is smooth', pictureJoin(2, 2, 2.1) === 'Smooth' && pictureJoin(0, 0, 0) === 'Smooth'); ok('more than that isn’t', pictureJoin(7, 2, 2) === 'Small Jump' && pictureJoin(40, 2, 2) === 'Jump'); ok('the first frame twice', pictureJoin(0, 2, 2) === 'Repeated Frame');
ok('how different', apart([0, 0, 0, 255], [30, 0, 0, 255]) === 10);
const sine = (from, n = 2000) => { const x = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((from + i) * 0.05)); return [x, x]; }, all = Math.round((2 * Math.PI * 100) / 0.05);
ok('sound that carries on', soundJoin(sine(all - 2000), sine(0)) === 'Smooth'); ok('sound that doesn’t', soundJoin(sine(all - 2000), sine(31)) === 'Click', soundJoin(sine(all - 2000), sine(31))); ok('no sound', soundJoin([new Float32Array(9), new Float32Array(9)], [new Float32Array(9), new Float32Array(9)]) === 'None');
// A picture that goes round once in 2 s, and the same one cut short.
ff('-f', 'lavfi', '-i', "nullsrc=s=320x180:r=30:d=4,geq=lum='128+100*sin(2*PI*(X/320+T/2))':cb=128:cr=128", '-f', 'lavfi', '-i', 'sine=frequency=300:d=4', '-pix_fmt', 'yuv420p', '-g', '120', '-shortest', 'round.mp4');
run(async () => {
  await start('--autoplay-policy=no-user-gesture-required');
  await js(`const [m] = await (await app.load('media')).importFiles(await bridge.media.grant([${JSON.stringify(path.join(dir, 'round.mp4'))}])); (await app.load('apply')).addMedia([m], 0); window.P = await app.load('player'); window.E = await app.load('editor'); window.L = await import('/ext/loop-test/index.js'); window.E.select([]); app.ed.range = [0, 2 * ${T}]; app.changed('time')`);
  let s = await js('const r = await L.look(L.stretch()); return [L.stretch().name, r.picture, r.sound]'); ok('a clean loop', s.join() === 'Work Area,Smooth,Smooth', s);
  s = await js(`app.ed.range = [0, 1.3 * ${T}]; const r = await L.look(L.stretch()); return r.picture`); ok('one cut short jumps', s === 'Jump', s);
  s = await js(`app.ed.range = [0, 2 * ${T} + Math.round(${T} / 30)]; const r = await L.look(L.stretch()); return r.picture`); ok('one frame too many', s === 'Repeated Frame', s);
  // Times and pictures while it plays: read off the canvas itself, every frame drawn.
  const watch = (what, ms) => js(`const c = document.getElementById('picture'), g = c.getContext('2d'), out = []; ${what}; const till = performance.now() + ${ms}; await new Promise((done) => { const f = () => { out.push([performance.now(), app.ed.t / ${T}, P.round(), g.getImageData(0, c.height / 2, 1, 1).data[0]]); if (performance.now() < till) requestAnimationFrame(f); else done(); }; f(); }); return out`);
  await js(`app.ed.range = [0, 2 * ${T}]; app.changed('time')`);
  const seen = await watch('await L.playLoop()', 8500), went = seen.at(-1)[2], jumps = seen.flatMap((x, i) => (i && x[1] < seen[i - 1][1] ? [x] : []));
  ok('it goes round again and again', went >= 4 && jumps.length === went, [went, jumps.length]);
  // Counted from the second time round: the sound device settles during the first.
  const between = jumps.slice(2).map((x, i) => x[0] - jumps[i + 1][0]); ok('each time round takes exactly its length: no gap', between.length && between.every((x) => Math.abs(x - 2000) < 60), between);
  // The longest the picture stands still around each join, the middle one of them: the computer may be busy once.
  const stills = jumps.map((j) => { const near = seen.filter((x) => Math.abs(x[0] - j[0]) < 400); let most = 0, [from, , , was] = near[0]; for (const x of near) if (x[3] !== was) { most = Math.max(most, x[0] - from); from = x[0]; was = x[3]; } return Math.round(most); }).sort((x, y) => x - y), moved = seen.filter((x, i) => i && x[3] !== seen[i - 1][3]).length;
  ok('the picture doesn’t stop at the join either', stills[stills.length >> 1] < 110 && moved > 120, [stills, moved]); console.log('longest still at each join, ms:', stills.join(' '));
  ok('space stops it', await js("await app.run('play.toggle'); return !app.ed.playing && !P.testing()"));
  const join = await watch('await L.playLoop(true)', 3600); ok('only the join', join.filter((x) => x[2] > 0).every((x) => x[1] >= 0 && x[1] <= 2) && join.at(-1)[2] >= 3, join.at(-1));
  await js("P.pause(); app.ed.range = null; const D = await app.load('dock'); await app.run('window.loop-test')"); await until("return /Picture\\s*[A-Z]/.test(document.querySelector('.loop-test').innerText)", 80); s = await js("return document.querySelector('.loop-test').innerText"); ok('the panel says so', /Whole Video, 4 s/.test(s) && /Picture\s*Smooth/.test(s), s);
  if (process.env.SHOTS) { const fs = await import('node:fs'), page = (await (await fetch(`http://127.0.0.1:${process.env.PORT_FOR_TEST}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); const got = new Promise((r) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result?.data); }; }); ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } })); const d = await Promise.race([got, wait(5000)]); if (d) fs.writeFileSync(`${process.env.SHOTS}/loop.png`, Buffer.from(d, 'base64')); else console.log('no picture'); }
  ok('Loop off, it stops at the end', await js(`app.ed.loop = false; await P.seek(3.7 * ${T}); await P.play(); await new Promise((r) => setTimeout(r, 900)); return !app.ed.playing`));
  ok('an agent is told', /Picture: Smooth\. Sound: Smooth/.test(await js("return (await app.load('registry')).agentTools.get('test_loop').run({ start: 0, end: 2 })")));
});
