// Exports made in the export window while the user carries on: the page in front
// stays quick, what is done meanwhile isn't in the export, it says how long it has
// taken and has to go, it can be stopped, and closing the app can wait for it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { start, js, ok, run, wait, dir, ff, near, app, press, until, box } from './copy.mjs';

const seen = (f) => { const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', f], { encoding: 'utf8' }); try { return JSON.parse(r.stdout); } catch { return { streams: [], format: {} }; } };
const Q = "const q=(await import('/ext/export-queue/run.js')).queue, x=q.items.at(-1);";
const mp4 = (size) => js(`window.made=undefined; (await import('/ext/format-mp4/index.js')).save({codec:'h264',size:'${size}',quality:'0.1',sound:true}).then((f)=>{window.made=f},(e)=>{window.made='FAILED '+e.message})`);
await run(async () => {
  ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=16', '-f', 'lavfi', '-i', 'sine=440:d=16', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', 'a.mp4');
  await start();
  await js(`const m=await app.load('media'),{addMedia}=await app.load('apply'); app.ed.project.size=[1280,720]; app.ed.project.rate=[25,1]; app.ed.project.name='First'; const l=await m.importFiles(await bridge.media.grant([${JSON.stringify(path.join(dir, 'a.mp4'))}])); addMedia(l,0); app.changed('doc')`); await wait(500);

  await mp4('1');
  ok('the queue shows it going', await until(`${Q} return x?.state==='going' && x.progress>0.03 && document.querySelector('.xq-item.going')?.innerText`, 250), await js(`${Q} return [x?.state,x?.progress,window.made]`));
  ok('nothing covers the window', await js("return document.getElementById('loading').hidden && !(await app.load('loading')).busy()"));
  const said = await until(`${Q} return /so far, about \\d+:\\d\\d left/.test(x.text) ? x.text : ''`, 100);
  ok('it says how long it has taken and has to go', said, await js(`${Q} return x.text`)); console.log('     ', said);
  // The page in front, while the export goes on.
  const late = await js(`let worst=0,last=performance.now(); for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,10)); const t=performance.now(); worst=Math.max(worst,t-last-10); last=t} ${Q} return [Math.round(worst),x.state]`);
  ok('the page in front stays quick meanwhile', late?.[0] < 120 && late[1] === 'going', late); console.log('      longest wait', late?.[0], 'ms');
  await js("app.checkpoint('Rename'); app.ed.project.name='Second'; app.ed.project.size=[640,360]; for (const t of app.ed.project.tracks) t.clips=[]; app.changed('doc')");
  const file = await until('return window.made', 600), s = seen(file || ''), v = s.streams?.find((x) => x.codec_type === 'video');
  ok('the export is the project as it was', v?.width === 1280 && s.streams.some((x) => x.codec_type === 'audio') && near(Number(s.format.duration), 16, 0.2) && /First\.mp4$/.test(file), [file, s]);
  ok('and says how long it took', /^Done in \d+:\d\d$/.test(await js(`${Q} return x.text`)), await js(`${Q} return x.text`));
  const rows = await js("document.querySelector('.xq-item.done .xq-top button').click(); const r=[...document.querySelectorAll('.flyout.menu .flyout-row')].map((x)=>[x.innerText.trim(),x.disabled]); document.querySelectorAll('.flyout.menu').forEach((x)=>x.remove()); return r");
  ok('its menu says where the video is', rows?.[0]?.[0] === 'Show in Folder' && rows.every(([t, off]) => t && t !== 'undefined' && !off), rows);
  await js("app.run('edit.undo')"); await wait(300);

  await mp4('1'); await until(`${Q} return x.state==='going' && x.progress>0.02`, 250);
  await js(`${Q} (await import('/ext/export-queue/run.js')).stop(x)`);
  ok('it can be stopped', (await until('return window.made===null', 60)) && await js(`${Q} return x.state==='stopped'`), await js(`${Q} return [x.state,window.made]`));
  ok('leaving nothing behind', !fs.readdirSync(dir).some((f) => f.endsWith('.part')), fs.readdirSync(dir));

  // Add to Queue waits for Start, which is greyed while nothing waits.
  const startButton = () => js("const b=document.querySelector('.xq-foot .default'); return [b.textContent, b.disabled, getComputedStyle(b).opacity]");
  let b = await startButton(); ok('Start is greyed with nothing waiting', b?.[0] === 'Start' && b[1] && Number(b[2]) < 0.6, b);
  js("app.run('file.export-mp4')"); await until("return !!document.querySelector('dialog[open] .buttons')", 50); await js("const d=document.querySelector('dialog[open]'); d.querySelectorAll('select')[1].selectedIndex=d.querySelectorAll('select')[1].options.length-1; [...d.querySelectorAll('.buttons button')].find((x)=>x.textContent==='Add to Queue').click()"); await until(`${Q} return x.state==='waiting'`, 50); await wait(1200);
  b = await startButton(); ok('Add to Queue waits', (await js(`${Q} return x.state`)) === 'waiting' && b?.[0] === 'Start' && !b[1] && Number(b[2]) === 1, b);
  await js("document.querySelector('.xq-foot .default').click()"); ok('until Start is pressed', await until(`${Q} return x.state==='going' && x.progress>0.02`, 250)); await js(`${Q} (await import('/ext/export-queue/run.js')).stop(x)`); await until(`${Q} return x.state==='stopped'`, 60);
  b = await startButton(); ok('and is greyed again after', b?.[1] === true, b);

  const own = await js(`const r=await import('/ext/export-queue/run.js'),{settle}=await import('/ext/export-queue/dialog.js'); await r.formats(); if(!r.queue.formats.length) return 'none'; const x=await r.add(settle({format:'h264',size:'0.5'}),r.snapshot(),'Other'); x.now=true; await r.start(false); return [x.state,x.path,x.text,x.error]`);
  if (own !== 'none') ok('the other formats go the same way', own?.[0] === 'done' && seen(own[1]).streams?.[0]?.width === 640, own);

  // Closing the window while one is going: finished first, then the app goes.
  await js("app.ed.project.name='Last'; app.ed.dirty=false; bridge.setDirty(false)"); await mp4('0.5'); await until(`${Q} return x.state==='going' && x.progress>0.02`, 250);
  const gone = new Promise((r) => app.on('exit', () => r(true)));
  await js('bridge.close()');
  ok('closing asks about it', await until("return /still going/.test(document.querySelector('dialog[open]')?.innerText||'')", 40), await box());
  press('Finish First').catch(() => {});
  ok('the app goes once it is made', await Promise.race([gone, wait(40000).then(() => false)]));
  const l = seen(path.join(dir, 'Last.mp4'));
  ok('and it is whole', near(Number(l.format?.duration), 16, 0.2), [l, fs.readdirSync(dir)]);
});
