// Clip Speed, Loudness Match and Auto-Duck, in the app itself, on sounds it makes.
import fs from 'node:fs';
import path from 'node:path';
import { dir, ff, T, start, js, ok, near, wait, press, until, run } from './copy.mjs';

// A quiet voice (bursts at 1-3 s, 3.5-4 s and 7-8 s of 10), a loud one, a peaky one, and music.
ff('-f', 'lavfi', '-i', "aevalsrc='0.05*sin(2*PI*300*t)*(between(t,1,3)+between(t,3.5,4)+between(t,7,8))':s=48000:d=10", 'voice.wav');
ff('-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*500*t)':s=48000:d=5", 'loud.wav');
ff('-f', 'lavfi', '-i', "aevalsrc='0.04*sin(2*PI*500*t)+0.5*sin(2*PI*900*t)*lt(mod(t,1),0.01)':s=48000:d=5", 'peaky.wav');
ff('-f', 'lavfi', '-i', 'sine=f=220:d=12', '-af', 'volume=6dB', 'music.wav');
ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=8', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', 'bars.mp4');
const lufs = (f) => Number(/I:\s+(-?[\d.]+) LUFS/.exec(ff('-i', f, '-af', 'ebur128', '-f', 'null', '-').split('Summary').at(-1))[1]);
run(async () => {
  await start();
  ok('the four start', !(await js("return app.status().filter((s)=>s.status!=='active').length")), await js('return app.status().filter((s)=>s.status!=="active")'));
  const files = JSON.stringify(['voice.wav', 'loud.wav', 'peaky.wav', 'music.wav', 'bars.mp4'].map((f) => path.join(dir, f)));
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant(${files}))`);
  const fresh = (list) => js(`const M=await app.load('model'),e=await app.load('editor'); const med=structuredClone(app.ed.project.media), p=M.newProject(); p.media=med; p.next=200; e.openProject(p); await new Promise(r=>setTimeout(r,20)); const by=Object.fromEntries(med.map(m=>[m.name,m])); for (const [t,f,at,len] of ${JSON.stringify(list)}) { while(!p.tracks.some(x=>x.name===t)) M.addTrack(p,t[0]==='V'?'picture':'sound'); const c=M.newClip({id:M.nextId(p,'c'),kind:by[f].kind,name:f,media:by[f].id,at:at*${T},length:len*${T}}); M.placeClip(p,p.tracks.find(x=>x.name===t),c); } app.changed('doc'); await new Promise(r=>setTimeout(r,60)); return p.tracks.flatMap(t=>t.clips.map(c=>c.id))`);
  const C = (i, t = 'A1') => `app.ed.project.tracks.find(x=>x.name==='${t}').clips[${i}]`;
  const pick = (...c) => js(`(await app.load('editor')).select([${c.join(',')}].map(c=>c.id)); await new Promise(r=>setTimeout(r,80))`);

  // ---------- Clip Speed ----------
  await fresh([['V1', 'bars.mp4', 0, 4], ['V1', 'bars.mp4', 4, 2]]);
  await js(`${C(0, 'V1')}.x={k:[[0,0,'linear'],[${4 * T},100,'linear']]}`); await pick(C(0, 'V1'));
  const spans = () => js(`return app.ed.project.tracks.find(x=>x.name==='V1').clips.map(c=>[c.at/${T},c.length/${T},c.speed].map(v=>+v.toFixed(3)))`);
  const field = (label, v) => js(`const P=await app.load('properties'); for (const id of ['clip-speed','audio']) P.showSection(id); const row=[...document.querySelectorAll('#properties .ctl')].find(r=>r.querySelector('.ctl-name')?.textContent==='${label}'&&r.offsetParent); const f=row.querySelector('input'); ${v === undefined ? 'return f.type==="checkbox"?f.checked:f.value' : typeof v === 'boolean' ? 'f.click()' : `f.value='${v}'; f.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,60)); return f.value`}`);
  await field('Speed', 200); let s = await spans(); ok('twice as fast is half as long, the rest follows', s[0][1] === 2 && s[0][2] === 2 && s[1][0] === 2, s);
  let k = await js(`return ${C(0, 'V1')}.x.k[1][0]/${T}`); ok('keyframes stretch with it', k === 2, k);
  await field('Speed', 100); s = await spans(); ok('and back again', s[0][1] === 4 && s[1][0] === 4, s);
  for (const v of [97, 93, 88, 71, 63, 100]) await field('Speed', v);
  s = await spans(); ok('many steps lose nothing', s[0][1] === 4 && s[1][0] === 4, s);
  await field('Ripple', false); await field('Speed', 50); s = await spans(); ok('without ripple it stops at the next clip', s[0][1] === 4 && s[0][2] === 0.5 && s[1][0] === 4, s);
  await js("await app.run('edit.undo')"); s = await spans(); ok('one undo', s[0][2] === 1, s);
  js("app.run('clip.speed')"); await wait(200); ok('the dialog keeps the choice', (await js("return document.querySelectorAll('dialog[open] input')[1].checked")) === false); await js("const i=document.querySelectorAll('dialog[open] input'); i[0].value='150'; i[1].checked=true"); await press('OK'); s = await spans(); ok('by the dialog', near(s[0][1], 2.667, 0.02) && s[0][2] === 1.5 && near(s[1][0], s[0][1], 0.001), s);
  s = await js(`const t=await app.load('claude-tools'); await t.runTool('edit_clips',{actions:[{do:'set',id:${C(0, 'V1')}.id,speed:0.5}]}); const c=app.ed.project.tracks.find(x=>x.name==='V1').clips; return c[0].at+c[0].length<=c[1].at`); ok('an agent leaves no overlap', s, s);

  // ---------- Loudness Match ----------
  await fresh([['A1', 'voice.wav', 0, 10], ['A1', 'loud.wav', 10, 5], ['A1', 'peaky.wav', 15, 5]]);
  await pick(C(0), C(1), C(2)); js("app.run('clip.match-loudness')"); await wait(200); await press('OK'); await until("return document.getElementById('loading').hidden && !!document.getElementById('status-msg').textContent"); await wait(100);
  ok('says what it did', (await js("return document.getElementById('status-msg').textContent")) === '3 clips set to -14 LUFS', await js("return document.getElementById('status-msg').textContent"));
  const wavs = async () => { const out = []; for (const i of [0, 1, 2]) out.push(await js(`const {Mix}=await app.load('mixer'); const c=${C(i)}, a=Math.round(c.at/${T}*48000), n=Math.round(c.length/${T}*48000), [L,R]=await new Mix(app.ed.project).take(a,n); let top=0; const v=new Int16Array(n*2); for(let q=0;q<n;q++){top=Math.max(top,Math.abs(L[q]));v[q*2]=Math.max(-1,Math.min(1,L[q]))*32767;v[q*2+1]=Math.max(-1,Math.min(1,R[q]))*32767} const b=new Uint8Array(v.buffer); let t=''; for(let q=0;q<b.length;q+=8192)t+=String.fromCharCode(...b.subarray(q,q+8192)); return [btoa(t),20*Math.log10(top)]`)); return out.map(([d, top], i) => { fs.writeFileSync(path.join(dir, `m${i}.raw`), Buffer.from(d, 'base64')); ff('-f', 's16le', '-ar', '48000', '-ac', '2', '-i', `m${i}.raw`, `m${i}.wav`); return [lufs(`m${i}.wav`), +top.toFixed(1)]; }); };
  let m = await wavs(); console.log('     ffmpeg measures', JSON.stringify(m)); ok('ffmpeg agrees on the first two', near(m[0][0], -14, 0.4) && near(m[1][0], -14, 0.4), m); ok('no peak over -1 dB', m.every((x) => x[1] <= -0.7), m);
  await js("await app.run('edit.undo')"); ok('one undo', await js(`return [0,1,2].every(i=>app.ed.project.tracks.find(x=>x.name==='A1').clips[i].gain===1)`)); await js("await app.run('edit.redo')");
  const count = await js(`const t=await app.load('claude-tools'); const c=app.ed.project.tracks.find(x=>x.name==='A1').clips; await t.runTool('match_loudness',{clips:c.map(x=>x.id),target:-20}); return app.ed.project.tracks.find(x=>x.name==='A1').clips.map(x=>x.effects.length)`); m = await wavs(); ok('again, to another target, without piling up limiters', near(m[0][0], -20, 0.4) && near(m[1][0], -20, 0.4) && count.every((x) => x <= 1), [m, count]);

  // ---------- Auto-Duck ----------
  await fresh([['A1', 'voice.wav', 0, 10], ['A2', 'music.wav', 0, 12]]);
  await js(`${C(0, 'A2')}.gain=0.5`); await pick(C(0, 'A2')); js("app.run('clip.auto-duck')"); await wait(200); await press('OK'); await until(`return !!${C(0, 'A2')}.ext.duck`);
  const g = (t) => js(`return (await app.load('model')).valueAt(${C(0, 'A2')}.gain, ${Math.round(t * T)})`), low = 0.5 * 10 ** (-12 / 20);
  const at = []; for (const t of [0.5, 1.1, 2, 3.25, 3.9, 5.5, 7.5, 9]) at.push(+(await g(t)).toFixed(3));
  ok('down under the voice, up in the gaps', [0, 5, 7].every((i) => near(at[i], 0.5, 0.002)) && [1, 2, 3, 4, 6].every((i) => near(at[i], low, 0.002)), at);
  const first = await js(`return JSON.stringify(${C(0, 'A2')}.gain)`); await js(`const t=await app.load('claude-tools'); const r=await t.runTool('duck_sound',{clips:[${C(0, 'A2')}.id]}); return r.content[0].text`); ok('again, no lower', (await js(`return JSON.stringify(${C(0, 'A2')}.gain)`)) === first);
  await js("await app.run('clip.remove-duck')"); ok('taken off, the level is back', (await js(`return ${C(0, 'A2')}.gain`)) === 0.5, await js(`return ${C(0, 'A2')}.gain`));
});
