// The Trim button above the timeline: handles on the clips, those selected trimmed
// together, and both cuts offered inside one.
import fs from 'node:fs';
import { T, start, js, ok, wait, run } from './copy.mjs';
const PORT = Number(process.env.PORT_FOR_TEST) || 9871;
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m.result); };
  const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const mouse = (type, x, y, o = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o });
  const press = async (x, y, o) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await mouse('mousePressed', x, y, o); await mouse('mouseReleased', x, y, o); await wait(120); };
  const drag = async (x, y, x2) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await mouse('mousePressed', x, y); for (let i = 1; i <= 6; i++) await mouse('mouseMoved', x + ((x2 - x) * i) / 6, y); await mouse('mouseReleased', x2, y); await wait(120); };
  // Two tracks, two clips of 8 s on the first, one below.
  await js(`const M = await app.load('model'), e = await app.load('editor'), p = M.newProject(), v = p.tracks.find((x) => x.kind === 'picture'), up = M.addTrack(p, 'picture'), c = (id, at) => M.newClip({ id, kind: 'solid', name: id, at: at * ${T}, length: 8 * ${T} });
    up.clips.push(c('a', 2), c('b', 12)); v.clips.push(c('c', 2)); e.openProject(p)`); await wait(300);
  await js("app.ed.timeline.left = 0; app.ed.timeline.scale = 40; localStorage.setItem('x', '1'); (await import('/ext/timeline/index.js')).setSnap(false); (await import('/ext/timeline/index.js')).redraw()"); await wait(150);
  const at = (id, s) => js(`const X = await import('/ext/timeline/index.js'), r = X.hold().getBoundingClientRect(), q = X.rows().find((k) => k.track.clips.some((c) => c.id === '${id}')); return [r.left + X.xOf(${s} * ${T}), r.top + q.y + q.clips / 2]`);
  const is = () => js(`return Object.fromEntries(app.ed.project.tracks.flatMap((t) => t.clips).map((c) => [c.id, [c.at / ${T}, c.length / ${T}].map((x) => Math.round(x * 10) / 10).join('+')]))`), undo = async () => { await js("document.activeElement?.blur(); await app.run('edit.undo')"); await wait(120); };
  const button = "document.querySelector('.tl-more [data-id$=\":trim\"]')";
  ok('Trim is above the tracks, whole', await js(`const b = ${button}, r = b?.getBoundingClientRect(), q = document.querySelector('.tl-bar'); return !!b && /Trim/.test(b.textContent) && r.width > 30 && q.scrollWidth <= q.clientWidth`));
  await js(`${button}.click()`); await wait(120); ok('it turns on', await js(`return app.ed.tool === 'trim' && ${button}.classList.contains('active')`));
  let [x, y] = await at('a', 10); await drag(x - 5, y, x - 85); let s = await is(); ok('the handle at the end', s.a === '2+6' && s.b === '12+8' && s.c === '2+8', s); await undo();
  [x, y] = await at('b', 12); await drag(x + 5, y, x + 45); s = await is(); ok('and at the start', s.b === '13+7', s); await undo();
  await js("(await app.load('editor')).select(['a', 'c'])"); await wait(80); [x, y] = await at('a', 10); await drag(x - 5, y, x - 125); s = await is(); ok('those selected go together', s.a === '2+5' && s.c === '2+5' && s.b === '12+8', s); await undo(); s = await is(); ok('in one step', s.a === '2+8' && s.c === '2+8', s);
  await js("(await app.load('editor')).select(['a', 'c'])"); [x, y] = await at('a', 5); await press(x, y); const two = () => js("return [...document.querySelectorAll('.trim-here button')].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent, r.left + r.width / 2, r.top + r.height / 2] })"); s = await two(); ok('a click inside offers both cuts', s.length === 2, s);
  if (process.env.SHOT) { const p = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT, Buffer.from(p.data, 'base64')); }
  await press(s[1][1], s[1][2]); s = await is(); ok('Trim Right there, both', s.a === '2+3' && s.c === '2+3' && !(await two()).length, s); await undo();
  await js("(await app.load('editor')).select([])"); [x, y] = await at('b', 15); await press(x, y); s = await two(); await press(s[0][1], s[0][2]); s = await is(); ok('Trim Left, one alone', s.b === '15+5' && s.a === '2+8', s); await undo();
  await press(x, y); await js("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"); await wait(60); ok('Esc puts them away', !(await two()).length);
  await js("app.ed.project.tracks.find((t) => t.clips.some((c) => c.id === 'c')).locked = true; app.changed('doc')"); await wait(80); [x, y] = await at('c', 10); await drag(x - 5, y, x - 85); s = await is(); ok('a locked track stays', s.c === '2+8', s);
  await js(`${button}.click()`); await wait(100); ok('and off again', await js(`return app.ed.tool === 'selection' && !${button}.classList.contains('active')`));
});
