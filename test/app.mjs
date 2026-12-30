// The app itself, run hidden with its own data folder on clips made for the
// purpose: tools with a real pointer, every effect, playing, and an export
// compared with the preview. Needs ffmpeg on the path.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 've-test-')), PORT = 9778;
const ff = (...a) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: dir, maxBuffer: 1 << 28 }); if (r.error || r.status) throw new Error(`ffmpeg: ${r.error || r.stderr}`); return r.stdout; };
ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-bf', '2', '-c:a', 'aac', 'bars.mp4');
ff('-f', 'lavfi', '-i', 'color=c=0x20b04a:s=1280x720:r=25:d=4', '-f', 'lavfi', '-i', 'color=c=0xd9a07a:s=300x460:r=25:d=4', '-filter_complex', "[0][1]overlay=x='300+200*sin(t*2)':y=180,noise=alls=14:allf=t", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '34', '-pix_fmt', 'yuv420p', 'green.mp4');
ff('-f', 'lavfi', '-i', 'sine=f=220:d=8', 'tone.wav');
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const app = spawn(path.join(root, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron'), ['-r', path.join(root, 'test/off-screen.cjs'), root, `--data-dir=${dir}/data`, `--export-dir=${dir}`, '--log', '--second-screen', '--mute-audio', `--remote-debugging-port=${PORT}`], { env });
let said = '';
app.stdout.on('data', (d) => { said += d; }); app.stderr.on('data', (d) => { said += d; });
let ws, n = 0;
const calls = new Map(), call = (method, params = {}) => new Promise((r) => { calls.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (code) => { const m = await call('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); return m.result?.exceptionDetails ? `ERR ${m.result.exceptionDetails.exception?.description}` : m.result?.result?.value; };
async function join() {
  for (let i = 0; i < 100; i++) { await wait(200); try { const pg = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')); if (!pg) continue; ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); ws.onmessage = (e) => { const m = JSON.parse(e.data); calls.get(m.id)?.(m); }; for (let k = 0; k < 50; k++) { if (await js("return !!window.app && document.getElementById('loading').hidden") === true) return; await wait(200); } } catch { /* not yet */ } }
  throw new Error(`The app did not start.\n${said}`);
}
const T = 705600000, wait = (n) => new Promise((r) => setTimeout(r, n)); let fails = 0;
const ok = (n, v, got) => { if (!v) fails++; console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : JSON.stringify(got)); };
const mouse = async (type, x, y, o = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !o.down ? 'none' : 'left', buttons: o.down || type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers: o.mod || 0 });
const drag = async (a, b, o = {}) => { await mouse('mouseMoved', ...a); await mouse('mousePressed', ...a, o); for (let i = 1; i <= 5; i++) await mouse('mouseMoved', a[0] + ((b[0] - a[0]) * i) / 5, a[1] + ((b[1] - a[1]) * i) / 5, { ...o, down: true }); await mouse('mouseReleased', ...b, o); await wait(60); };
const click = async (p, o) => { await mouse('mouseMoved', ...p); await mouse('mousePressed', ...p, o); await mouse('mouseReleased', ...p, o); await wait(60); };
const key = async (key, code, mod = 0, vk = 0) => { const k = { key, code, modifiers: mod, windowsVirtualKeyCode: vk || key.toUpperCase().charCodeAt(0), ...(key.length === 1 && !mod && { text: key }) }; await call('Input.dispatchKeyEvent', { type: 'keyDown', ...k }); await call('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); await wait(60); };
const clips = (t = 0) => js(`return app.ed.project.tracks[${t}].clips.map(c=>[c.at/${T},c.length/${T},c.in/${T}].map(v=>+v.toFixed(3)))`);
const tl = async (t, row = 0) => js(`const m=await import('/ext/timeline/index.js'), r=document.querySelector('.tl canvas').getBoundingClientRect(); return [r.left+m.xOf(${t}*${T}), r.top+m.rows()[${row}].y+25]`);
const at = async (x, y) => js(`const s=await app.load('stage'), r=document.getElementById('stage').getBoundingClientRect(), p=s.toScreen(${x},${y}); return [r.left+p[0], r.top+p[1]]`);
const FX = `const r = await app.load('registry'), g = await app.load('gl'); const G = new g.Gpu(), bad = [], same = [];
const c = new OffscreenCanvas(320,180), x = c.getContext('2d'); const gr = x.createLinearGradient(0,0,320,180); gr.addColorStop(0,'#20b04a'); gr.addColorStop(.5,'#d9a07a'); gr.addColorStop(1,'#204080'); x.fillStyle=gr; x.fillRect(20,10,280,160); x.fillStyle='#fff'; x.fillRect(100,60,60,50);
const px = (k)=>{ const o=new OffscreenCanvas(320,180), q=o.getContext('2d'); q.drawImage(k,0,0); return q.getImageData(0,0,320,180).data; }, plain = px(c);
let n=0;
for (const [k,d] of r.effects.entries()) { n++; try { const p=Object.fromEntries(Object.entries(d.params).map(([a,b])=>[a,b.value])); const made = d.canvas ? d.canvas(c,{params:p,clip:{id:'c1',kind:'shape',at:0,in:0,length:3528000000,speed:1,data:{},ext:{},masks:[],effects:[{id:'e1',kind:k,on:true,params:p}]},time:1058400000,p:app.ed.project,full:[320,180],scale:1,edge:0}) || c : c; const out = px(d.passes ? G.run({now:made,before:c,after:c},[{def:d,params:p}],320,180,{scale:1,time:1,room:[0,0]}) : made); let diff=0,sum=0; for (let i=0;i<out.length;i++){diff=Math.max(diff,Math.abs(out[i]-plain[i]));sum+=out[i];} const e=G.gl.getError(); if (e) bad.push([k,'gl '+e]); if(!sum) bad.push([k,'empty']); if (diff<3) same.push(k); } catch(e){ bad.push([k,e.message.slice(0,300)]); } }
for (const [k,d] of r.transitions.entries()) { n++; try { const p=Object.fromEntries(Object.entries(d.params||{}).map(([a,b])=>[a,b.value])), b=new OffscreenCanvas(320,180); b.getContext('2d').fillRect(0,0,320,180); const ends=[0,1].map((q)=>{const o=px(G.transition(d,c,b,q,p,320,180)); const w=q?px(b):plain; let m=0; for(let i=0;i<o.length;i++)m=Math.max(m,Math.abs(o[i]-w[i])); return m;}); if (ends[0]>8||ends[1]>8) bad.push([k,'ends',ends]); } catch(e){ bad.push([k,e.message.slice(0,300)]); } }
const flat=[]; for (const [k,d] of r.audioEffects.entries()) { n++; try { const m=d.make(48000), L=Float32Array.from({length:48000},(_,i)=>Math.sin(i*.05)*.5), R=L.slice(); m.process(L,R,Object.fromEntries(Object.entries(d.params).map(([a,b])=>[a,b.value]))); if (L.some((v)=>!Number.isFinite(v)||Math.abs(v)>4)) bad.push([k,'sound out of range']); } catch(e){bad.push([k,e.message]);} }
return {n,bad,same};
`;

try {
await join(); await wait(600); await js("document.querySelector('dialog.newproj')?.close()");
ok('every extension starts', !(await js("return app.status().filter((s) => s.status !== 'active').length")), await js('return app.status()'));
const paths = JSON.stringify(['bars.mp4', 'green.mp4', 'tone.wav'].map((f) => path.join(dir, f)));
ok('imports', (await js(`return (await (await app.load('media')).importFiles(await bridge.media.grant(${paths}))).length`)) === 3);
await js(`const {newProject}=await app.load('model'), e=await app.load('editor'), a=await app.load('apply'); const med=structuredClone(app.ed.project.media); const p=newProject(); p.media=med; p.next=100; e.openProject(p); const by=Object.fromEntries(med.map((m)=>[m.name,m])); a.addMedia([by['bars.mp4'],by['green.mp4']]); a.addMedia([by['tone.wav']],0); e.select([]); await app.run('timeline.fit')`); await wait(300);
await key('v', 'KeyV');
await drag(await tl(8), await tl(9)); let c = await clips(); ok('moves a clip', c[1][0] === 7, c);
await js("await app.run('edit.undo')"); c = await clips(); ok('undo', c[1][0] === 6, c);
await drag(await tl(0.02), await tl(1.02)); c = await clips(); ok('trims a start', c[0][0] === 1 && c[0][2] === 1 && c[0][1] === 5, c);
await drag(await tl(5.98), await tl(3.98)); c = await clips(); ok('trims an end', c[0][1] === 3, c);
await js("await app.run('edit.undo');await app.run('edit.undo')"); c = await clips(); ok('undo both', c[0][1] === 6, c);
await key('t', 'KeyT'); await drag(await tl(5.97), await tl(2.97)); c = await clips(); ok('ripple trim', c[0][1] === 3 && c[1][0] === 3, c);
await key('c', 'KeyC'); await click(await tl(1.5)); c = await clips(); ok('razor', c.length === 3 && Math.abs(c[1][0] - 1.5) < 0.03 && c[1][2] === c[1][0], c);
await key('t', 'KeyT'); await key('t', 'KeyT'); ok('T goes round its group', (await js('return app.ed.tool')) === 'slip', await js('return app.ed.tool'));
await drag(await tl(2.2), await tl(1.7)); c = await clips(); ok('slip', c[1][2] > 1.9 && Math.abs(c[1][0] - 1.5) < 0.03, c);
await key('v', 'KeyV'); await js('app.setTime(705600000/2)'); await wait(100);
await js(`const e=await app.load('editor');e.select([app.ed.project.tracks[0].clips[0].id])`); await wait(60);
await drag(await at(640, 360), await at(740, 420), { mod: 2 }); let p = await js('const c=app.ed.project.tracks[0].clips[0];return [c.x,c.y]'); ok('moves in the preview', Math.abs(p[0] - 100) < 3 && Math.abs(p[1] - 60) < 3, p);
await js("await app.run('edit.undo')"); await wait(80);
await drag(await at(1280, 720), await at(960, 540)); p = await js('const c=app.ed.project.tracks[0].clips[0];return [c.scaleX,c.scaleY]'); ok('sizes by a corner', Math.abs(p[0] - 50) < 2 && p[0] === p[1], p);
await key('w', 'KeyW'); await drag(await at(840, 360), await at(640, 560)); p = await js('return app.ed.project.tracks[0].clips[0].rotation'); ok('rotates', Math.abs(p - 90) < 2, p);
const cornersOf = "const s=await app.load('stage');return s.corners(app.ed.project.tracks[0].clips[0]).map(q=>q.map(Math.round))";
const was = await js(cornersOf); await key('y', 'KeyY'); await drag(await at(640, 360), await at(700, 400), { mod: 2 }); const is = await js(cornersOf); p = await js('return app.ed.project.tracks[0].clips[0].anchorX'); ok('anchor moves, the picture stays', was.flat().every((v, i) => Math.abs(v - is.flat()[i]) <= 1) && Math.abs(p) > 20, [was, is, p]);
await js("app.ed.project.tracks[0].clips[0].rotation=0"); 
await js("await app.run('edit.deselect')");
await key('q', 'KeyQ'); await drag(await at(200, 150), await at(500, 350)); p = await js('const t=app.ed.project.tracks[0].clips[0];return [app.ed.project.tracks.length,t.kind,t.data.w,t.data.h,t.x,t.y]'); ok('draws a shape in front', p[0] === 3 && p[1] === 'shape' && Math.abs(p[2] - 300) < 4 && Math.abs(p[4] + 290) < 3, p);
await js("(await app.load('toolbar')).chooseTool('text')"); await click(await at(900, 200)); await wait(150); await call('Input.insertText', { text: 'Hello world' }); await wait(80); p = await js("return [app.ed.project.tracks[0].clips[0].kind, app.ed.project.tracks[0].clips[0].data.text, app.ed.tool]"); ok('types a title', p[0] === 'text' && p[1] === 'Hello world', p);
await js('document.activeElement.blur()');
// a mask on the video
await js("const e=await app.load('editor');e.select([app.ed.project.tracks[2].clips[0].id]); app.ed.project.tracks[2].clips[0].scaleX=app.ed.project.tracks[2].clips[0].scaleY=100"); await wait(60);
await key('g', 'KeyG'); for (const q of [[500, 300], [900, 300], [900, 600], [500, 600], [500, 300]]) await click(await at(...q)); p = await js('return app.ed.project.tracks[2].clips[0].masks.map(m=>m.path.length)'); ok('pen draws a mask', p?.[0] === 4, p);
// keyframes by the stopwatch
await js("const c=app.ed.project.tracks[1].clips[0]; (await app.load('editor')).select([c.id])"); await wait(100);
p = await js(`(await app.load('properties')).showSection('transform'); const row=[...document.querySelectorAll('#properties .ctl')].find(r=>r.querySelector('.ctl-name')?.textContent==='Position X'&&r.offsetParent); row.querySelector('.watch').click(); app.setTime(${2 * T}); await new Promise(r=>setTimeout(r,50)); const f=row.querySelector('input'); f.value='900'; f.dispatchEvent(new Event('change')); return app.ed.project.tracks[1].clips[0].x`); ok('keyframes', p?.k?.length === 2 && p.k[1][1] === 260, p);
// playing
await js("app.setTime(0); await app.run('play.toggle')"); const s0 = await js('return app.stats()'); await wait(1500); p = await js('const t=app.ed.t/705600000; const s=app.stats(); return [t,s.shown,s.late,app.ed.playing]'); ok('plays', p[3] && p[0] > 1 && p[0] < 1.7, p); console.log('     frames', p[1] - s0.shown, 'late', p[2] - s0.late); ok('few late frames', p[2] - s0.late <= 5, p[2] - s0.late); await js("await app.run('play.toggle')");
// save and open again
p = await js("const m=await app.load('model'); const a=m.writeProject(app.ed.project); const s=(v)=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort()):x); return s(app.ed.project)===s(m.readProject(a))"); ok('a project reads back the same', p === true, p);

// Every effect, transition and sound effect, once.
const fx = await js(FX); ok(`${fx?.n} effects run`, fx?.bad?.length === 0, fx);

// An export, against the preview's own picture of the same frame.
const out = await js(`const x=await import('/ext/format-mp4/index.js'), f=await import('/ext/format-pictures/index.js'), a=await app.load('apply'); app.ed.project.name='out'; const v=app.ed.project.tracks.find(t=>t.name==='V1'); a.addEffect('chroma-key',[v.clips.at(-1)],{view:'checks'}); a.addEffect('key-cleaner',[v.clips.at(-1)]); const m=await x.save({codec:'h264',size:'1',quality:'0.32',sound:true}); app.setTime(v.clips.at(-1).at+${T}); return [m, await f.frame(), app.ed.t/${T}, app.ed.project.tracks.reduce((n,t)=>t.clips.reduce((k,c)=>Math.max(k,c.at+c.length),n),0)/${T}]`);
const raw = (...a) => ff(...a, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'), one = raw('-ss', String(out[2]), '-i', out[0]), two = raw('-i', out[1]);
let sum = 0; for (let i = 0; i < one.length; i++) sum += Math.abs(one[i] - two[i]);
let pink = 0; for (let i = 0; i < one.length; i += 3) if (one[i] > 190 && one[i + 1] < 80 && one[i + 2] > 120 && one[i + 2] < 190) pink++; ok('the pattern behind a key is not in the export', pink * 3 / one.length < 0.03, pink * 3 / one.length);
ok('the export matches the preview', one.length === two.length && sum / one.length < 2.5, sum / one.length);
console.log('     average difference', (sum / one.length).toFixed(2), 'of 255');
const errors = said.split('\n').filter((l) => l.startsWith('[page:error]')); ok('no errors on the way', !errors.length, errors);
} catch (err) { fails++; console.error(err); } finally {
  const gone = new Promise((r) => app.on('exit', r));
  app.kill(); await gone; await wait(300);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* still held: left in the temp folder */ }
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
