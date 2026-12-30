// The picture itself, in the app: opening media, dropping it on the comp, the
// right-click menu, fitting to the comp, and effects showing their settings.
import path from 'node:path';
import { dir, ff, T, start, js, ok, wait, run } from './copy.mjs';

ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=6', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', 'wide.mp4');
ff('-f', 'lavfi', '-i', 'color=c=red:s=400x200', '-frames:v', '1', 'small.png');
// Thin bars as bright as the green behind them, and a soft-edged picture.
ff('-f', 'lavfi', '-i', 'color=c=0x20963c:s=640x360:r=25:d=2', '-f', 'lavfi', '-i', 'testsrc2=s=200x200:r=25:d=2', '-filter_complex', "[0]drawbox=x=20:w=8:h=360:y=0:color=0xbe5a28:t=fill,drawbox=x=60:w=8:h=360:y=0:color=0xbe5a28:t=fill[b];[1]hue=h=20:s=0.6[a];[b][a]overlay=x='300+40*t':y=80,noise=alls=25:allf=t", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '34', '-pix_fmt', 'yuv420p', 'green.mp4');
const file = (f) => JSON.stringify(path.join(dir, f)), clips = "app.ed.project.tracks.flatMap(t=>t.clips.map(c=>({...c,track:t.name})))";
const rows = () => js("return [...document.querySelectorAll('.flyout.menu')].at(-1)?.innerText.split('\\n').filter(x=>x!=='▸')");
// A drop at a place on the comp, as dragging media from the Assets panel makes it.
const drop = (type, data, x, y) => js(`const s=await app.load('stage'),el=document.getElementById('stage'),r=el.getBoundingClientRect(),[a,b]=s.toScreen(${x},${y}),d=new DataTransfer(); d.setData('${type}',${data}); const o={dataTransfer:d,clientX:r.left+a,clientY:r.top+b,bubbles:true,cancelable:true}; const took=!el.dispatchEvent(new DragEvent('dragover',o)); el.dispatchEvent(new DragEvent('drop',o)); await new Promise(r=>setTimeout(r,300)); return took`);
const right = (x, y) => js(`const s=await app.load('stage'),el=document.getElementById('stage'),r=el.getBoundingClientRect(),[a,b]=s.toScreen(${x},${y}); el.dispatchEvent(new MouseEvent('contextmenu',{clientX:r.left+a,clientY:r.top+b,bubbles:true,cancelable:true}))`);
const pick = (text) => js(`[...document.querySelectorAll('.flyout.menu .flyout-row')].find(b=>b.querySelector('span').textContent===${JSON.stringify(text)}).click(); await new Promise(r=>setTimeout(r,250))`);
run(async () => {
  // Started with a video, as Open With does: it goes in the project's media.
  await start(path.join(dir, 'wide.mp4'));
  await wait(1200);
  ok('a video opened lands in the project', (await js('return app.ed.project.media.map(m=>m.name)'))?.[0] === 'wide.mp4', await js('return app.ed.project.media.map(m=>m.name)'));
  ok('and only there', (await js(`return ${clips}.length`)) === 0);
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant([${file('small.png')},${file('green.mp4')}]))`);
  const id = (n) => js(`return JSON.stringify([app.ed.project.media.find(m=>m.name==='${n}').id])`);

  ok('the comp takes media', await drop('application/x-media', JSON.stringify(await id('wide.mp4')), 300, 200));
  let c = await js(`return ${clips}`); ok('the first fills the comp', c.length === 1 && c[0].x === 0 && c[0].y === 0, c);
  await js(`(await app.load('editor')).setTime(${2 * T})`);
  await drop('application/x-media', JSON.stringify(await id('small.png')), 320, 180);
  c = await js(`return ${clips}`);
  const small = c.find((x) => x.name === 'small'), wide = c.find((x) => x.name === 'wide');
  ok('at the playhead, where it was dropped', small?.at === 2 * T && Math.abs(small.x + 320) < 3 && Math.abs(small.y + 180) < 3, [small, await js('return app.ed.project.size')]);
  ok('in front, leaving what was there whole', small?.track !== wide.track && wide.length === 6 * T && c.length === 2, c);

  await right(320, 180); let r = await rows();
  ok('right-click has the lot', ['Transform', 'Blending Mode', 'Effects & Presets', 'Cut', 'Delete'].every((x) => r?.includes(x)), r);
  await pick('Transform'); r = await rows();
  ok('and the fits', ['Fit to Comp', 'Fit to Comp Width', 'Fit to Comp Height', 'Fit Inside Comp', 'Fill Comp', 'Centre in Comp', 'Reset'].every((x) => r?.includes(x)), r);
  const got = (k) => js(`const c=${clips}.find(x=>x.name==='small'); return [c.scaleX,c.scaleY,c.x,c.y].map(v=>Math.round(v))`);
  await pick('Fit to Comp Width'); let g = await got(); ok('width', String(g) === '320,320,0,0', g);
  for (const [cmd, want] of [['fit-height', '360,360,0,0'], ['stretch', '320,360,0,0'], ['fit', '320,320,0,0'], ['fill', '360,360,0,0']]) { await js(`await app.run('transform.${cmd}')`); g = await got(); ok(cmd, String(g) === want, g); }
  await js("await app.run('edit.undo')"); g = await got(); ok('one undo each', String(g) === '320,320,0,0', g);

  // ---------- effects ----------
  const bare = await js("const r=await app.load('registry'); return [...r.effects.entries(),...r.audioEffects.entries()].filter(([,d])=>!Object.keys(d.params||{}).length).map(([k])=>k)");
  ok('every effect has settings', !bare.length, bare);
  await js(`const e=await app.load('editor'),M=await app.load('model'); const med=structuredClone(app.ed.project.media),p=M.newProject(); p.media=med; p.next=200; e.openProject(p); (await app.load('apply')).addMedia([app.ed.project.media.find(m=>m.name==='green.mp4')]); e.setTime(${T}); await new Promise(r=>setTimeout(r,600))`);
  // ---------- Properties: only what is applied ----------
  const secs = () => js("return [...document.querySelectorAll('#properties .psec')].filter((x)=>!x.hidden&&x.querySelector('h3')).map((x)=>x.querySelector('h3').firstChild.textContent).join()");
  const one = (code) => js(`const e=await app.load('editor'), c=app.ed.project.tracks.flatMap(t=>t.clips)[0]; ${code}; e.changed('doc'); await new Promise(r=>setTimeout(r,120))`);
  const menu = async (label, group = 'properties') => { await js(`document.querySelector('.pgroup[data-group=${group}] .pgroup-head button').click()`); const list = await js("return [...document.querySelectorAll('.flyout.menu .flyout-row span')].map((x)=>x.textContent)"); await js(`[...document.querySelectorAll('.flyout.menu .flyout-row')].find((x)=>x.querySelector('span').textContent==='${label}')?.click(); await new Promise(r=>setTimeout(r,120))`); return list; };
  ok('a clip with nothing on it shows nothing', (await secs()) === '', await secs());
  ok('Effects and Properties, by name', (await js("return [...document.querySelectorAll('#properties .pgroup')].filter((x)=>!x.hidden).map((x)=>x.querySelector('h3').textContent).join()")) === 'Effects,Properties,Transitions');
  ok('no empty strip under Effects', await js("const g=document.querySelector('.pgroup[data-group=effects]'); return [...g.querySelectorAll('.psec')].every((x)=>x.hidden)"));
  let list = await menu('Blur & Sharpen', 'effects'); ok('Effects offers only effects', ['Keying', 'Blur & Sharpen'].every((x) => list.includes(x)) && !list.includes('Transitions') && !list.includes('Transform'), list);
  await js("for (const m of document.querySelectorAll('.flyout.menu')) m.remove()");
  list = await menu('End', 'transitions'); ok('Transitions offers the start and the end', list.join() === 'Start,End', list);
  const trans = () => js("const g=document.querySelector('.pgroup[data-group=transitions]'); return [...g.querySelectorAll('.fx-name')].filter((x)=>x.offsetParent).map((x)=>x.textContent).join()"), sides = () => js("const c=app.ed.project.tracks.flatMap(t=>t.clips)[0]; return [c.transIn?.kind, c.transOut?.kind].join()");
  await js("[...document.querySelectorAll('.flyout.menu.sub .flyout-row')].find((x)=>x.innerText.trim()==='Cross Dissolve').click(); await new Promise(r=>setTimeout(r,120))"); ok('one goes on that end, and only it shows', (await trans()) === 'End: Cross Dissolve' && (await sides()) === ',cross-dissolve', [await trans(), await sides()]);
  await js("await app.run('edit.undo'); await new Promise(r=>setTimeout(r,120))"); ok('and undo takes it off', (await trans()) === '' && (await sides()) === ',', [await trans(), await sides()]);
  list = await menu('Transform'); ok('Properties offers what the clip is', ['Transform', 'Speed', 'Masks', 'Tracking'].every((x) => list.includes(x)), list); ok('and puts it there', (await secs()) === 'Transform', await secs());
  await one('c.opacity=40'); await one('c.opacity=100'); ok('back at its start, it stays while you work', (await secs()) === 'Transform');
  await one("const all=[...app.ed.sel]; e.select([]); await new Promise(r=>setTimeout(r,150)); e.select(all)"); ok('and is gone the next time the clip is picked', (await secs()) === '', await secs());
  await one('c.speed=2; c.opacity=40'); ok('what is changed shows by itself', (await secs()) === 'Transform,Speed', await secs());
  await js("[...document.querySelectorAll('#properties .psec')].find((x)=>!x.hidden&&/^Transform/.test(x.innerText)).querySelector('.psec-off').click(); await new Promise(r=>setTimeout(r,120))"); ok('its × takes it off', (await secs()) === 'Speed' && (await js("return app.ed.project.tracks.flatMap(t=>t.clips)[0].opacity")) === 100, await secs());
  await js("await app.run('edit.undo')"); ok('and undo puts it back', (await secs()) === 'Transform,Speed' && (await js("return app.ed.project.tracks.flatMap(t=>t.clips)[0].opacity")) === 40, await secs());
  await one('c.speed=1; c.opacity=100; const all=[...app.ed.sel]; e.select([]); await new Promise(r=>setTimeout(r,150)); e.select(all)');
  // ---------- Effects & Presets is in the menu bar ----------
  const top = await js("const t=(await app.load('menus')).menuTree(), p=(l)=>(l||'').replace(/&(&?)/g,'$1'), m=t.find((x)=>p(x.label)==='Effects & Presets'); return { tops: t.map((x)=>p(x.label)), items: m.submenu.map((x)=>p(x.label)), trans: m.submenu.find((x)=>x.label==='Transitions')?.submenu.length }");
  ok('Effects & Presets is in the menu bar, once', top.tops.filter((x) => /^Effect/.test(x)).length === 1 && top.items[0] === 'Search…' && top.items.includes('Keying') && top.trans >= 3, top);
  await js("await app.run('transition.wipe'); await new Promise(r=>setTimeout(r,120))"); ok('a transition goes on from there', (await sides()).includes('wipe'), await sides()); await js("await app.run('edit.undo')");
  await js("await app.run('effects.search'); await new Promise(r=>setTimeout(r,300))");
  ok('and its list opens to search and drag from', await js("const p=document.querySelector('.dock-panel[data-panel=effects]'), i=p.querySelector('.fx-item[data-kind=blur], .fx-item'), d=new DataTransfer(); i.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:d})); return document.activeElement===p.querySelector('input') && d.getData('application/x-effect')===i.dataset.kind && i.offsetHeight>0"));
  await js("(await app.load('dock')).closePanel('effects')");
  const seen = (n) => js(`const f=[...document.querySelectorAll('#properties .fx')].find(x=>x.innerText.includes('${n}')); if(!f) return null; const b=document.getElementById('properties').getBoundingClientRect(),q=f.querySelectorAll('.ctl'),a=q[0].getBoundingClientRect(),z=[...q].filter(x=>{const r=x.getBoundingClientRect();return r.height&&r.top>=b.top-1&&r.bottom<=b.bottom+1}).length; return {rows:[...q].filter(x=>!x.hidden).length,shown:z}`);
  await js("(await app.load('dock')).setPropertiesShown(false); await app.run('effect.chroma-key'); await new Promise(r=>setTimeout(r,600))");
  let s = await seen('Chroma Key'); ok('the settings come into sight, Properties closed or not', s?.rows > 9 && s.shown === s.rows, s);
  const frame = "const st=await app.load('stage'),R=await app.load('render'),W=app.ed.project.size[0],H=app.ed.project.size[1],c=new OffscreenCanvas(W,H),g=c.getContext('2d',{willReadFrequently:true}); R.drawFrame(g,app.ed.project,app.ed.t,await R.collect(app.ed.project,app.ed.t,st.pictures)); const d=g.getImageData(0,0,W,H).data, px=(x,y)=>[...d.slice((y*W+x)*4,(y*W+x)*4+3)];";
  // ---------- its backdrop: in the preview, never in an export ----------
  const looks = () => js(`await new Promise((r)=>setTimeout(r,500)); ${frame} const st2=document.createElement('canvas'), P=[...document.querySelectorAll('#stage canvas')][0]; st2.width=W; st2.height=H; const q=st2.getContext('2d'); q.drawImage(P,0,0,W,H); const s=q.getImageData(0,0,W,H).data, n=(a)=>{const m=new Set(); for(let i=0;i<a.length;i+=4*37) m.add((a[i]>>5)+','+(a[i+1]>>5)+','+(a[i+2]>>5)); return m;}; let pink=0,out=0; for(let i=0;i<s.length;i+=4){ if(s[i]>200&&s[i+1]<70&&s[i+2]>120&&s[i+2]<190) pink++; if(d[i]>200&&d[i+1]<70&&d[i+2]>120&&d[i+2]<190) out++; } const f=await (await app.load('render')).frameCanvas(app.ed.project,app.ed.t,st.pictures,{clear:true}), a=f.getContext('2d').getImageData(0,0,W,H).data; let clear=0; for(let i=3;i<a.length;i+=4) if(a[i]<10) clear++; return { pink: pink/W/H, out, clear: clear/W/H }`);
  const key = (k, v) => js(`const e=await app.load('editor'); app.ed.project.tracks.flatMap(t=>t.clips)[0].effects[0].params.${k}=${JSON.stringify(v)}; e.changed('doc')`);
  const none = await looks(); ok('no pattern to begin with, nor its settings', Math.abs(none.pink - none.out / 230400) < 0.002 && !(await js("return [...document.querySelectorAll('#properties .ctl')].some((x)=>!x.hidden&&x.innerText.includes('Pattern'))")), none);
  for (const [v, least] of [['checks', 0.1], ['stripes', 0.1], ['dots', 0.02]]) { await key('view', v); const l = await looks(); ok(`${v} show through the key`, l.pink - none.pink > least, l); ok(`${v} are not in what is exported`, l.out === none.out && l.clear === none.clear && l.clear > 0.3, [l, none]); }
  const rowOf = (n) => `[...document.querySelectorAll('#properties .ctl')].find((x)=>!x.hidden&&x.innerText.includes('${n}'))`;
  await js(`const f=${rowOf('Pattern Colours')}.querySelectorAll('input')[2]; f.value='#00ffff'; f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change'))`); let l = await looks(); ok('its colours can be changed', Math.abs(l.pink - none.pink) < 0.002 && (await js("return app.ed.project.tracks.flatMap(t=>t.clips)[0].effects[0].params.colours.join()")) === '#ffffff,#262626,#00ffff', l);
  await js("await app.run('edit.undo')"); l = await looks(); ok('and undone', l.pink - none.pink > 0.02, l); await key('view', 'result');
  const bar = () => js(`${frame} return px(24,180)`), was = await bar();
  await js("await app.run('effect.key-cleaner'); await new Promise(r=>setTimeout(r,600))");
  s = await seen('Key Cleaner'); ok("so do the next one's", s?.rows > 5 && s.shown === s.rows, s);
  const now = await bar(); ok('Key Cleaner leaves the colour of thin things alone', was[0] > 120 && Math.abs(now[0] - now[1] - (was[0] - was[1])) < 25, [was, now]);
  const diff = (k, v) => js(`const e=await app.load('editor'),fx=${clips}[0].effects[1]; void fx; const c=app.ed.project.tracks.flatMap(t=>t.clips)[0].effects[1]; const before=await (async()=>{${frame} return d.slice()})(); const old=c.params.${k}; c.params.${k}=${JSON.stringify(v)}; e.changed('doc'); await new Promise(r=>setTimeout(r,300)); const after=await (async()=>{${frame} return d.slice()})(); c.params.${k}=old; e.changed('doc'); let n=0; for(let i=0;i<after.length;i++) if(Math.abs(after[i]-before[i])>4) n++; return n`);
  for (const [k, v] of [['view', 'matte'], ['radius', 20], ['contrast', 100], ['strength', 0]]) { const n = await diff(k, v); ok(`Key Cleaner's ${k} does something`, n > 50, n); }
  await js(`const e=await app.load('editor'),c=app.ed.project.tracks.flatMap(t=>t.clips)[0]; c.effects=[]; e.changed('doc'); await app.run('effect.key-cleaner'); await new Promise(r=>setTimeout(r,200))`);
  ok('and says when there is no key to clean', /Chroma Key/.test(await js("return document.getElementById('status-msg').textContent")), await js("return document.getElementById('status-msg').textContent"));
});
