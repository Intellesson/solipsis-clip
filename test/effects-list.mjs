// Expand All and Collapse All: the kinds in Effects & Presets, and a clip's effects in Properties.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { dir, ff, T, start, js, ok, wait, run } from './copy.mjs';

ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=3', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', 'bars.mp4');
const press = (where, name) => js(`document.querySelector('${where} [aria-label="${name}"]').click(); await new Promise(r=>setTimeout(r,250))`);
run(async () => {
  await start(); await wait(600);
  await js("(await app.load('dock')).showPanel('effects'); await new Promise(r=>setTimeout(r,400))");
  const P = await js("const b=document.querySelector('.fx-list').parentElement; b.dataset.t='1'; return b.querySelectorAll('.fx-list details').length");
  const open = () => js("return document.querySelectorAll('.fx-list details[open]').length");
  ok('all open to begin with', P > 3 && await open() === P, P);
  await press('[data-t]', 'Collapse All'); ok('Collapse All', await open() === 0, await open());
  await js("const f=document.querySelector('[data-t] .search'); f.value='blur'; f.dispatchEvent(new Event('input'))");
  ok('a search still opens what it finds', await open() > 0 && await js("return [...document.querySelectorAll('[data-t] .fx-all')].every((b)=>b.disabled)"));
  await js("const f=document.querySelector('[data-t] .search'); f.value=''; f.dispatchEvent(new Event('input')); await new Promise(r=>setTimeout(r,200))"); ok('and they are away again after it', await open() === 0);
  await press('[data-t]', 'Expand All'); ok('Expand All', await open() === P);

  // On a clip.
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant(${JSON.stringify([path.join(dir, 'bars.mp4')])}))`);
  await js(`const M=await app.load('model'),e=await app.load('editor'); const med=structuredClone(app.ed.project.media),p=M.newProject(); p.media=med; p.next=50; p.tracks.filter(x=>x.kind==='picture').at(-1).clips.push(M.newClip({id:'c1',kind:'video',name:'a',media:med[0].id,at:0,length:2*${T}})); e.openProject(p); e.select(['c1'])`);
  await wait(500);
  const add = (k) => js(`(await app.load('apply')).addEffect('${k}'); await new Promise(r=>setTimeout(r,400)); return document.querySelectorAll('.fx').length`);
  const [one, two] = await js("return [...(await app.load('registry')).effects.entries()].filter(([, d]) => !d.needs && Object.keys(d.params || {}).length).slice(0, 2).map(([k]) => k)");
  ok('one effect has no buttons', await add(one) === 1 && await js("return !document.querySelector('.fx-bar')"));
  ok('two have', await add(two) === 2 && await js("return !!document.querySelector('.fx-bar')"));
  const rows = () => js("return [...document.querySelectorAll('.fx-rows')].filter((r)=>r.offsetHeight).length"), steps = await js('return JSON.stringify(app.ed.project)');
  await press('.fx-bar', 'Collapse All'); ok('Collapse All on the clip', await rows() === 0, await rows());
  await js("document.querySelector('.fx-name').click()"); ok('one still opens by itself', await rows() === 1);
  await press('.fx-bar', 'Expand All'); ok('Expand All on the clip', await rows() === 2, await rows());
  ok('nothing in the project changed', await js('return JSON.stringify(app.ed.project)') === steps);
  if (process.env.SHOT) { const pg = (await (await fetch(`http://127.0.0.1:${process.env.PORT_FOR_TEST || 9779}/json`)).json()).find((x) => x.url.startsWith('app:')), w = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r) => { w.onopen = r; }); const got = new Promise((r) => { w.onmessage = (e) => r(JSON.parse(e.data)); }); w.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } })); writeFileSync(process.env.SHOT, Buffer.from((await got).result.data, 'base64')); w.close(); }
});
