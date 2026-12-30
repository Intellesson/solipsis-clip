// A track opened out into its clip's effects and settings with their
// keyframes, clips moved up and down, and effects put on by a click.
import fs from 'node:fs';
import path from 'node:path';
import { dir, ff, T, start, js, ok, near, wait, run } from './copy.mjs';

const PORT = Number(process.env.PORT_FOR_TEST) || 9779;
ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=12', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', 'bars.mp4');
ff('-f', 'lavfi', '-i', 'sine=f=300:d=6:r=48000', 'tone.wav');
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m); };
  const cdp = (method, params) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const mouse = (type, x, y, o = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o });
  const click = async (x, y, o = {}) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await mouse('mousePressed', x, y, o); await mouse('mouseReleased', x, y, o); await wait(90); };
  const twice = async (x, y) => { await click(x, y); await click(x, y, { clickCount: 2 }); };
  const drag = async (x, y, x2, y2 = y, o = {}) => { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await mouse('mousePressed', x, y, o); for (let i = 1; i <= 6; i++) await mouse('mouseMoved', x + ((x2 - x) * i) / 6, y + ((y2 - y) * i) / 6, o); await mouse('mouseReleased', x2, y2, o); await wait(90); };
  const cmd = async (id) => { await js(`await app.run('${id}')`); await wait(90); };
  const frames = () => js('for(let i=0;i<2;i++) await new Promise(r=>requestAnimationFrame(r))');
  const flyout = () => js("return document.querySelector('.flyout.menu')?.innerText||''"), shut = () => js("document.querySelectorAll('.flyout.menu').forEach(x=>x.remove())");
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant(${JSON.stringify([path.join(dir, 'bars.mp4'), path.join(dir, 'tone.wav')])}))`);
  await js(`const M=await app.load('model'),e=await app.load('editor'); const med=structuredClone(app.ed.project.media),p=M.newProject(); p.media=med; p.rate=[25,1]; p.next=50; const pic=p.tracks.filter(x=>x.kind==='picture'); while(pic.length<2) pic.unshift(M.addTrack(p,'picture'));
    const v=med.find(m=>m.kind==='video').id, low=pic.at(-1), snd=p.tracks.find(x=>x.kind==='sound');
    low.clips.push(M.newClip({id:'c1',kind:'video',name:'a',media:v,at:0,length:5*${T}}), M.newClip({id:'c2',kind:'video',name:'b',media:v,at:5*${T},length:5*${T}}));
    snd.clips.push(M.newClip({id:'s1',kind:'audio',name:'tone',media:med.find(m=>m.kind==='audio').id,at:0,length:5*${T}})); e.openProject(p); e.select(['c1'])`);
  await frames();
  const clip = (id, what) => js(`return (await app.load('model')).findClip(app.ed.project,'${id}').clip.${what}`);
  let s;

  // ---------- effects by a click ----------
  await js("(await app.load('dock')).showPanel('effects')"); await wait(200);
  const fx = async (kind) => { const r = await js(`const i=document.querySelector('.fx-item[data-kind="${kind}"]:not([data-move])'); i.closest('details').open=true; i.scrollIntoView({block:'center'}); await new Promise(r=>requestAnimationFrame(r)); const b=i.getBoundingClientRect(); return [b.left+30,b.top+b.height/2]`); return r; }, why = () => js("return document.querySelector('.fx-why')?.textContent||''");
  await click(...await fx('glitch')); s = await clip('c1', 'effects.map(e=>e.kind).join()'); ok('a click puts an effect on', s === 'glitch', s);
  s = await clip('c1', 'transIn'); ok('and not the transition of the same name', !s, s);
  s = await js("return (await app.load('commands')).commandIds().filter(x=>/^(effect|transition)\\.glitch$/.test(x)).join()"); ok('both are in the menu', s.split(',').length === 2, s);
  await cmd('edit.undo'); await twice(...await fx('glitch')); s = await clip('c1', 'effects.length'); ok('a double-click puts on one, not two', s === 1, s);
  await click(...await fx('handwriting')); s = [await clip('c1', 'effects.length'), await why()]; ok('handwriting on a video says it can\'t', s[0] === 1 && /can't be used on this type of clip/.test(s[1]), s);
  await js("(await app.load('editor')).select(['s1'])"); await click(...await fx('glitch')); s = [await clip('s1', 'effects.length'), await why()]; ok('so does a picture effect on sound', s[0] === 0 && /a clip with a picture/.test(s[1]), s);
  await js("(await app.load('editor')).select([])"); await click(...await fx('glitch')); s = await why(); ok('with nothing selected it says so', /Select a clip/.test(s), s);
  s = await js("const r=await (await app.load('claude-tools')).runTool('set_effect',{clip:'c1',kind:'handwriting'}); return [!!r.isError, r.content[0].text]"); ok('an agent is told too', s[0] && /can't be used/.test(s[1]), s);
  await js("(await app.load('dock')).closePanel('effects')");

  // ---------- up and down ----------
  const where = (id) => js(`const M=await app.load('model'),p=app.ed.project; return p.tracks.filter(t=>t.kind==='picture').indexOf(M.findClip(p,'${id}').track)+'/'+p.tracks.filter(t=>t.kind==='picture').length`);
  await js("(await app.load('editor')).select(['c1'])");
  await cmd('clip.move-up'); s = await where('c1'); ok('Move Up goes to the track above', s === '0/2', s);
  s = await js("return (await app.load('commands')).canRun('clip.move-up')"); ok('at the top there is no further', s === false, s);
  await cmd('clip.move-down'); s = await where('c1'); ok('and Move Down back', s === '1/2', s);
  await js(`const M=await app.load('model'),p=app.ed.project; p.tracks.filter(t=>t.kind==='picture')[0].clips.push(M.newClip({id:'c3',kind:'solid',name:'x',at:${T},length:${T}})); app.changed('doc')`);
  await cmd('clip.move-up'); s = [await where('c1'), await where('c3'), await clip('c3', 'length')]; ok('past a clip in the way, which stays whole', s[0] === '0/3' && s[1] === '1/3' && s[2] === T, s);
  await cmd('edit.undo'); s = [await where('c1'), await where('c3')]; ok('one undo', s.join() === '1/2,0/2', s);
  await js("const M=await app.load('model'),f=M.findClip(app.ed.project,'c3'); f.track.clips.length=0; app.changed('doc')");

  // ---------- opened out ----------
  await js(`const M=await app.load('model'),c=M.findClip(app.ed.project,'c1').clip; c.opacity={k:[[0,0,'linear'],[${T},100,'linear'],[${3 * T},50,'linear']]}; app.setTime(0); (await app.load('editor')).select(['c1']); app.changed('doc')`); await frames();
  const tall = () => js("const X=await import('/ext/timeline/index.js'),r=X.rows().find(r=>r.track.clips.some(c=>c.id==='c1')); return [r.h,r.clips]");
  s = await tall(); ok('closed to begin with', s[0] === s[1], s);
  // The track's buttons: up and down among those of its kind, one undo step; the grid inside its track.
  s = await js("const t=()=>app.ed.project.tracks.map(x=>x.id).join(), h=(i)=>document.querySelectorAll('.tl-track')[i], w=()=>new Promise(r=>setTimeout(r,150)), a=t(), ks=app.ed.project.tracks.map(x=>x.kind), last=ks.lastIndexOf('picture'); const ends=[h(0).querySelector('.up').disabled, h(last).querySelector('.down').disabled, h(last).querySelector('.up').disabled]; h(last).querySelector('.up').click(); await w(); const b=t(); h(last-1).querySelector('.down').click(); await w(); const c=t(); await app.run('edit.undo'); await w(); const d=t(); await app.run('edit.undo'); await w(); const fit=[...document.querySelectorAll('.tl-track')].every(x=>{const g=x.querySelector('.tl-grid'),q=g.getBoundingClientRect(),z=x.getBoundingClientRect();return q.top>=z.top&&q.bottom<=z.bottom&&g.children.length===8}); return [ends.join(), a!==b, c===a, d===b, t()===a, fit]");
  ok('Move Up and Move Down on the track itself', s[0] === 'true,true,false' && s.slice(1).every(Boolean), s);
  const arrow = await js("const h=[...document.querySelectorAll('.tl-track')], X=await import('/ext/timeline/index.js'), id=X.rows().find(r=>r.track.clips.some(c=>c.id==='c1')).track.id, b=h.find(x=>x.dataset.id===id).querySelector('button').getBoundingClientRect(); return [b.left+b.width/2,b.top+b.height/2]");
  s = await js("const b=[...document.querySelectorAll('.tl-track .worded')]; return [b.length===app.ed.project.tracks.length, b.every(x=>x.innerText.trim()==='fx'&&x.querySelector('svg')), b.some(x=>x.classList.contains('on')), [...document.querySelectorAll('.tl-name')].every(n=>n.scrollWidth<=n.clientWidth)]"); ok('each track has one fx button, lit where there are effects, and its name still fits', s.every(Boolean), s);
  await click(...arrow); await frames(); s = await tall(); ok('the arrow opens it', s[0] > s[1] + 60, s);
  const names = () => js("return [...document.querySelectorAll('.kr-heads .kr-name span, .kr-heads .ctl-name')].map(x=>x.textContent)");
  s = await names(); ok('its effect, then its settings, by name', s[0] === 'Glitch' && s.includes('Transform') && s.includes('Opacity') && s.includes('Scale'), s);
  s = await js("const X=await import('/ext/timeline/index.js'),c=X.hold().getBoundingClientRect(),r=X.rows().find(r=>r.track.clips.some(c=>c.id==='c1')),h=[...document.querySelectorAll('.kr-heads > div')]; return h.every((x,i)=>Math.abs(x.getBoundingClientRect().top-(c.top+r.y+r.clips+i*x.offsetHeight))<1.5)"); ok('the names are level with their rows', s, s);
  const at = async (name, sec) => js(`const X=await import('/ext/timeline/index.js'),c=X.hold().getBoundingClientRect(),h=[...document.querySelectorAll('.kr-heads > div')].find(x=>x.querySelector('.kr-name span, .ctl-name')?.textContent==='${name}'); h.scrollIntoView; const b=h.getBoundingClientRect(); return [c.left+X.xOf(${sec}*${T}), b.top+b.height/2]`);
  const keys = (what = 'opacity') => js(`const c=(await app.load('model')).findClip(app.ed.project,'c1').clip; const v=c.${what}; return v?.k?v.k.map(e=>[+(e[0]/${T}).toFixed(2),e[1],e[2]]):v`), times = async (w) => { const k = await keys(w); return Array.isArray(k) ? k.map((e) => e[0]).join() : String(k); };
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  // The timeline scrolls so that the row is in sight.
  const line = async (sec) => { await js("const X=await import('/ext/timeline/index.js'),b=[...document.querySelectorAll('.kr-heads > div')].find(x=>x.querySelector('.ctl-name')?.textContent==='Opacity').getBoundingClientRect(),c=X.hold().getBoundingClientRect(); if(b.bottom>c.bottom-10||b.top<c.top+40) X.scrollBy(0,b.bottom-c.bottom+30)"); await frames(); return at('Opacity', sec); };
  let [x, y] = await line(1); let [x2] = await line(2);
  await drag(x, y, x2); s = await times(); ok('a keyframe drags', s === '0,2,3', s);
  await cmd('edit.undo'); s = await times(); ok('in one step', s === '0,1,3', s);
  await drag(x, y, x2, y, { modifiers: 1 }); s = await times(); ok('Alt leaves a copy', s === '0,1,2,3', s); await cmd('edit.undo');
  await twice(x2, y); s = await times(); ok('a double-click adds one', s === '0,1,2,3', s);
  await click(x2, y); await cmd('edit.delete'); s = [await times(), await js("return !!(await app.load('model')).findClip(app.ed.project,'c1')")]; ok('Delete takes the keyframe, not the clip', s[0] === '0,1,3' && s[1], s);
  const [xa] = await line(0.5), [xb] = await line(3.3);
  await drag(xa, y - 5, xb, y + 5); const [x4] = await line(1.5); await drag(x, y, x4); s = await times(); ok('a box picks several, and they move together', near(Number(s.split(',')[1]), 1.5, 0.05) && near(Number(s.split(',')[2]), 3.5, 0.05), s); await cmd('edit.undo');
  await drag(xa, y - 5, xb, y + 5); await cmd('keyframe-rows.ease'); s = (await keys()).map((e) => e[2]).join(); ok('eased together', s === 'linear,ease,ease', s);
  await click(x, y); await click(x, y, { button: 'right', buttons: 2 }); s = await flyout(); ok('right-click has the eases and an edit', /✓ Easy Ease/.test(s) && /Hold/.test(s) && /Edit Value/.test(s) && /Delete/.test(s), s); await shut();
  await click(x, y); await cmd('edit.copy'); await js(`app.setTime(${2 * T})`); await cmd('edit.paste'); s = await times(); ok('copied to the playhead', s === '0,1,2,3', s); await cmd('edit.undo');
  await click(x, y); await cmd('edit.copy'); await js(`(await app.load('editor')).select(['c2']); app.setTime(${6 * T})`); await cmd('edit.paste'); s = await js(`return (await app.load('model')).findClip(app.ed.project,'c2').clip.opacity.k?.map(e=>e[0]/${T}).join()`); ok('and onto another clip', s === '1', s); await cmd('edit.undo');
  await js("(await app.load('editor')).select(['c1'])"); await frames();
  [x, y] = await line(1); await twice(x, y); s = await js("const f=document.activeElement; return [f.getAttribute('aria-label'), app.ed.t]"); ok('a double-click on one goes to its value', s[0] === 'Opacity' && s[1] === T, s);
  await js("const f=document.activeElement; f.value='33'; f.dispatchEvent(new Event('change',{bubbles:true})); f.blur()"); s = (await keys())[1][1]; ok('which is typed', s === 33, s);
  await click(x, y); await js("(await app.load('editor')).select(['c2'])"); await wait(80); await cmd('edit.delete'); s = [await times(), await js("return !!(await app.load('model')).findClip(app.ed.project,'c2')")]; ok('another clip picked, Delete is that clip\'s', s[0] === '0,1,3' && !s[1], s); await cmd('edit.undo');
  await js("(await app.load('editor')).select(['c1'])"); await frames();
  await js("const M=await app.load('model'); M.findClip(app.ed.project,'c1').track.locked=true; app.changed('doc')"); [x, y] = await line(1); [x2] = await line(2); await drag(x, y, x2); s = await times(); ok('a locked track keeps its keyframes', s === '0,1,3', s); await js("(await app.load('model')).findClip(app.ed.project,'c1').track.locked=false; app.changed('doc')");
  const eff = await js("const b=[...document.querySelectorAll('.kr-heads .kr-on')][0]; b.click(); await new Promise(r=>setTimeout(r,80)); return (await app.load('model')).findClip(app.ed.project,'c1').clip.effects[0].on"); ok('an effect is switched off from its row', eff === false, eff);
  await js("[...document.querySelectorAll('.kr-heads .kr-name')][0].click()"); await wait(120); s = await names(); ok('and opened to its settings', s.length > 12 && s.indexOf('Transform') > 2, s);
  await js("await (await app.load('reload')).reloadKeepingWork()").catch(() => {}); for (let i = 0; i < 100; i++) { await wait(150); if (await js("return !!document.querySelector('.kr-heads .kr-name')").catch(() => false)) break; }
  s = await names().catch(() => null); ok('still open after a reload', s?.length > 12, s);
  await js("(await app.load('editor')).select(['c1'])"); await cmd('keyframe-rows.show'); await frames(); s = await tall(); ok('U closes it', s[0] === s[1], s);
  const all = () => js("const b = document.querySelector('.tl-more [data-id$=\":all\"]'); b.click(); await new Promise((r) => setTimeout(r, 120)); return [document.querySelectorAll('.kr-heads').length, document.querySelector('.tl-more [data-id$=\":all\"]').title, document.querySelector('.tl-bar').scrollWidth <= document.querySelector('.tl-bar').clientWidth]"), full = await js('return app.ed.project.tracks.filter((t) => t.clips.length).length');
  s = await all(); ok('all the effects at once, by the button on top', s[0] === full && /^Collapse All/.test(s[1]) && s[2], [s, full]); s = await all(); ok('and away again', s[0] === 0 && /^Expand All/.test(s[1]), s);
  void near;
});
