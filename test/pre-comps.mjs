// Pre-comps: made, shown on the timeline outside, edited there and inside, with a
// real mouse; then their picture, sound, saving, undo and export.
import fs from 'node:fs';
import path from 'node:path';
import { dir, ff, T, start, js, ok, near, wait, until, run } from './copy.mjs';

const PORT = Number(process.env.PORT_FOR_TEST) || 9779, SHOTS = process.env.SHOTS;
ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=12', '-f', 'lavfi', '-i', 'sine=440:r=48000:d=12', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'bars.mp4');
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m); };
  const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const mouse = (type, x, y, o = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o });
  const over = (x, y) => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  // A covered window draws once a second, and each step waits for that: they go together.
  const click = async (x, y, o = {}) => { await Promise.all([over(x, y), mouse('mousePressed', x, y, o), mouse('mouseReleased', x, y, o)]); await wait(60); };
  const twice = async (x, y) => { await click(x, y); await Promise.all([mouse('mousePressed', x, y, { clickCount: 2 }), mouse('mouseReleased', x, y, { clickCount: 2 })]); await wait(300); };
  const drag = async (x, y, x2, o = {}) => { const all = [over(x, y), mouse('mousePressed', x, y, o)]; for (let i = 1; i <= 4; i++) all.push(mouse('mouseMoved', x + ((x2 - x) * i) / 4, y, o)); await Promise.all([...all, mouse('mouseReleased', x2, y, o)]); await wait(60); };
  const cmd = async (id) => { await js(`await app.run('${id}')`); await wait(150); };
  const shot = async (name) => { if (SHOTS) { await wait(1100); const b = await js(`const r=await (await app.load('claude-tools')).runTool('look_window',{}); return r.content.find(c=>c.type==='image').data`); fs.writeFileSync(path.join(SHOTS, `${name}.jpg`), Buffer.from(b, 'base64')); } };
  const tool = (name, input) => js(`const r=await (await app.load('claude-tools')).runTool('${name}',${JSON.stringify(input)}); return {error:!!r.isError, text:r.content[0].text}`);
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant(${JSON.stringify([path.join(dir, 'bars.mp4')])}))`);
  // V: a title over a video (which has keyframes); a clip after them that lies outside.
  const lay = () => js(`const M=await app.load('model'),e=await app.load('editor'); const med=structuredClone(app.ed.whole.media),p=M.newProject(); p.media=med; p.rate=[25,1]; p.size=[640,360]; p.next=50; e.openProject(p);
    const v=p.tracks.find(x=>x.kind==='picture'),t=M.addTrack(p,'picture'),s=p.tracks.find(x=>x.kind==='sound'); const top=p.tracks.indexOf(t)<p.tracks.indexOf(v)?t:v,low=top===t?v:t;
    top.clips.push(M.newClip({id:'c1',kind:'text',name:'Title',at:2*${T},length:2*${T},data:{text:'Hello',size:60}}));
    low.clips.push(M.newClip({id:'c2',kind:'video',name:'Bars',media:med[0].id,at:1*${T},length:6*${T},opacity:{k:[[0,20,'linear'],[3*${T},100,'linear']]}}), M.newClip({id:'c3',kind:'video',name:'Outside',media:med[0].id,at:9*${T},length:2*${T}}));
    app.changed('doc'); app.changed('open'); (await app.load('toolbar')).chooseTool('selection'); await new Promise(r=>setTimeout(r,400))`);
  const geo = () => js(`const X=await import('/ext/timeline/index.js'),c=X.hold().getBoundingClientRect(),q=X.rows().find(r=>r.track.clips.some(c=>c.comp))||X.rows()[0]; return {l:c.left,t:c.top,y:q.y,h:q.h,base:q.base,a:X.xOf(0),b:X.xOf(${T})}`);
  const all = () => js(`const M=await app.load('model'); const f=(p)=>p.tracks.flatMap(t=>t.clips).map(c=>({id:c.id,kind:c.kind,at:+(c.at/${T}).toFixed(2),len:+(c.length/${T}).toFixed(2),in:+(c.in/${T}).toFixed(2),speed:+c.speed.toFixed(3),...(c.comp&&{comp:f(c.comp),size:c.comp.size})})); return f(app.ed.project)`);
  const comp = async () => (await all()).find((c) => c.comp), inside = async (id) => (await comp()).comp.find((c) => c.id === id);
  const pixels = (t) => js(`const R=await app.load('render'); const r=await (await app.load('claude-tools')).runTool('look',{times:[${t}]}); return r.content.find(c=>c.type==='image')?.data?r.content.find(c=>c.type==='image').data:''`);
  const sound = (from, len) => js(`const {Mix}=await app.load('mixer'); const m=new Mix(app.ed.whole); const [l]=await m.take(${from}*48000,${len}*48000); let s=0; for(const v of l) s+=v*v; let z=0; for(let i=1;i<l.length;i++) if((l[i-1]<0)!==(l[i]<0)) z++; return {rms:Math.sqrt(s/l.length), hz:Math.round(z/2/${len})}`);
  let s, g, X, L; const began = Date.now(), log = console.log; if (SHOTS) console.log = (...a) => log(((Date.now() - began) / 1000).toFixed(1), ...a);
  const measure = async () => { g = await geo(); X = (sec) => g.l + g.a + (g.b - g.a) * sec; L = (lane, marks = 0) => g.t + g.y + 18 + marks * 11 + lane * 14 + 6; };

  const film = async (name) => fs.writeFileSync(path.join(dir, name), Buffer.from(await js(`const E=await app.load('export'); const codec=(await E.supportedVideo(640,360,25,4e6)).find(c=>c.id==='h264'),out=[]; await E.exportMp4({...E.snapshot(),codec,width:640,height:360,bitrate:4e6,sound:true,write:(at,b)=>{for(let i=0;i<b.length;i++)out[at+i]=b[i];}},{progress(){},cancelled:()=>false}); let t=''; for(let i=0;i<out.length;i+=8192)t+=String.fromCharCode(...out.slice(i,i+8192).map(v=>v||0)); return btoa(t)`), 'base64'));
  await lay();
  await js(`app.ed.range=[${2 * T},${3 * T}]`); await film('a.mp4');
  const before = [await pixels(2.5), await sound(2, 1)];
  s = await tool('pre_comps', { action: 'make', clips: ['c1', 'c2'], name: 'Intro' }); ok('made', !s.error, s);
  let c = await comp(); ok('it covers its clips, and they start inside at 0', c.at === 1 && c.len === 6 && c.comp.find((x) => x.id === 'c2').at === 0 && c.comp.find((x) => x.id === 'c1').at === 1 && c.size.join() === '640,360', c);
  ok('the project is the size it was', (await js('return app.ed.project.size.join()')) === '640,360');
  s = [await pixels(2.5), await sound(2, 1)]; ok('the same picture', s[0] === before[0] && s[0].length > 1000, s[0].length); ok('the same sound', near(s[1].rms, before[1].rms, 1e-4) && s[1].hz === before[1].hz, [s[1], before[1]]);
  await js(`(await app.load('editor')).enter('${c.id}')`); await film('b.mp4'); await js(`(await app.load('editor')).leave(); app.ed.range=null; app.changed('time')`);
  s = /average:(\S+)/.exec(ff('-i', 'b.mp4', '-i', 'a.mp4', '-lavfi', 'psnr', '-f', 'null', '-'))?.[1]; ok('exported while it is open, the whole project as it was', s === 'inf' || Number(s) > 38, s);
  s = /max_volume: (\S+)/.exec(ff('-i', 'b.mp4', '-af', 'volumedetect', '-f', 'null', '-'))?.[1]; ok('with its sound', Number(s) > -30, s);
  await measure(); await shot('1-expanded');
  ok('expanded, its lanes make the track taller', g.h >= 18 + 28, g);

  // ---------- Edit in Place ----------
  const id = c.id;
  await drag(X(2.5), L(0), X(4)); s = await all(); ok('off: a drag there moves the pre-comp, not what is in it', near(s.find((x) => x.comp).at, 2.5, 0.15) && s.find((x) => x.comp).comp.find((x) => x.id === 'c1').at === 1, s);
  await cmd('edit.undo'); ok('one undo', (await comp()).at === 1);
  // The switch on it: the second button from the right.
  await click(X(7) - 8 - 17 * 2 + 8, g.t + g.y + 8); s = await js(`return app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.comp).ext.precomp`); ok('the switch on the pre-comp', s?.edit === true, s);
  await shot('2-edit-in-place');
  await drag(X(2.5), L(0), X(4.1)); s = await inside('c1'); ok('on: what is inside moves', near(s.at, 2.6, 0.1) && (await comp()).at === 1, s); await cmd('edit.undo'); s = await inside('c1'); ok('and is one undo', s.at === 1, s);
  await drag(X(4) - 1, L(0), X(5.5)); s = await inside('c1'); ok('its end trims', near(s.len, 3.5, 0.1) && s.at === 1, s); await cmd('edit.undo');
  await drag(X(1) + 1, L(1), X(2.4)); s = await inside('c2'); ok('its start trims, and the video with it', near(s.at, 1.4, 0.1) && near(s.in, 1.4, 0.1) && near(s.len, 4.6, 0.1), s); await cmd('edit.undo');
  await drag(X(2.5), L(0), X(12)); s = await inside('c1'); ok('it stays in the rectangle', near(s.at + s.len, 6, 0.01), s); await cmd('edit.undo');
  await drag(X(4), L(1), X(5)); s = await js(`return app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.comp).comp.tracks.flatMap(t=>t.clips).find(c=>c.id==='c2').opacity.k.map(k=>k[0]/${T})`); ok('a keyframe inside moves', near(s[1], 4, 0.1), s); await cmd('edit.undo');

  // ---------- snapping ----------
  await js(`app.setTime(0); app.ed.project.markers.push({at:${5.2 * T},name:''}); app.changed('doc')`);
  const px = (g.b - g.a), off = 5 / px;
  await drag(X(2.5), L(0), X(2.5 + 1.2 + off)); s = await inside('c1'); ok('an end inside snaps to a marker outside', s.at === 2.2, s); await cmd('edit.undo');
  await drag(X(10), g.t + (await js(`const X=await import('/ext/timeline/index.js'); return X.rows().find(r=>r.track.clips.some(c=>c.id==='c3')).y`)) + 8, X(10 - 1.8 + off)); s = (await all()).find((x) => x.id === 'c3'); ok('(outside clip stays clear)', s.at >= 7, s); await cmd('edit.undo');
  // The pre-comp dragged so that the title inside starts at the marker (5.2): it goes from 1 to 4.2.
  await click(X(8.5), g.t + 40); await drag(X(1.5), g.t + g.y + 8, X(1.5 + 3.2 + off)); s = await comp(); ok('the pre-comp snaps by what is inside it', s.at === 4.2, s); await cmd('edit.undo');
  s = await js(`const X=await import('/ext/timeline/index.js'); return X.snapped(${4 * T}+${T}*${off},new Set()).t/${T}`); ok('things outside snap to an edge inside', s === 4, s);

  // ---------- collapsed ----------
  await cmd('pre-comps.expand'); await js(`app.ed.sel=new Set(['${id}']); app.changed('selection')`); s = await js(`return app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.comp).ext.precomp.open`);
  if (s !== false) { await cmd('pre-comps.expand'); }
  await measure(); ok('collapsed, the track is its usual height', g.h === g.base, g); await shot('3-collapsed');
  s = await js(`const X=await import('/ext/timeline/index.js'); return X.snapped(${4 * T}+${T}*${off},new Set()).t/${T}`); ok('and it still snaps to what is inside', s === 4, s);
  await cmd('pre-comps.expand'); await measure();

  // ---------- stretching ----------
  await drag(X(7) - 1, g.t + g.y + 8, X(4), { modifiers: 1 }); s = await comp(); ok('Alt on its edge stretches it', near(s.len, 3, 0.05) && near(s.speed, 2, 0.04), s);
  await measure(); await shot('4-stretched');
  s = await js(`const X=await import('/ext/timeline/index.js'),W=await import('/ext/pre-comps/work.js'),c=app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.comp); return W.laneList(app.ed.project,c,false).lanes.map(l=>l.clips.map(x=>[+(x.at/${T}).toFixed(2),+(x.length/${T}).toFixed(2)]))`); ok('what is in it goes in proportion', near(s[0][0][0], 1.5, 0.03) && near(s[0][0][1], 1, 0.03) && near(s[1][0][1], 3, 0.05), s);
  s = await sound(1.5, 1); ok('its sound plays twice as fast', s.rms > 0.02 && s.hz > 500, s);
  await cmd('edit.undo'); s = await comp(); ok('one undo', s.len === 6 && s.speed === 1, s);

  // ---------- opened ----------
  await measure(); await js('app.setTime(3*705600000)'); await twice(X(2.5), L(0)); s = await js(`return {inside:app.ed.inside.join(),sel:[...app.ed.sel].join(),t:app.ed.t/${T},path:document.querySelector('.pc-tab.on')?.innerText}`); ok('double-click on something inside opens it there', s.inside === id && s.sel === 'c1' && s.t === 2 && /Intro/.test(s.path || ''), s);
  await shot('5-inside');
  await js(`const e=await app.load('editor'),M=await app.load('model'); e.checkpoint('Move'); M.findClip(app.ed.project,'c1').clip.at=3*${T}; app.changed('doc')`); await cmd('edit.undo'); s = await js(`return [app.ed.inside.join(), app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.id==='c1').at/${T}]`); ok('undo inside stays inside', s[0] === id && s[1] === 1, s);
  await js(`const e=await app.load('editor'),M=await app.load('model'); e.checkpoint('Move'); M.findClip(app.ed.project,'c1').clip.at=3*${T}; app.ed.project.markers.push({at:2*${T},name:'Beat'}); app.changed('doc')`);
  await js("document.querySelector('.pc-tab button').click()"); await wait(300); s = await js(`return {inside:app.ed.inside.length,t:app.ed.t/${T},path:document.querySelector('.pc-tab.on')!==document.querySelector('.pc-tab'),sel:[...app.ed.sel].join()}`); ok('back out, at the same moment', s.inside === 0 && s.t === 3 && !s.path && s.sel === id, s);
  s = await inside('c1'); ok('what was changed inside shows outside', s.at === 3, s);
  await measure(); await shot('6-marker');
  s = await js(`const X=await import('/ext/timeline/index.js'); return X.snapped(${3 * T}+${T}*${off},new Set()).t/${T}`); ok('its marker shows through and snaps', s === 3, s);

  // ---------- nests ----------
  s = await tool('pre_comps', { action: 'make', clips: [id], name: 'Outer' }); s = await comp(); const outer = s.id; ok('a pre-comp in a pre-comp', s.comp[0].id === id && s.comp[0].comp.length === 2, s);
  s = await js(`const X=await import('/ext/timeline/index.js'); return X.rows().find(r=>r.track.clips.some(c=>c.comp)).h`);
  await tool('pre_comps', { action: 'show', id: outer, nests: true, edit_in_place: true }); await measure(); ok('Show Nests shows what is in it', g.h > s, [s, g.h]); await shot('7-nests');
  await drag(X(4.5), L(1, 1), X(3.5)); s = (await comp()).comp[0].comp.find((x) => x.id === 'c1'); ok('and that can be moved in place too', near(s.at, 2, 0.1), s); await cmd('edit.undo');
  s = await pixels(4.5); ok('it draws', s.length > 1000); s = await sound(2, 1); ok('and sounds', near(s.rms, before[1].rms, 0.002), s);

  // ---------- kept ----------
  s = await js(`const M=await app.load('model'); const t=M.writeProject(app.ed.whole); return M.writeProject(M.readProject(t))===t`); ok('saved and read back the same', s);
  await click(X(1.5), g.t + g.y + 8); s = await js(`const M=await app.load('model'); await app.run('edit.duplicate'); const ids=M.everyClip(app.ed.project).map(c=>c.id); return [ids.length,new Set(ids).size]`); ok('a copy has ids of its own all through', s[0] === s[1] && s[0] === 9, s); await cmd('edit.undo');
  await tool('pre_comps', { action: 'open', id: outer }); await js(`await (await app.load('reload')).reloadKeepingWork?.()`).catch(() => {}); await wait(2500); await until("return !!window.app && !document.getElementById('loading')?.classList.contains('starting')");
  s = await js('return app.ed.inside.join()'); ok('a reload leaves it open', s === outer, s);
  s = await js(`const M=await app.load('model'); return M.readProject(M.writeProject(app.ed.whole)).tracks.flatMap(t=>t.clips).length`); ok('what is saved is the whole project', s === 2, s);
  await tool('pre_comps', { action: 'close' });
  await tool('pre_comps', { action: 'release', id: outer }); await tool('pre_comps', { action: 'release', id }); s = await all(); ok('released, its clips are back where they played', s.find((x) => x.id === 'c1').at === 4 && s.find((x) => x.id === 'c2').at === 1 && !s.some((x) => x.comp), s);
  ws.close();
});
