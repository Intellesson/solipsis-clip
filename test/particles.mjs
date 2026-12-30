// Particles: every ready-made system draws, a frame is the same however it is
// come to, the emitter drags, and the setting rows for gradients and curves work.
import { start, js, ok, run, wait } from './copy.mjs';

await run(async () => {
  await start();
  const r = await js(`const m=await import('/ext/particles/index.js'),{PRESETS}=await import('/ext/particles/presets.js'),{ALL}=await import('/ext/particles/params.js');
    const shot=(d,t)=>{const c=new OffscreenCanvas(480,270),x=c.getContext('2d');x.scale(.25,.25);m.render(x,d,t,10,[1920,1080],null);return x.getImageData(0,0,480,270).data}, bad=[]; const sum=(a)=>{let s=0;for(let i=3;i<a.length;i+=4)s+=a[i];return s};
    for(const [,name,d,t] of PRESETS){ for(const k of Object.keys(d)) if(!ALL.has(k)) bad.push(name+' has no setting '+k); const a=shot(d,t); shot(d,t+1.3); shot(d,0); const b=shot(d,t); if(!sum(a)) bad.push(name+' draws nothing'); if(a.some((v,i)=>v!==b[i])) bad.push(name+' differs the second time'); }
    return {n:PRESETS.length,bad}`);
  ok(`${r?.n} systems draw the same each time`, r && !r.bad.length, r);
  const fit = await js("const {fitTo,DEFAULTS}=await import('/ext/particles/params.js'); const d=fitTo({...DEFAULTS,width:2300},[1080,1920]); return [d.x,d.y,d.size,d.width]");
  ok('a system is fitted to an upright frame', fit?.[0] === 540 && fit[1] === 960 && fit[2] === 40 && fit[3] > 1080 && fit[3] < 1400, fit);
  await js("(await app.load('apply')).addMade('particles',{},{name:'P'})"); await wait(200);
  const p = await js(`const s=await app.load('stage'), [x,y]=s.toScreen(960,540), st=document.getElementById('stage'), r=st.getBoundingClientRect(), W=app.ed.project.size, g=s.toScreen(app.ed.project.tracks.flatMap(t=>t.clips)[0].data.x,app.ed.project.tracks.flatMap(t=>t.clips)[0].data.y); st.setPointerCapture=()=>{}; const f=(n,X,Y)=>st.dispatchEvent(new PointerEvent(n,{clientX:r.left+X,clientY:r.top+Y,button:0,pointerId:1,bubbles:true})); f('pointerdown',...g); f('pointermove',g[0]+40,g[1]+20); f('pointerup',g[0]+40,g[1]+20); const c=app.ed.project.tracks.flatMap(t=>t.clips)[0]; return [c.data.x-960,c.data.y-540,c.x]`);
  ok('the emitter drags on the picture, not the clip', p && p[0] > 40 && p[1] > 20 && p[2] === 0, p);
  const u = await js("await app.run('edit.undo'); return app.ed.project.tracks.flatMap(t=>t.clips)[0].data.x"); ok('and undoes', u === 960, u);
  const ramp = await js(`document.querySelectorAll('.pt-head').forEach(h=>h.getAttribute('aria-expanded')==='false'&&h.click()); await new Promise(r=>setTimeout(r,200)); const f=[...document.querySelectorAll('.ramp:not(.curve) canvas')].find(c=>c.offsetParent), r=f.getBoundingClientRect(), box=f.parentElement; box.setPointerCapture=()=>{}; const ev=(n,o)=>f.dispatchEvent(new PointerEvent(n,{clientX:r.left+r.width/2,clientY:r.top+4,button:0,pointerId:1,bubbles:true,...o})); ev('pointerdown'); ev('pointermove',{clientX:r.left+r.width*.25}); ev('pointerup'); const d=app.ed.project.tracks.flatMap(t=>t.clips)[0].data; return d.colour`);
  ok('a stop is added to a gradient and dragged', ramp?.length === 3 && Math.abs(ramp[1][0] - 0.25) < 0.02, ramp);
  // Lightning.
  const l = await js(`const { bolt, flash } = await import('/ext/lightning/bolt.js'); const a = bolt([0, 0], [900, 0], { rough: 60, forks: 6, seed: 5 }), b = bolt([0, 0], [900, 0], { rough: 60, forks: 6, seed: 5 }), c = bolt([0, 0], [900, 0], { rough: 60, forks: 6, seed: 6 });
    return { same: JSON.stringify(a) === JSON.stringify(b), other: JSON.stringify(a) !== JSON.stringify(c), ends: [a[0].pts[0], a[0].pts.at(-1)], many: a[0].pts.length, forks: a.length - 1, straight: bolt([0, 0], [9, 9], { rough: 0, forks: 0 })[0].pts.length, first: flash(0, 1, 3), late: flash(0.95, 1, 3) };`);
  ok('lightning is the same each time, ends where it should, and forks', l.same && l.other && l.ends.join() === '0,0,900,0' && l.many > 60 && l.forks === 6 && l.straight === 2, l);
  ok('a strike flashes and is gone', l.first === 1 && l.late < 0.06, l);
});
