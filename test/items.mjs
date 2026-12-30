// What extensions put on the timeline (api.timeline.layer), by the example in
// the guide to extensions, with a real mouse and keys; then what an agent has
// for changing the app: seeing the window, and removing an extension.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dir, ff, T, start, js, ok, near, wait, until, run } from './copy.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = Number(process.env.PORT_FOR_TEST) || 9779;
const example = /```js\n(\/\/ When each clip's label[\s\S]*?)```/.exec(fs.readFileSync(path.join(root, 'app/extensions/README.md'), 'utf8').replace(/\r/g, ''))[1];
const put = (id, more, code) => { const at = path.join(dir, 'data/workspace/extensions', id); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'extension.json'), JSON.stringify({ id, name: id, version: '1.0.0', description: 'x', apiVersion: 1, main: 'index.js', ...more })); fs.writeFileSync(path.join(at, 'index.js'), code); return at; };
ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=12', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', 'bars.mp4');
run(async () => {
  const labels = put('labels', {}, `import { findClip, nextId, allClips, clipAt } from '/js/model.js';\nexport function activate(api) {\n${example.replace("/* a double-click: popup() or ask() */", 'window.opened = [key, x, y];')}\n}`);
  put('needs-labels', { requires: ['labels'] }, 'export function activate() {}');
  await start();
  ok('the guide\'s example starts', (await js("return app.status().find((s)=>s.id==='labels')?.status")) === 'active', await js("return app.status().find((s)=>s.id==='labels')"));
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m); };
  const cdp = (method, params) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const mouse = (type, x, y, o = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o });
  const over = (x, y) => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const click = async (x, y, o = {}) => { await over(x, y); await mouse('mousePressed', x, y, o); await mouse('mouseReleased', x, y, o); await wait(100); };
  const drag = async (x, y, x2, o = {}) => { await over(x, y); await mouse('mousePressed', x, y, o); for (let i = 1; i <= 6; i++) await mouse('mouseMoved', x + ((x2 - x) * i) / 6, y, o); await mouse('mouseReleased', x2, y, o); await wait(100); };
  const right = (x, y) => click(x, y, { button: 'right', buttons: 2 });
  const cmd = async (id) => { await js(`await app.run('${id}')`); await wait(80); };
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant(${JSON.stringify([path.join(dir, 'bars.mp4')])}))`);
  await js(`const M=await app.load('model'),e=await app.load('editor'); const med=structuredClone(app.ed.project.media),p=M.newProject(); p.media=med; p.rate=[25,1]; p.next=50; e.openProject(p); const t=p.tracks.find(x=>x.kind==='picture');
    t.clips.push(M.newClip({id:'c1',kind:'video',name:'a',media:med[0].id,at:0,length:5*${T},ext:{label:[{id:'l1',from:${T},to:${2 * T},text:'One'}]}}), M.newClip({id:'c2',kind:'video',name:'b',media:med[0].id,at:5*${T},length:5*${T}})); app.changed('doc'); app.changed('open'); (await app.load('toolbar')).chooseTool('selection'); await new Promise(r=>setTimeout(r,400))`);
  // Fitted at the next frame, which a covered window draws only once a second.
  await js('for(let i=0;i<2;i++) await new Promise(r=>requestAnimationFrame(r))');
  const g = await js(`const X=await import('/ext/timeline/index.js'),c=X.hold().getBoundingClientRect(),row=X.rows().find(r=>r.track.clips.length); return {l:c.left,t:c.top,y:row.y,a:X.xOf(0),b:X.xOf(${T})}`), X = (s) => g.l + g.a + (g.b - g.a) * s, Y = g.t + g.y + 19;
  const got = (c = 'c1') => js(`return (app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.id==='${c}').ext.label||[]).map(l=>[+(l.from/${T}).toFixed(2),+(l.to/${T}).toFixed(2)])`), clips = () => js('return app.ed.project.tracks.flatMap(t=>t.clips).map(c=>c.id).join()');
  let s;
  await drag(X(1.5), Y, X(3)); s = await got(); ok('dragged, it moves', near(s[0][0], 2.5, 0.1) && near(s[0][1], 3.5, 0.1), s);
  await cmd('edit.undo'); s = await got(); ok('one undo', near(s[0][0], 1, 0.01), s);
  await drag(X(2) - 2, Y, X(3.5)); s = await got(); ok('its end trims', near(s[0][1], 3.5, 0.1) && near(s[0][0], 1, 0.01), s); await cmd('edit.undo');
  await drag(X(1.5), Y, X(9)); s = await got(); ok('it stays in its clip', near(s[0][1], 5, 0.01), s); await cmd('edit.undo');
  await drag(X(1.5), Y, X(3.5), { modifiers: 1 }); s = await got(); ok('Alt+drag copies', s.length === 2 && near(s[0][0], 1, 0.01) && near(s[1][0], 3, 0.1), s); await cmd('edit.undo');
  s = await got(); ok('that is one step too', s.length === 1, s);
  await click(X(1.5), Y); await cmd('edit.copy'); await click(X(7), g.t + 8); await cmd('edit.paste'); s = await got('c2'); ok('copy, click elsewhere, paste', s.length === 1 && near(s[0][0], 2, 0.1) && (await clips()) === 'c1,c2', s); await cmd('edit.undo');
  await click(X(7), g.t + g.y + 8); await cmd('edit.copy'); await js(`app.setTime(${10 * T})`); await cmd('edit.paste'); s = await clips(); ok('a clip copied since is what is pasted', s.split(',').length === 3, s); await cmd('edit.undo');
  await click(X(1.5), Y); await mouse('mousePressed', X(1.5), Y, { clickCount: 2 }); await mouse('mouseReleased', X(1.5), Y, { clickCount: 2 }); await wait(100); ok('a double-click opens it', (await js('return window.opened?.[0]')) === 'c1/l1');
  await right(X(1.5), Y); s = await js("return document.querySelector('.flyout.menu')?.innerText||''"); ok('its menu is its own', /Duplicate/.test(s) && !/Ripple/.test(s), s); await js("document.querySelectorAll('.flyout.menu').forEach(x=>x.remove())");
  await click(X(1.5), Y); await cmd('edit.duplicate'); s = await got(); ok('Duplicate', s.length === 2, s); await cmd('edit.undo');
  await click(X(1.5), Y); await cmd('edit.delete'); s = [await got(), await clips()]; ok('Delete takes it, not the clip, first', s[0].length === 0, s);
  await cmd('edit.undo');
  await click(X(1.5), Y); await js("app.ed.project.tracks.find(t=>t.clips.length).locked=true; app.changed('doc')"); await cmd('edit.delete'); await drag(X(1.5), Y, X(3)); await right(X(1.5), Y); s = await js("return document.querySelector('.flyout.menu')?.innerText||''"); ok('nothing on a locked track is touched', JSON.stringify(await got()) === '[[1,2]]' && !/^Cut\nCopy\nPaste\nDuplicate\nDelete$/.test(s), [await got(), s]);
  await js("document.querySelectorAll('.flyout.menu').forEach(x=>x.remove()); app.ed.project.tracks.forEach(t=>t.locked=false); app.changed('doc')");
  await js("(await app.load('toolbar')).chooseTool('razor')"); await click(X(1.5), Y); s = await clips(); ok('another tool still works there', s.split(',').length === 3, s); await cmd('edit.undo'); await js("(await app.load('toolbar')).chooseTool('selection')");

  // ---------- what an agent has ----------
  const tool = (name, input) => js(`const r=await (await app.load('claude-tools')).runTool('${name}',${JSON.stringify(input)}); return {error:!!r.isError, text:r.content[0].text, png:r.content[1]?.data?.length||0}`);
  s = await tool('look_window', {}); ok('it sees the window', !s.error && s.png > 20000, s);
  s = await tool('look_window', { area: { x: Math.round(g.l), y: Math.round(g.t), w: 400, h: 100 } }); ok('and a part of it', !s.error && /400×100 px of the window/.test(s.text), s);
  const { GUIDE } = await js("return {GUIDE:(await app.load('agent-host')).GUIDE}"), names = await js("return (await app.load('claude-tools')).toolList().map(t=>t.name)");
  s = ['get_project', 'look', 'look_window', 'list_effects', 'run_script', 'save_picture', 'extensions'].filter((t) => !names.includes(t) || !GUIDE.includes(t === 'extensions' ? 'extensions tool' : t)); ok('its guide names tools that are there', !s.length && GUIDE.length > 6000, s);
  // The page that comes after this one, started: however long that takes.
  const reloaded = async () => { for (let i = 0; i < 200; i++) { await wait(150); if (await js("return !window.__before && !!window.app?.ed?.project && !document.getElementById('loading')?.classList.contains('starting')").catch(() => false)) break; } await wait(300); };
  s = await tool('extensions', { action: 'remove', id: 'timeline' }); ok('a core extension is not removed', s.error && /comes with the app/.test(s.text), s);
  s = await tool('extensions', { action: 'remove', id: 'labels' }); ok('nor one another needs', s.error && /needs-labels/.test(s.text) && fs.existsSync(labels), s);
  await js("app.load('claude-tools').then(t=>t.runTool('extensions',{action:'remove',id:'needs-labels'})); window.__before=true"); await reloaded();
  await js("app.load('claude-tools').then(t=>t.runTool('extensions',{action:'remove',id:'labels'})); window.__before=true"); await reloaded();
  s = await js("return app.status().map(x=>x.id).filter(x=>/^(needs-)?labels$/.test(x))"); ok('one of the user\'s own is', !fs.existsSync(labels) && !s.length, s);
  s = await js('return (app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.id==="c1").ext.label||[]).length'); ok('and the project keeps what it had made', s === 1, s);
  s = await js("return (await bridge.workspace.log()).map(v=>v.message||v.title||JSON.stringify(v)).slice(0,4)"); ok('it is in Versions', s.some((m) => /Removed the labels extension/.test(m)), s);
  ws.close();
});
