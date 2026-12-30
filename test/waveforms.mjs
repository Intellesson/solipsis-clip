// Waveforms: drawn while a long file is still being read, none lost when many
// small pictures are wanted too, in a pre-comp, and as a row beside Level and Pan.
import fs from 'node:fs';
import path from 'node:path';
import { dir, ff, T, start, js, ok, wait, run } from './copy.mjs';

// Ten minutes, quiet as speech is.
ff('-f', 'lavfi', '-i', 'testsrc2=s=64x36:r=5:d=600', '-f', 'lavfi', '-i', 'sine=f=300:d=600:r=48000', '-af', 'volume=0.5', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'long.mp4');
run(async () => {
  await start();
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant(${JSON.stringify([path.join(dir, 'long.mp4')])}))`);
  const read = () => js("const p=(await app.load('media')).peaksOf(app.ed.project.media[0]); let n=0; for(let i=0;i<p.asked.length;i++) if(p.data.subarray(i*100,i*100+100).some(v=>v>0)) n++; return n");
  // Bright pixels in the foot of the clip, where its sound is drawn.
  const lit = (id, up) => js(`const X=await import('/ext/timeline/index.js'),c=X.hold(),d=devicePixelRatio,r=X.rows().find(r=>r.track.clips.some(c=>c.id==='${id}')); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); const x=Math.max(2,X.xOf(0)+2),y=(r.y+${up}),i=c.getContext('2d').getImageData(x*d,y*d,300*d,2*d).data; let n=0; for(let k=0;k<i.length;k+=4) if(i[k]>170&&i[k+1]>170&&i[k+2]>170) n++; return n/(i.length/4)`);
  await js(`const M=await app.load('model'),e=await app.load('editor'),med=structuredClone(app.ed.project.media),p=M.newProject(); p.media=med; p.next=50; p.tracks.find(x=>x.kind==='picture').clips.push(M.newClip({id:'c1',kind:'video',name:'long',media:med[0].id,at:0,length:600*${T}})); e.openProject(p); e.select(['c1']);
    const A=await app.load('media'); for(let i=0;i<230;i++) A.thumb(med[0],i*3)`);
  let n = 0, part = false;
  for (let i = 0; i < 150 && n < 600; i++) { await wait(200); n = await read(); if (n > 5 && n < 500 && !part) part = (await lit('c1', 50)) > 0.02; }
  ok('it shows while the file is being read', part);
  ok('every second of it is read', n >= 599, n);
  let s = await lit('c1', 50); ok('and drawn on the clip, quiet as it is', s > 0.9, s);

  await js("(await app.load('commands')).run('keyframe-rows.show'); await new Promise(r=>setTimeout(r,200)); [...document.querySelectorAll('.kr-name')].find(b=>b.innerText.trim()==='Sound').click(); await new Promise(r=>setTimeout(r,200))");
  s = await js("const h=[...document.querySelectorAll('.kr-heads > div')],i=h.findIndex(x=>x.innerText.trim()==='Waveform'); return [h[i-2]?.innerText.trim().split('\\n')[0], h[i-1]?.innerText.trim(), h[i]?.offsetHeight===2*h[i-1]?.offsetHeight]"); ok('a Waveform row beside Level and Pan', /^Level/.test(s[0]) && /^Pan/.test(s[1]) && s[2], s);
  s = await js(`const X=await import('/ext/timeline/index.js'),c=X.hold(),d=devicePixelRatio,w=[...document.querySelectorAll('.kr-heads > div')].find(x=>x.innerText.trim()==='Waveform'); X.scrollBy(0,2000); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); const b=w.getBoundingClientRect(),q=c.getBoundingClientRect(),i=c.getContext('2d').getImageData((X.xOf(0)+10)*d,(b.top-q.top+b.height/2-3)*d,200*d,2*d).data; const e=document.createElement('canvas').getContext('2d'); e.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent'); e.fillRect(0,0,1,1); const a=e.getImageData(0,0,1,1).data; let n=0; for(let k=0;k<i.length;k+=4) if(Math.abs(i[k]-a[0])+Math.abs(i[k+1]-a[1])+Math.abs(i[k+2]-a[2])<24) n++; return n/(i.length/4)`); ok('with the sound in it', s > 0.9, s);
  if (process.env.SHOT) { const { WebSocket: W } = globalThis, pg = (await (await fetch(`http://127.0.0.1:${process.env.PORT_FOR_TEST || 9779}/json`)).json()).find((x) => x.url.startsWith('app:')), ws = new W(pg.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } })); const m = await new Promise((r) => { ws.onmessage = (e) => r(JSON.parse(e.data)); }); fs.writeFileSync(process.env.SHOT, Buffer.from(m.result.data, 'base64')); }

  // A pre-comp, at double speed and started 10 s in: what is inside it, at the right seconds.
  s = await js(`const M=await app.load('model'),{soundIn}=await import('/ext/timeline/sound.js'),p=app.ed.project,x=M.newClip({id:'i1',kind:'video',media:p.media[0].id,at:4*${T},length:100*${T},in:7*${T}}),q=M.newClip({id:'pc',kind:'precomp',at:20*${T},length:30*${T},in:10*${T},speed:2}); q.comp={size:p.size,markers:[],tracks:[{id:'z',kind:'picture',clips:[x]}]}; const r=soundIn(p,q); q.comp.tracks[0].muted=true; return [r.length,r[0].from,r[0].to,r[0].start,r[0].speed,soundIn(p,q).length]`);
  ok('a pre-comp has the sound of what is in it', JSON.stringify(s) === '[1,20,50,13,2,0]', s);
});
