// Media dropped on a track of its own, Move to Start, and a track's name typed over where it is.
import path from 'node:path';
import { dir, ff, T, start, js, ok, wait, run } from './copy.mjs';
ff('-f', 'lavfi', '-i', 'color=red:s=320x180:r=30:d=2', '-pix_fmt', 'yuv420p', 'red.mp4'); ff('-f', 'lavfi', '-i', 'sine=300:d=2', 'hum.wav');
run(async () => {
  await start();
  // A field only hears that it has lost the focus in a window that has it.
  const page = (await (await fetch(`http://127.0.0.1:${Number(process.env.PORT_FOR_TEST) || 9779}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); ws.send(JSON.stringify({ id: 1, method: 'Emulation.setFocusEmulationEnabled', params: { enabled: true } })); await wait(100);
  await js(`const [a, b] = await (await app.load('media')).importFiles(await bridge.media.grant([${JSON.stringify(path.join(dir, 'red.mp4'))}, ${JSON.stringify(path.join(dir, 'hum.wav'))}])); window.V = a.id; window.S = b.id;
    window.X = await import('/ext/timeline/index.js'); window.tr = () => app.ed.project.tracks.map((t) => [t.kind, t.clips.map((c) => c.at / ${T})]);
    // y: a place down the timeline; ids are dragged from Assets.
    window.drag = async (ids, y, x = 2, sound = false, drop = true) => { const r = X.hold().getBoundingClientRect(), d = new DataTransfer(); d.setData('application/x-media', JSON.stringify(ids)); if (sound) d.setData('application/x-media-sound', '1'); const o = { bubbles: true, cancelable: true, dataTransfer: d, clientX: r.left + X.xOf(x * ${T}), clientY: r.top + y }; X.hold().dispatchEvent(new DragEvent('dragover', o)); await new Promise((q) => setTimeout(q, 80)); if (drop) { X.hold().dispatchEvent(new DragEvent('drop', o)); await new Promise((q) => setTimeout(q, 250)); } }`);
  const tr = () => js('return tr()'), row = (i) => js(`const r = X.rows()[${i}]; return [r.y, r.h]`), foot = () => js('return X.hold().clientHeight - 8'); let s;
  await js(`await drag([V], ${await foot()}, 0)`); s = await tr(); ok('the first thing in an empty project makes no second track', s.length === 2 && s[0][1].length === 1, s);
  await js(`await drag([V], ${await foot()}, 1)`); s = await tr(); ok('the strip at the foot: a new track in front, nothing cut', s.length === 3 && s[0][0] === 'picture' && s[0][1].length === 1 && s[1][1].length === 1, s);
  await js("await app.run('edit.undo')"); s = await tr(); ok('one undo', s.length === 2, s); await js("await app.run('edit.redo')");
  let r = await row(1); await js(`await drag([V], ${r[0] + 2}, 4)`); s = await tr(); ok('between two tracks', s.length === 4 && s[1][1].length === 1 && s[1][1][0] > 3 && s[0][1][0] < 2, s);
  await js(`await drag([S], ${await foot()}, 1, true)`); s = await tr(); ok('sound goes under the pictures', s.length === 5 && s[4][0] === 'sound' && s[4][1].length === 1, s);
  await js(`await drag([S], 36, 1, true)`); s = await tr(); ok('dropped at the top, sound still does', s.length === 6 && s.map((t) => t[0]).join() === 'picture,picture,picture,sound,sound,sound', s);
  await js(`await drag([V, S], ${await foot()}, 6)`); s = await tr(); ok('both kinds: a track each', s.length === 8 && s[0][1].length === 1 && s[7][1].length === 1, s);
  r = await row(1); await js(`await drag([V], ${r[0] + r[1] / 2}, 9)`); s = await tr(); ok('on a track it goes on that track', s.length === 8 && s[1][1].length === 2, s);
  if (process.env.SHOTS) { await js(`await drag([V], ${await foot()}, 3, false, false)`); const fs = await import('node:fs'); fs.writeFileSync(`${process.env.SHOTS}/newtrack.png`, Buffer.from(await js("return X.hold().toDataURL('image/png').split(',')[1]"), 'base64')); await js("X.hold().dispatchEvent(new DragEvent('dragleave'))"); }

  // ---------- Move to Start ----------
  await js(`const M = await app.load('model'), p = M.newProject(), c = (id, at, len) => M.newClip({ id, kind: 'solid', name: id, at: at * ${T}, length: len * ${T} }); p.tracks[0].clips.push(c('a', 1, 2), c('b', 5, 3), c('d', 9, 1)); p.next = 50; const e = await app.load('editor'); e.openProject(p); e.select(['a'])`);
  const at = () => js(`return app.ed.project.tracks.flatMap((t, i) => t.clips.map((c) => [c.id, i, c.at / ${T}, c.length / ${T}])).sort((a, b) => (a[0] < b[0] ? -1 : 1)).join(' ')`);
  await js("await app.run('clip.move-start')"); s = await at(); ok('to the start on its own track', s === 'a,0,0,2 b,0,5,3 d,0,9,1', s);
  await js("(await app.load('editor')).select(['b', 'd']); await app.run('clip.move-start')"); s = await at(); ok('what is there isn’t cut: it goes over it, spaced as it was', /a,\d,0,2/.test(s) && /b,0,0,3/.test(s) && /d,\d,4,1/.test(s), s);
  await js("await app.run('edit.undo')"); s = await at(); ok('one undo', s === 'a,0,0,2 b,0,5,3 d,0,9,1', s);
  await js("(await app.load('editor')).select(['b']); const E = await import('/ext/timeline/edit.js'); E.clipMenu(200, 200, app.ed.project.tracks[0].clips[1])"); await wait(150); ok('it is in the right-click menu', await js("return [...document.querySelectorAll('body *')].some((x) => !x.children.length && x.textContent === 'Move to Start')")); await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");

  // ---------- a track's name ----------
  const open = () => js("document.querySelector('.tl-track span.tl-name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); const f = document.activeElement; return [f.className, f.value, !!document.querySelector('dialog[open]')]"), key = (k, v) => js(`const f = document.querySelector('input.tl-name'); f.value = ${JSON.stringify(v)}; f.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 120)); return [document.querySelector('.tl-track .tl-name').textContent, !!document.querySelector('input.tl-name')]`);
  s = await open(); ok('a double-click turns the name into a field, no dialog', s[0] === 'tl-name' && s[1].length > 0 && !s[2], s);
  s = await key('Escape', 'Nope'); ok('Esc leaves it', s[0] !== 'Nope' && !s[1], s); await open(); s = await key('Enter', 'Intro'); ok('Enter keeps it', s[0] === 'Intro' && !s[1], s);
  await open(); await js("document.querySelector('input.tl-name').value = 'Outro'; document.activeElement.blur(); await new Promise((r) => setTimeout(r, 120))"); ok('so does a press elsewhere', (await js('return app.ed.project.tracks[0].name')) === 'Outro');
  await js("X.trackMenu(200, 200, app.ed.project.tracks[0])"); await wait(120); await js("[...document.querySelectorAll('body *')].find((x) => !x.children.length && x.textContent === 'Rename Track').closest('button, [role=menuitem], li, div').click()"); await wait(200); s = await js("return document.activeElement.className"); ok('from the menu too', s === 'tl-name', s);
});
