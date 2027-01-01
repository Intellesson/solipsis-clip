// Pictures near the end of a short video, more videos on screen than are kept
// open, and an agent's call that never ends: none may hold up what comes after.
import path from 'node:path';
import { dir, ff, T, start, js, ok, run } from './copy.mjs';
ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=24:d=4', '-c:v', 'libx264', '-bf', '2', '-g', '96', '-pix_fmt', 'yuv420p', 'short.mp4');
run(async () => {
  await start();
  await js(`const [m] = await (await app.load('media')).importFiles(await bridge.media.grant([${JSON.stringify(path.join(dir, 'short.mp4'))}])); (await app.load('apply')).addMedia([m], 0); window.H = await app.load('agent-host'); window.R = await app.load('registry');
    window.go = async (name, input, ms = 20000) => { const a = performance.now(), r = await Promise.race([H.runBehind(name, input), new Promise((r) => setTimeout(() => r({ isError: true, content: 'STUCK' }), ms))]); return { bad: !!r.isError, said: r.isError ? JSON.stringify(r.content) : '', ms: Math.round(performance.now() - a) }; }`);
  for (const times of [['0s', '0.7s', '1.4s', '2.1s', '2.8s', '3.5s'], ['0.2s', '1.6s', '2.4s', '2.8s', '3s', '3.2s', '3.4s', '3.6s', '3.93s'], ['3.9s', '3.8s', '0.1s', '3.95s'], ['3.5s', '3.6s', '3.7s', '3.96s']]) { const r = await js(`return go('look', { times: ${JSON.stringify(times)} })`); ok(`look at ${times.join(' ')}`, !r.bad && r.ms < 8000, r); }
  // Each picture there is, in order and at random, is the right one and comes.
  const s = await js(`const { Pictures } = await app.load('media'), m = app.ed.project.media[0], p = new Pictures(2), out = []; for (let k = 0; k < 96; k++) out.push(k); for (let k = 0; k < 60; k++) out.push((k * 37) % 96); let wrong = 0, base = null; for (const k of out) { const got = await Promise.race([p.get('x', m, (k + 0.5) / 24), new Promise((r) => setTimeout(() => r(null), 9000))]); const at = got && got.image.timestamp; base ??= at; if (!got || (at !== undefined && Math.abs(at - base - (k * 1e6) / 24) > 100)) wrong++; } p.close(); return wrong`); ok('every picture comes, and is the right one', s === 0, s);
  // Seven of them on screen at once.
  await js(`const M = await app.load('model'), p = app.ed.project, one = p.tracks.find((t) => t.kind === 'picture').clips[0]; for (let i = 0; i < 6; i++) { const t = M.newTrack(M.nextId(p, 't'), 'picture', 'More'), c = structuredClone(one); M.freshIds(p, c); c.scaleX = c.scaleY = 30; c.x = i * 150 - 400; t.clips.push(c); p.tracks.unshift(t); } app.changed('doc')`);
  const many = await js(`const { collect, needed } = await app.load('render'), { Pictures } = await app.load('media'), own = new Pictures(4), a = performance.now(); const f = await collect(app.ed.project, ${T}, own), n = needed(app.ed.project, ${T}).length, g = [...f.values()].filter((x) => x.image.codedWidth > 0).length; own.close(); return [n, f.size, g, Math.round(performance.now() - a)]`); ok('seven at once', many[0] === 7 && many[1] === 7 && many[2] === 7 && many[3] < 6000, many);
  // A call that never ends.
  await js("H.setLimits(1500, 500); R.agentTools.add('for_ever', { kind: 'edit', run: () => new Promise(() => {}) })");
  let r = await js("return go('run_script', { code: 'await new Promise(() => {})' })"); ok('a script that never ends is given up', r.bad && /given up/.test(r.said) && r.ms < 5000, r);
  r = await js("const h = await app.load('halt'); setTimeout(() => h.halt(), 300); return go('for_ever', {})"); ok('Stop ends any that hangs', r.bad && /stopped this/.test(r.said) && r.ms < 4000, r);
  r = await js("return go('get_project', {})"); ok('the next one works', !r.bad, r);
  r = await js("const e = await app.load('editor'), c = app.ed.project.tracks[0].clips[0].id, was = app.ed.project.tracks[0].clips[0].x; await go('edit_clips', { actions: [{ do: 'set', id: c, x: 5 }] }); await go('edit_clips', { actions: [{ do: 'set', id: c, x: 9 }] }); e.undo(); const x = app.ed.project.tracks[0].clips[0].x; return [was, x]"); ok('and each is an undo step of its own', r[1] === 5, r);
});
