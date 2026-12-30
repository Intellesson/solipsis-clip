// Drag Trim: the clips selected are trimmed where they are, and what begins where they
// end comes along, on any track; and choosing it from the Trim button above the timeline.
import { T, start, js, ok, wait, run } from './copy.mjs';
const PORT = Number(process.env.PORT_FOR_TEST) || 9873;
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m.result); };
  const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const mouse = (type, x, y, button = 'left') => cdp('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : button === 'right' ? 2 : 1, clickCount: 1 });
  const press = async (x, y, b) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await mouse('mousePressed', x, y, b); await mouse('mouseReleased', x, y, b); await wait(130); };
  const hold = async (x, y, x2) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await mouse('mousePressed', x, y); for (let i = 1; i <= 6; i++) await mouse('mouseMoved', x + ((x2 - x) * i) / 6, y); };
  const drag = async (x, y, x2) => { await hold(x, y, x2); await mouse('mouseReleased', x2, y); await wait(130); };
  // Four animations in line from 2 to 10 s, each with something after it, music under all of it.
  const open = () => js(`const M = await app.load('model'), e = await app.load('editor'), p = M.newProject(), c = (id, at, length, kind = 'solid') => M.newClip({ id, kind, name: id, at: at * ${T}, length: length * ${T} }), music = p.tracks.find((x) => x.kind === 'sound'); p.tracks = [];
    p.media.push({ id: 'm1', kind: 'audio', name: 'song.wav', path: 'C:/none/song.wav', length: 60 * ${T}, sound: { rate: 48000, channels: 2 } });
    for (const [i, rest] of [[1, [['e1', 10, 4]]], [2, [['e2', 11, 3], ['f2', 14, 2]]], [3, [['e3', 10, 6]]], [4, []]]) { const t = M.newTrack('p' + i, 'picture', 'V' + i); t.clips = [c('a' + i, 2, 8), ...rest.map((r) => c(...r))]; p.tracks.push(t); }
    const under = M.newTrack('p5', 'picture', 'V5'); under.clips = [c('bg', 0, 12), c('g5', 12, 3)]; p.tracks.push(under); const label = M.addTrack(p, 'label'); label.labels = [{ id: 'l1', at: 12 * ${T}, length: ${T}, name: 'Chorus' }];
    music.clips = [{ ...c('song', 0, 20, 'audio'), media: 'm1' }]; p.tracks.push(music); e.openProject(p); app.ed.timeline.left = 0; app.ed.timeline.scale = 40; (await import('/ext/timeline/index.js')).setSnap(false); app.changed('view')`);
  const is = () => js(`return Object.fromEntries(app.ed.project.tracks.flatMap((t) => t.clips).map((c) => [c.id, [c.at / ${T}, c.length / ${T}].map((x) => Math.round(x * 10) / 10).join('+')]))`), undo = async () => { await js("document.activeElement?.blur(); await app.run('edit.undo')"); await wait(130); };
  const at = (id, s) => js(`const X = await import('/ext/timeline/index.js'), r = X.hold().getBoundingClientRect(), q = X.rows().find((k) => k.track.clips.some((c) => c.id === '${id}')); return [r.left + X.xOf(${s} * ${T}), r.top + q.y + q.clips / 2]`);
  await open(); await wait(300);
  const B = "document.querySelector('.tl-more [data-id$=\":trim\"]')", box = () => js(`const r = ${B}.getBoundingClientRect(); return [r.right, r.bottom, r.left, r.top]`), rows = () => js("return [...document.querySelectorAll('.flyout-row')].map((x) => x.textContent)");
  let [r, b, l, t] = await box(); await press((l + r) / 2, (t + b) / 2, 'right'); let s = await rows(); ok('a right-click on Trim offers both', s.length === 2 && /✓ Trim/.test(s[0]) && s[1] === 'Drag Trim', s);
  await js("[...document.querySelectorAll('.flyout-row')][1].click()"); await wait(130); s = await js(`const q = document.querySelector('.tl-bar'); return [app.ed.tool, ${B}.textContent, ${B}.classList.contains('active'), q.scrollWidth <= q.clientWidth]`); ok('Drag Trim is on, and named', s.join() === 'drag-trim,Drag Trim,true,true', s);
  [r, b] = await box(); await press(r - 4, b - 4); s = await rows(); ok('so does the triangle', s.length === 2 && /✓ Drag/.test(s[1]), s); await js("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  const pickAll = (...ids) => js(`(await app.load('editor')).select(${JSON.stringify(ids)})`), same = (now, but) => { const all = { ...was, ...but }; return Object.keys({ ...now, ...all }).every((k) => now[k] === all[k]); };
  const was = await is(); await pickAll(); let [x, y] = await at('a3', 10), [x2] = await at('a3', 7); await drag(x - 4, y, x2 - 4); s = await is();
  ok('one alone: what begins at its end comes to it, the rest stays', same(s, { a3: '2+5', e3: '7+6' }), s); await undo(); s = await is(); ok('one step back', same(s, {}), s);
  await pickAll('a1', 'a2', 'a3', 'a4'); await drag(x - 4, y, x2 - 4); s = await is(); ok('all those highlighted, each with its own', same(s, { a1: '2+5', a2: '2+5', a3: '2+5', a4: '2+5', e1: '7+4', e3: '7+6' }), s); await undo();
  await js(`const M = await app.load('model'); const t = app.ed.project.tracks[3]; t.clips.push(M.newClip({ id: 'x4', kind: 'solid', name: 'x4', at: 10 * ${T}, length: 2 * ${T} }), M.newClip({ id: 'z4', kind: 'solid', name: 'z4', at: 14 * ${T}, length: ${T} })); app.changed('doc')`); await wait(80);
  await pickAll('a4'); [x, y] = await at('a4', 10); [x2] = await at('a4', 8); await drag(x - 4, y, x2 - 4); s = await is(); ok('and what is joined to that', s.a4 === '2+6' && s.x4 === '8+2' && s.z4 === '14+1', s); await undo();
  [x2] = await at('a4', 13); await drag(x - 4, y, x2 - 4); s = await is(); ok('longer pushes on what is in the way', s.e1 === '13+4' && s.f2 === '14+2' && s.a4 === '2+11' && s.x4 === '13+2' && s.z4 === '15+1', s); await undo();
  await pickAll('e1'); [x, y] = await at('e1', 10); [x2] = await at('e1', 12); await drag(x + 4, y, x2 + 4); s = await is(); ok('from the front it stays where it ends, and what comes before is pulled up', same(s, { e1: '12+2', a1: '4+8', a2: '3+8', x4: '10+2', z4: '14+1' }), s); await undo();
  await pickAll('e1', 'e3'); await drag(x + 4, y, x2 + 4); s = await is(); ok('several from the front', s.e1 === '12+2' && s.e3 === '12+4' && s.a1 === '4+8' && s.e2 === '11+3', s); await undo();
  await pickAll('e1'); [x2] = await at('e1', 5); await drag(x + 4, y, x2 + 4); s = await is(); ok('longer at the front, as far as the start of the timeline', s.a1 === '0+8' && s.e1 === '8+6' && s.a4 === '0+8', s); await undo();
  await pickAll('a1', 'e1'); [x, y] = await at('a1', 10); [x2] = await at('a1', 9); await drag(x - 4, y, x2 - 4); s = await is(); ok('two in a row, both shorter and still joined', s.a1 === '2+7' && s.e1 === '9+3', s); await undo();
  await pickAll('a1', 'a3'); [x, y] = await at('a1', 6); await press(x, y); s = await js("return [...document.querySelectorAll('.trim-here button')].map((q) => { const k = q.getBoundingClientRect(); return [k.left + k.width / 2, k.top + k.height / 2] })"); await press(...s[1]); s = await is(); ok('Trim Right inside a clip', s.a1 === '2+4' && s.e1 === '6+4' && s.a3 === '2+4' && s.e3 === '6+6' && s.a2 === '2+8', s); await undo();
  await js("app.ed.project.tracks[2].locked = true; app.changed('doc')"); await wait(80); await pickAll('a1', 'a2', 'a3'); [x, y] = await at('a1', 10); [x2] = await at('a1', 7); await hold(x - 4, y, x2 - 4); await mouse('mouseMoved', x - 4, y); await mouse('mouseMoved', x2 - 4, y); await mouse('mouseReleased', x2 - 4, y); await wait(130); s = await is(); ok('a locked track stays, and to and fro ends the same', s.a3 === '2+8' && s.e3 === '10+6' && s.a1 === '2+5' && s.e1 === '7+4' && s.song === '0+20', s); await undo();
  await js(`${B}.click()`); await wait(80); s = await js(`return [app.ed.tool, ${B}.textContent]`); ok('off, it is still the one chosen', s.join() === 'selection,Drag Trim', s);
  if (process.env.SHOT) { const fs = await import('node:fs'); await js(`${B}.click()`); [x, y] = await at('a2', 10); [x2] = await at('a2', 8); await hold(x - 4, y, x2 - 4); await wait(120); const p = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT, Buffer.from(p.data, 'base64')); await mouse('mouseReleased', x2 - 4, y); }
});
