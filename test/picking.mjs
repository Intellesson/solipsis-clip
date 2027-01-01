// The comp, by real mouse and keys: what a press picks, what moves, Shift, a box, Ctrl+A;
// and that no clip dropped or moved on the timeline takes away one that was there.
import { T, start, js, ok, wait, run } from './copy.mjs';
const PORT = Number(process.env.PORT_FOR_TEST) || 9877;
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const send = (method, params) => ws.send(JSON.stringify({ id: ++n, method, params }));
  const mouse = (type, [x, y], modifiers = 0) => send('Input.dispatchMouseEvent', { type, x, y, modifiers, button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: 1 }); let down = false;
  const pull = async (a, b, mod = 0) => { mouse('mouseMoved', a, mod); down = true; mouse('mousePressed', a, mod); await wait(40); if (b) for (let i = 1; i <= 5; i++) { mouse('mouseMoved', [a[0] + ((b[0] - a[0]) * i) / 5, a[1] + ((b[1] - a[1]) * i) / 5], mod); await wait(16); } down = false; mouse('mouseReleased', b || a, mod); await wait(120); };
  const at = (x, y) => js(`const s = await app.load('stage'), r = document.getElementById('stage').getBoundingClientRect(), p = s.toScreen(${x}, ${y}); return [r.left + p[0], r.top + p[1]]`);
  const press = async (x, y, mod) => pull(await at(x, y), null, mod), drag = async (x, y, X, Y, mod) => pull(await at(x, y), await at(X, Y), mod);
  const sel = () => js("return [...app.ed.sel].sort().join()"), pos = (id) => js(`const c = (await app.load('model')).findClip(app.ed.project, '${id}').clip; return [c.x, c.y]`), pick = (...ids) => js(`(await app.load('editor')).select(${JSON.stringify(ids)}); await new Promise((r) => setTimeout(r, 60))`);
  // From the front: an adjustment layer; a drawing with nothing in most of it; type; a small box; a hidden-behind box; the background.
  const make = () => js(`const M = await app.load('model'), e = await app.load('editor'), p = M.newProject(); p.size = [1920, 1080]; p.tracks = p.tracks.filter((t) => t.kind === 'sound');
    const add = (id, kind, data = {}, more = {}) => { const t = M.addTrack(p, 'picture'), d = app.registry?.clipKinds?.get(kind); t.clips.push(M.newClip({ id, kind, name: id, at: 0, length: 5 * ${T}, data, ...more })); };
    const K = (await app.load('registry')).clipKinds, def = (k, o) => ({ ...structuredClone(K.get(k).defaults), ...o });
    add('back', 'solid', { color: '#224466' }); add('behind', 'solid', { color: '#aa0000' }, { scaleX: 20, scaleY: 20, x: 500 }); add('front', 'solid', { color: '#00aa00' }, { scaleX: 30, scaleY: 30, x: 500 }); add('small', 'solid', { color: '#ffffff' }, { scaleX: 10, scaleY: 10, x: -600, y: -300 });
    add('type', 'text', def('text', { text: 'O O O' }), { x: -400, y: 300 }); add('light', 'solid', { color: '#000000' }, { blend: 'screen' }); add('adj', 'adjustment');
    e.openProject(p); await new Promise((r) => setTimeout(r, 500))`);
  await make();
  await press(360, 240); ok('a small thing is picked through an adjustment layer and screened black', (await sel()) === 'small', await sel());
  await press(1460, 540); ok('of two, the one in front', (await sel()) === 'front', await sel());
  await press(960, 900); ok('and the background where nothing else is', (await sel()) === 'back', await sel());
  const tm = await js("const s = await app.load('stage'), c = (await app.load('model')).findClip(app.ed.project, 'type').clip, p = s.outOf(c, 4, 4); return [p.x, p.y]"); await press(tm[0], tm[1]); ok('type by anywhere in its box', (await sel()) === 'type', await sel());
  // Selected on the timeline, it is what moves, though it is behind.
  await pick('behind'); await drag(1460, 540, 1360, 640); ok('one selected on the timeline moves from behind another', (await sel()) === 'behind' && (await pos('behind'))[0] < 420 && (await pos('front'))[0] === 500, [await sel(), await pos('behind'), await pos('front')]);
  await js("await app.run('edit.undo')"); await pick('behind'); await press(1460, 540); ok('a press that doesn’t move picks what is seen', (await sel()) === 'front', await sel());
  await pick('back'); await drag(360, 240, 460, 240); ok('with the background selected, what lies on it still moves', (await sel()) === 'small' && (await pos('back'))[0] === 0 && (await pos('small'))[0] > -520, [await sel(), await pos('back'), await pos('small')]); await js("await app.run('edit.undo')");
  await pick('adj'); await drag(960, 900, 1000, 900); ok('an adjustment layer selected on the timeline can be moved', (await sel()) === 'adj' && (await pos('adj'))[0] > 20, [await sel(), await pos('adj')]); await js("await app.run('edit.undo')");
  // Several.
  await press(360, 240); await press(1460, 540, 8); ok('Shift adds', (await sel()) === 'front,small', await sel());
  await drag(360, 240, 460, 300); let a = await pos('small'), b = await pos('front'); ok('both move together', a[0] + 600 > 60 && Math.abs(a[0] + 600 - (b[0] - 500)) < 0.2 && Math.abs(a[1] + 300 - b[1]) < 0.2, [a, b]); await js("await app.run('edit.undo')");
  await press(360, 240, 8); ok('Shift again takes it out', (await sel()) === 'front', await sel()); await press(360, 240, 2); ok('Ctrl adds too', (await sel()) === 'front,small', await sel()); await press(360, 240); ok('a plain press on one leaves only it', (await sel()) === 'small', await sel());
  // A box from beside the picture.
  await drag(-30, 100, 700, 500); ok('a box picks what it touches, not the background', (await sel()) === 'small', await sel()); await drag(-30, 100, 1800, 1070); ok('all it goes over', (await sel()) === 'behind,front,small,type', await sel()); await press(-30, 100); ok('a press beside it lets go', (await sel()) === '', await sel());
  // Small on the screen: it moves by its middle rather than being sized.
  await js("const c = (await app.load('model')).findClip(app.ed.project, 'small').clip; c.scaleX = c.scaleY = 3; (await app.load('editor')).changed('doc'); await new Promise((r) => setTimeout(r, 200))"); await press(360, 240); await drag(360, 240, 500, 240); ok('a tiny one moves', (await pos('small'))[0] > -480 && (await js("return (await app.load('model')).findClip(app.ed.project, 'small').clip.scaleX")) === 3, await pos('small'));

  // ---------- Ctrl+A ----------
  const ctrlA = async () => { for (const type of ['rawKeyDown', 'keyUp']) send('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, commands: type === 'rawKeyDown' ? ['selectAll'] : [] }); await wait(150); };
  await js("document.querySelector('#claude-log').insertAdjacentHTML('beforeend', '<p id=\"t\">Words in the chat.</p>')"); await pick(); await ctrlA();
  ok('Ctrl+A selects every clip and no words', (await sel()).split(',').length === 7 && (await js('return getSelection().isCollapsed')), [await sel(), await js('return String(getSelection())')]);
  await js("(await app.load('dock')).showPanel?.('claude'); await new Promise((r) => setTimeout(r, 200)); const l = document.querySelector('#claude-log'); for (let e = l; e; e = e.parentElement) { e.hidden = false; if (getComputedStyle(e).display === 'none') e.style.display = 'block'; } const s = getSelection(); s.selectAllChildren(document.getElementById('t'))"); await pick(); await ctrlA(); ok('with words in the chat highlighted, the chat', (await sel()) === '' && /Words in the chat/.test(await js('return String(getSelection())')), await sel()); await js('getSelection().removeAllRanges()');
  await js("const f = document.getElementById('time-now'); f.focus(); f.setSelectionRange(0, 0)"); await ctrlA(); ok('in a field, the field', (await sel()) === '' && (await js("const f = document.getElementById('time-now'); return f.selectionEnd === f.value.length")), await sel());

  // ---------- nothing on the timeline is taken away ----------
  const song = () => js(`const M = await app.load('model'), e = await app.load('editor'), p = M.newProject(), s = p.tracks.find((t) => t.kind === 'sound'), v = p.tracks.find((t) => t.kind === 'picture'), c = (id, kind, at, len) => M.newClip({ id, kind, name: id, at: at * ${T}, length: len * ${T} });
    s.clips.push(c('song', 'audio', 1, 6)); v.clips.push(c('film', 'solid', 1, 6)); const s2 = M.addTrack(p, 'sound'); s2.clips.push(c('new', 'audio', 0, 9)); const v2 = M.addTrack(p, 'picture'); v2.clips.push(c('over', 'solid', 2, 2)); e.openProject(p); app.ed.timeline.left = 0; app.ed.timeline.scale = 40; await new Promise((r) => setTimeout(r, 200))`);
  const all = () => js(`return app.ed.project.tracks.map((t) => t.kind[0] + ':' + t.clips.map((c) => [c.id, c.at / ${T}, c.length / ${T}].join(' ')).join('|')).join(' / ')`);
  const spot = (id, t) => js(`const X = await import('/ext/timeline/index.js'), r = X.hold().getBoundingClientRect(), q = X.rows().find((z) => z.track.clips.some((c) => c.id === '${id}')); return [r.left + X.xOf(${t} * ${T}), r.top + q.y + 24]`);
  await song(); await js("(await import('/ext/timeline/index.js')).setSnap(false)"); let was = await all();
  await pull(await spot('new', 3), await spot('song', 3)); let now = await all(); ok('a sound dragged over another leaves it whole', /song 1 6/.test(now) && /new 0 9/.test(now), [was, now]);
  await song(); await pull(await spot('over', 3), await spot('film', 3)); now = await all(); ok('so does a picture, which goes in front', /film 1 6/.test(now) && /over 2 2/.test(now) && now.indexOf('over') < now.indexOf('film'), now);
  await song(); await js(`const m = { id: 'm1', kind: 'audio', name: 'drop.wav', path: 'C:/none.wav', length: 9 * ${T}, sound: true }; app.ed.project.media.push(m); const t = app.ed.project.tracks.find((x) => x.clips.some((c) => c.id === 'song')); (await app.load('apply')).addMedia([m], 0, t.id)`); now = await all(); ok('sound dropped on a track that is full goes under it, on a new one', /song 1 6/.test(now) && (now.match(/ 0 9/g) || []).length === 2 && now.split(' / ').length === 5, now);
  await js("await app.run('edit.undo')"); ok('one undo', (await all()).split(' / ').length === 4, await all());
  await js("const e = await app.load('editor'); e.select(['song']); await app.run('edit.copy'); e.setTime(0); await app.run('edit.paste')"); now = await all(); ok('pasted over it too', /song 1 6/.test(now) && now.split(' / ').length === 5, now);
});
