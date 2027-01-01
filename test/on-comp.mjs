// On the comp by real mouse and keys: text typed in where it is, the side its box is
// held by, View Composition beside a pre-comp, and the tabs over the timeline.
import fs from 'node:fs';
import path from 'node:path';
import { T, start, js, ok, wait, run } from './copy.mjs';
const PORT = Number(process.env.PORT_FOR_TEST) || 9878, SHOTS = process.env.SHOTS;
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const send = (method, params) => ws.send(JSON.stringify({ id: ++n, method, params }));
  const mouse = (type, [x, y], clickCount = 1, button = 'left') => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : button, clickCount });
  const click = async (at, times = 1) => { mouse('mouseMoved', at); for (let i = 1; i <= times; i++) { mouse('mousePressed', at, i); mouse('mouseReleased', at, i); } await wait(350); };
  const type = async (text) => { send('Input.insertText', { text }); await wait(200); }, key = async (k, code, modifiers = 0) => { for (const t of ['rawKeyDown', 'keyUp']) send('Input.dispatchKeyEvent', { type: t, key: k, code: k, windowsVirtualKeyCode: code, modifiers }); await wait(250); };
  const at = (x, y) => js(`const s = await app.load('stage'), r = document.getElementById('stage').getBoundingClientRect(), p = s.toScreen(${x}, ${y}); return [r.left + p[0], r.top + p[1]]`);
  const mid = (css, i = 0) => js(`const r = document.querySelectorAll(${JSON.stringify(css)})[${i}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]`);
  const box = (id) => js(`const s = await app.load('stage'), c = (await app.load('model')).findClip(app.ed.project, '${id}').clip, R = await app.load('render'), [w, h] = R.sizeOf(app.ed.project, c, 0), a = s.outOf(c, 0, 0), b = s.outOf(c, w, h); return { l: a.x, t: a.y, r: b.x, b: b.y, text: c.data.text }`);
  const shot = async (name) => { if (SHOTS) { await wait(900); const b = await js(`const r = await (await app.load('claude-tools')).runTool('look_window', {}); return r.content.find((c) => c.type === 'image').data`); fs.writeFileSync(path.join(SHOTS, `${name}.jpg`), Buffer.from(b, 'base64')); } };
  const near = (a, b, far = 0.6) => Math.abs(a - b) <= far, field = () => js("const f = document.querySelector('.tx-field'); return f && { text: f.value, on: document.activeElement === f, sel: f.selectionEnd - f.selectionStart, hold: !!document.querySelector('.tx-hold') }");
  await js(`const M = await app.load('model'), e = await app.load('editor'), p = M.newProject(), K = (await app.load('registry')).clipKinds; p.size = [1920, 1080]; p.tracks = p.tracks.filter((t) => t.kind === 'sound');
    const add = (id, kind, data = {}, more = {}) => M.addTrack(p, 'picture').clips.push(M.newClip({ id, kind, name: id, at: 0, length: 5 * ${T}, data: { ...structuredClone(K.get(kind).defaults), ...data }, ...more }));
    add('back', 'solid', { color: '#224466' }); add('word', 'text', { text: 'Excellent', size: 120 }, { x: -300, y: -200 }); add('turned', 'text', { text: 'Turned', size: 100 }, { x: 300, y: 250, rotation: 30, scaleX: 150, scaleY: 150 });
    e.openProject(p); await new Promise((r) => setTimeout(r, 600))`);

  // ---------- typing where it is ----------
  let b = await box('word'); const c0 = [(b.l + b.r) / 2, (b.t + b.b) / 2];
  await click(await at(...c0), 2); let f = await field(); ok('a double-click types in it there, all of it picked', f?.on && f.text === 'Excellent' && f.sel === 9 && f.hold, f);
  await shot('1-typing');
  f = await js(`const r = document.querySelector('.tx-hold').getBoundingClientRect(), s = await app.load('stage'), q = s.corners((await app.load('model')).findClip(app.ed.project, 'word').clip), o = document.getElementById('stage').getBoundingClientRect(); return [r.left - o.left, Math.max(...q.map((p) => p[0]))]`); ok('the alignment is beside the box, not on it', f[0] > f[1], f);
  await type('Fan Dabby Dozy'); let a = await box('word'); ok('held by its middle, it grows both ways', a.text === 'Fan Dabby Dozy' && near((a.l + a.r) / 2, c0[0]) && a.l < b.l - 20, [b, a]);
  // The caret is where the letters are drawn.
  f = await js(`const f = document.querySelector('.tx-field'), g = document.createElement('canvas').getContext('2d'), s = getComputedStyle(f); g.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; const z = (await app.load('stage')).view().zoom; return [g.measureText(f.value).width, f.getBoundingClientRect().width - 2 * parseFloat(s.fontSize), f.scrollWidth - f.clientWidth, parseFloat(s.fontSize) / z]`); ok('the field is as the drawing is', near(f[0], f[1], 3) && f[2] <= 0 && near(f[3], 120, 0.5), f);
  await js("await app.run('edit.undo')"); await wait(200); a = await box('word'); ok('undo in it goes back a step', a.text === 'Excellent', a);
  await click(await mid('.tx-hold button')); f = await field(); ok('the alignment leaves the typing going', f?.on && (await js("return document.querySelector('.tx-hold .on').dataset.hold")) === 'left', f); a = await box('word'); ok('and moves nothing itself', near(a.l, b.l) && near(a.r, b.r), [a, b]);
  await key('a', 65, 2); await type('Fan Dabby Dozy'); a = await box('word'); ok('held by its left, the left stays', near(a.l, b.l) && near(a.t, b.t) && a.r > b.r + 50, [b, a]);
  await type('\nTwo lines'); a = await box('word'); ok('and so does the first line', near(a.l, b.l) && near(a.t, b.t), [b, a]); await shot('2-left');
  await key('Escape', 27); ok('Esc is the end of it', !(await field()) && !(await js("return document.querySelector('.tx-hold')"))); a = await box('word');
  await js("const e = await app.load('editor'); (await app.load('model')).findClip(app.ed.project, 'word').clip.data.hold = 'right'; e.changed('doc'); await new Promise((r) => setTimeout(r, 200))");
  f = await js("const t = document.querySelector('#properties [data-text]'); t.value = 'Short'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 200)); return 1"); b = await box('word'); ok('held by its right from Properties too', b.text === 'Short' && near(b.r, a.r) && near(b.t, a.t) && b.l > a.l + 50, [a, b]);
  b = await box('turned'); await click(await at((b.l + b.r) / 2, (b.t + b.b) / 2), 2); f = await field(); ok('one that is turned and larger', f?.text === 'Turned', f); await click(await mid('.tx-hold button', 2)); await type('Turned Further'); a = await js("const s = await app.load('stage'), c = (await app.load('model')).findClip(app.ed.project, 'turned').clip, [w] = (await app.load('render')).sizeOf(app.ed.project, c, 0), p = s.outOf(c, w, 0); return [p.x, p.y, c.data.hold]");
  await key('z', 90, 2); await wait(200); f = await js("const s = await app.load('stage'), c = (await app.load('model')).findClip(app.ed.project, 'turned').clip, [w] = (await app.load('render')).sizeOf(app.ed.project, c, 0), p = s.outOf(c, w, 0); return [p.x, p.y, c.data.text]"); ok('its right stays, turned as it is', f[2] === 'Turned' && near(f[0], a[0], 1) && near(f[1], a[1], 1), [a, f]); await type('Turned Further'); await shot('3-turned');
  await click(await at(1800, 100)); ok('a press elsewhere ends it', !(await field())); f = await js("return (await app.load('model')).findClip(app.ed.project, 'turned').clip.data.text"); ok('and keeps it', f === 'Turned Further', f);
  await js("await app.run('clip.new-text'); await new Promise((r) => setTimeout(r, 300))"); f = await field(); ok('new text is typed in at once', f?.on && f.text === 'Text', f); await type('New'); await key('Escape', 27); await js("await app.run('edit.delete')").catch(() => {});

  await js("(await app.load('toolbar')).chooseTool('text')"); await click(await at(1500, 150)); f = await field(); ok('the Text tool types where it is pressed', f?.on && f.text === 'Text', f); await type('Here'); ok('what is typed is in it', (await js("return app.ed.project.tracks.flatMap((t) => t.clips).some((c) => c.data.text === 'Here')"))); await key('Escape', 27); await js("await app.run('edit.delete')");

  // ---------- View Composition ----------
  const tool = (input) => js(`const r = await (await app.load('claude-tools')).runTool('pre_comps', ${JSON.stringify(input)}); await new Promise((r) => setTimeout(r, 300)); return r.content[0].text`), ID = (s) => s.match(/c\w+/)[0];
  ok('no tabs without a pre-comp', !(await js("return document.querySelector('.pc-tabs')")));
  const one = ID(await tool({ action: 'make', clips: ['word'], name: 'Words' })), two = ID(await tool({ action: 'make', clips: ['turned'], name: 'Turning' }));
  const tabs = () => js("return [...document.querySelectorAll('.pc-tab')].map((t) => (t.classList.contains('on') ? '>' : '') + t.querySelector('.pc-name')?.textContent)"), viewing = () => js("const b = document.querySelector('.pc-view'); return !b.hidden"), pick = (...ids) => js(`(await app.load('editor')).select(${JSON.stringify(ids)}); await new Promise((r) => setTimeout(r, 300))`);
  await pick('back'); ok('no button for what isn’t a pre-comp', !(await viewing())); await pick(one, two); ok('nor for two', !(await viewing())); await pick(one); ok('one is picked: View Composition', await viewing()); await shot('4-view');
  f = await js("const r = document.querySelector('.pc-view').getBoundingClientRect(), o = document.getElementById('stage').getBoundingClientRect(), v = (await app.load('stage')).view(), [w, h] = app.ed.project.size; return { r: [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top], p: [v.x, v.y, v.x + w * v.zoom, v.y + h * v.zoom], W: v.W, H: v.H }");
  ok('it lies outside the picture, in sight', (f.r[1] >= f.p[3] || f.r[3] <= f.p[1] || f.r[0] >= f.p[2] || f.r[2] <= f.p[0]) && f.r[0] >= 0 && f.r[1] >= 0 && f.r[2] <= f.W && f.r[3] <= f.H, f);
  ok('the whole project has its tab', (await tabs()).length === 1, await tabs());
  await click(await mid('.pc-view')); ok('pressed, it opens it', (await js('return app.ed.inside.join()')) === one && (await tabs()).join() === 'Untitled,>Words', await tabs());

  // ---------- tabs ----------
  await click(await mid('.pc-name')); ok('a tab goes there', !(await js('return app.ed.inside.length')) && (await tabs()).join() === '>Untitled,Words', await tabs());
  await click(await mid('.pc-more')); f = await js("return [...document.querySelectorAll('.flyout.menu .flyout-row')].map((r) => r.textContent.trim())"); ok('+ lists those not open', f.length === 1 && /Turning/.test(f[0]), f); await click(await mid('.flyout.menu .flyout-row')); ok('and opens one', (await tabs()).join() === 'Untitled,Words,>Turning', await tabs()); await shot('5-tabs');
  await js("await app.run('pre-comps.next')"); await wait(200); ok('Next goes round', (await tabs()).join() === '>Untitled,Words,Turning', await tabs()); await js("await app.run('pre-comps.previous')"); await wait(200); ok('Previous too', (await tabs()).join() === 'Untitled,Words,>Turning', await tabs());
  await click(await mid('.pc-name', 1), 2); f = await js("return document.activeElement.className"); ok('a double-click renames', f === 'pc-field', f); await type('Opening'); await key('Enter', 13); f = await js(`return app.ed.whole.tracks.flatMap((t) => t.clips).find((c) => c.id === '${one}').name`); ok('the pre-comp itself', f === 'Opening' && (await tabs()).join() === 'Untitled,>Opening,Turning', [f, await tabs()]);
  await js("await app.run('edit.undo')"); await wait(200); ok('undone in one', (await tabs()).join() === 'Untitled,>Words,Turning', await tabs());
  // One in another, straight from the list; then back to the top from two deep.
  await click(await mid('.pc-name')); const outer = ID(await tool({ action: 'make', clips: [two], name: 'Outer' })); f = await tabs(); ok('a tab whose way is gone goes', f.join() === '>Untitled,Words', f);
  await js(`const t = await import('/ext/pre-comps/tabs.js'); t.go(['${outer}', '${two}']); await new Promise((r) => setTimeout(r, 300))`); ok('two deep in one go', (await js('return app.ed.inside.join()')) === `${outer},${two}` && (await tabs()).join() === 'Untitled,Words,>Turning', await tabs());
  await js("const f = (await app.load('reload')).reloadKeepingWork; setTimeout(f, 50)"); await wait(3500); f = await tabs(); ok('a reload keeps the tabs', f.join() === 'Untitled,Words,>Turning', f);
  await click(await mid('.pc-x', 1)); ok('× closes one, the tab before it comes', (await tabs()).join() === 'Untitled,>Words', await tabs()); await js("await app.run('pre-comps.close')"); await wait(200); ok('Shift+Esc closes and goes out', (await tabs()).join() === '>Untitled', await tabs());

  // ---------- a title ----------
  const title = await js("const t = await import('/ext/titles/index.js'), d = t.list().find((x) => x.from); t.addTitle(d, { at: 0 }); await new Promise((r) => setTimeout(r, 500)); (await app.load('editor')).setTime(705600000 * 2); await new Promise((r) => setTimeout(r, 400)); const c = app.ed.project.tracks.flatMap((t) => t.clips).find((c) => c.ext.title), part = c.comp.tracks.flatMap((t) => t.clips).find((x) => x.kind === 'text'), M = await app.load('model'), R = await app.load('render'), p = M.insideOf(app.ed.project, c), m = R.matrixOf(app.ed.project, c, 705600000 * 2).multiply(R.matrixOf(p, part, 705600000 * 2 - part.at)), [w, h] = R.sizeOf(p, part, 0), q = new DOMPoint(w / 2, h / 2).matrixTransform(m); return { id: c.id, part: part.id, text: part.data.text, at: [q.x, q.y], first: d.name }");
  await click(await at(...title.at), 2); f = await field(); ok('the words of a title too', f?.text === title.text && !f.hold, [title, f]); await shot('6-title'); await type('Hello There'); f = await js(`return app.ed.project.tracks.flatMap((t) => t.clips).find((c) => c.id === '${title.id}').comp.tracks.flatMap((t) => t.clips).find((c) => c.id === '${title.part}').data.text`); ok('typed into the title', f === 'Hello There', f);

  // ---------- the playhead and keyframes ----------
  const ruler = (x) => js(`const X = await import('/ext/timeline/index.js'), r = X.hold().getBoundingClientRect(); return [r.left + X.xOf(${T}) + ${x}, r.top + 24]`), far = (scale) => js(`const e = await app.load('editor'); app.ed.timeline.scale = ${scale}; app.ed.timeline.left = 0; e.changed('view'); await new Promise((r) => setTimeout(r, 200))`), head = () => js(`return app.ed.t / ${T}`);
  await js(`const e = await app.load('editor'), c = app.ed.project.tracks.flatMap((t) => t.clips).find((c) => c.kind === 'solid'); c.opacity = { k: [[0, 0, 'linear'], [${T}, 100, 'linear']] }; e.select([c.id]); e.changed('doc')`);
  await far(20); await click(await ruler(5)); ok('zoomed out, the playhead goes onto the keyframe beside it', (await head()) === 1, await head()); await shot('7-key'); await click(await ruler(14)); ok('further off it doesn’t', (await head()) > 1.5, await head());
  await far(200); await click(await ruler(7)); ok('zoomed in, the next frame can be had', Math.abs((await head()) - 31 / 30) < 1e-6, await head());
  // ---------- the Keyframe Map ----------
  const map = () => js("await new Promise((r) => setTimeout(r, 250)); const b = document.querySelector('.kmap'), r = b?.getBoundingClientRect(), t = document.querySelector('.tl').getBoundingClientRect(); return b && { says: b.querySelector('b').textContent, corner: t.right - r.right < 12 && t.bottom - r.bottom < 12 }");
  await far(20); f = await map(); ok('the map says it is a frame off, in the corner', f?.says === '1 frame after a keyframe' && f.corner, f); await shot('8-map');
  f = await js("const r = document.querySelector('.kmap canvas').getBoundingClientRect(); return [r.left + 96 + 9 * 9.5, r.top + 10]"); await click(f); f = await map(); ok('a click on the keyframe goes to it', (await head()) === 1 && f?.says === 'On a keyframe', [await head(), f]); await shot('9-map-on');
  const tall = () => js("await new Promise((r) => setTimeout(r, 250)); return document.querySelector('.kmap').offsetHeight"); let was = await tall(); await click(await mid('.kmap-head button')); ok('the chevron makes it one line', (await tall()) < 32 && (await map()).says === 'On a keyframe', [was, await tall()]); await shot('10-map-small'); await click(await mid('.kmap-head button')); ok('and large again', (await tall()) === was, [was, await tall()]);
  await js("await app.run('keyframe-map.show')"); ok('it can be hidden', !(await map())); await js("await app.run('keyframe-map.show')"); ok('and shown', !!(await map())); await pick(title.id); await js("(await app.load('editor')).select([])"); ok('nothing selected, no map', !(await map()));
  f = await js("const M = await import('/ext/keyframe-map/map.js'), a = M.mapOf(Array.from({ length: 8 }, (_, i) => ({ name: 's' + i, times: [i * 100] })), 700, 10); return [a.rows.map((r) => r.name).join(), a.more, a.on, M.words(M.mapOf([{ name: 'x', times: [50] }], 20, 10))]"); ok('the nearest rows come first', f[0] === 's3,s4,s5,s6,s7' && f[1] === 3 && f[2] && f[3] === '3 frames before a keyframe', f);
  ws.close();
});
