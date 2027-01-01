// The tracks' own buttons, also once undo has put other objects in the project.
import { start, js, ok, wait, run } from './copy.mjs';
const tracks = () => js("return app.ed.project.tracks.map((t) => ({ id: t.id, kind: t.kind, hidden: t.hidden, muted: t.muted, solo: t.solo, locked: t.locked }))");
const press = (id, title) => js(`const b = document.querySelector('.tl-track[data-id="${id}"] button[title="${title}"]'); if (!b || b.disabled) return false; b.click(); return true`);
await run(async () => {
  await start();
  await js("const { addTrack } = await import('/js/model.js'), { checkpoint, changed } = await import('/js/editor.js'); checkpoint('Add Track'); addTrack(app.ed.project, 'picture'); changed('doc')"); await wait(300);
  const all = async (when) => {
    const [a] = await tracks();
    for (const [k, on] of [['hidden', 'Hide Track'], ['muted', 'Mute Track'], ['solo', 'Solo Track'], ['locked', 'Lock Track']]) { await press(a.id, on); await wait(150); ok(`${on} ${when}`, (await tracks()).find((t) => t.id === a.id)[k] === true); }
    const before = (await tracks()).map((t) => t.id); await press(before[0], 'Move Down'); await wait(200); const after = (await tracks()).map((t) => t.id); ok(`Move Down ${when}`, after[1] === before[0], [before, after]);
    await press(before[0], 'Move Up'); await wait(200); ok(`Move Up ${when}`, (await tracks())[0].id === before[0]);
  };
  await all('at first');
  for (let i = 0; i < 6; i++) await js("await app.run('edit.undo')");
  await wait(200); await all('after undo');
  // One that changes nothing the buttons show.
  await js("const { checkpoint, changed } = await import('/js/editor.js'); checkpoint('Name'); app.ed.project.name = 'Another'; changed('doc')"); await wait(150); await js("await app.run('edit.undo')"); await wait(200);
  const [a] = await tracks(); await press(a.id, 'Unmute Track'); await wait(150); ok('Unmute after undoing something else', (await tracks())[0].muted === false);
  await press(a.id, 'Move Down'); await wait(150); ok('and Move Down', (await tracks())[1].id === a.id);
  // Dragged by the handle, among those of its kind; a label track anywhere.
  await js("const M = await import('/js/model.js'), { addTrackOf } = await import('/js/track-names.js'), e = await import('/js/editor.js'); e.openProject(M.newProject()); const p = app.ed.project; p.tracks = []; for (const k of ['picture', 'picture', 'picture', 'sound', 'sound']) M.addTrack(p, k); addTrackOf(p, 'label'); const by = { picture: ['V1', 'V2', 'V3'], sound: ['A1', 'A2'], label: ['L'] }; for (const t of p.tracks) t.name = by[t.kind].shift(); app.ed.project.tracks.sort((a, b) => 'V1V2V3LA1A2'.indexOf(a.name) - 'V1V2V3LA1A2'.indexOf(b.name)); e.changed('doc')"); await wait(400);
  const pages = await (await fetch(`http://127.0.0.1:${process.env.PORT_FOR_TEST || 9779}/json`)).json(), ws = new WebSocket(pages.find((x) => x.type === 'page' && x.url.startsWith('app:')).webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const wants = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); wants.get(d.id)?.(d.result); }; const cdp = (method, params) => new Promise((r) => { wants.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const mouse = (type, x, y) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }), order = () => js("return app.ed.project.tracks.map((t) => t.name).join()");
  const spot = (name, part, dy) => js(`const t = app.ed.project.tracks.find((t) => t.name === '${name}'), r = document.querySelector('.tl-track[data-id="' + t.id + '"] ${part}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * ${dy}]`);
  // The timeline may be too low for all of them: taller for this.
  await js("const t = document.querySelector('.tl'); t.style.cssText += 'position:fixed;left:0;right:300px;bottom:30px;height:520px;z-index:50;background:#222'; app.changed('view')"); await wait(300);
  const drag = async (a, b, dy, { esc, shot } = {}) => { const [x, y] = await spot(a, '.tl-grip', 0.5), [, to] = await spot(b, '.tl-name', dy), mid = (await spot(b, '.tl-grip', dy))[1]; await mouse('mousePressed', x, y); for (const k of [0.3, 0.7, 1]) await mouse('mouseMoved', x, y + (mid - y) * k); await wait(120); const line = await js("return !document.querySelector('.tl-into').hidden"); if (shot && process.env.SHOTS) { const fs = await import('node:fs'); fs.writeFileSync(`${process.env.SHOTS}/track-drag.png`, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } if (esc) await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await mouse('mouseReleased', x, mid); await wait(200); return [await order(), line, to]; };
  let f = await drag('V1', 'V3', 0.8, { shot: true }); ok('dragged down', f[0] === 'V2,V3,V1,L,A1,A2' && f[1], f);
  f = await drag('V1', 'V2', 0.2); ok('and up', f[0] === 'V1,V2,V3,L,A1,A2', f);
  f = await drag('V1', 'V3', 0.8, { esc: true }); ok('Esc gives up', f[0] === 'V1,V2,V3,L,A1,A2', f);
  f = await drag('V1', 'V1', 0.6); ok('let go where it was, nothing moves', f[0] === 'V1,V2,V3,L,A1,A2' && !f[1], f);
  f = await drag('L', 'V1', 0.2); ok('a label track to the very top', f[0] === 'L,V1,V2,V3,A1,A2', f);
  f = await drag('V1', 'A2', 0.8); ok('a video track stays above the sounds', f[0] === 'L,V2,V3,V1,A1,A2', f);
  await js("await app.run('edit.undo')"); await wait(200); f = await order(); ok('one undo each', f === 'L,V1,V2,V3,A1,A2', f);
  const menu = (name, row) => js(`const t = app.ed.project.tracks.find((t) => t.name === '${name}'); document.querySelector('.tl-track[data-id="' + t.id + '"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 60, clientY: 300 })); await new Promise((r) => setTimeout(r, 150)); const all = [...document.querySelectorAll('.flyout.menu .flyout-row')], b = all.find((x) => x.textContent.trim() === '${row}'); b?.click(); await new Promise((r) => setTimeout(r, 150)); return all.map((x) => x.textContent.trim()).filter((x) => /^Move/.test(x)).join()`);
  f = await menu('V1', 'Move to Bottom'); ok('Move to Bottom', (await order()) === 'L,V2,V3,V1,A1,A2' && f === 'Move Up,Move to Top,Move Down,Move to Bottom', [f, await order()]);
  await menu('V1', 'Move to Top'); f = await order(); ok('Move to Top', f === 'V1,L,V2,V3,A1,A2', f); ws.close();
});
