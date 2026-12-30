// Autosave: crashes, recovery and what is kept, in the app itself.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { app, dir, start, crash, js, ok, wait, box, press, until, run } from './copy.mjs';

const index = () => JSON.parse(fs.readFileSync(path.join(dir, 'data/autosaves/index.json'), 'utf8'));
run(async () => {
  let s;
  await start();
  ok('no offer the first time', !(await box()));
  await js("const M=await app.load('model'); for (const at of [0, 1]) M.placeClip(app.ed.project, app.ed.project.tracks[0], M.newClip({ id: M.nextId(app.ed.project, 'c'), kind: 'solid', at: at * 705600000, length: 705600000 })); app.changed('doc')");
  js("app.run('autosave.settings')"); await wait(1500); await js("document.querySelectorAll('dialog[open] input')[1].value='1'"); await press('OK'); ok('settings are kept', await until("return localStorage.getItem('videoeditor.autosave') === '{\"on\":true,\"minutes\":1}'"));
  const own = path.join(dir, 'Mine.vproj'); fs.writeFileSync(own, await js("return (await app.load('model')).writeProject(app.ed.project)")); const untouched = fs.readFileSync(own, 'utf8');
  await js("app.ed.project.name='Lost Work'; app.changed('doc'); const x=await import('/ext/autosave/index.js'); await x.keep()");
  let list = index(); ok('a copy of unsaved work', list.length === 1 && list[0].pending && list[0].name === 'Lost Work', list);
  await crash(); await start(); await until("return !!document.querySelector('dialog[open]')"); let b = await box(); ok('offered after a crash', b.includes('Recover unsaved work?') && b.includes('Lost Work'), b);
  await press('Recover'); await wait(1500); s = await js('return [app.ed.project.name, app.ed.dirty, app.ed.path, app.ed.project.tracks.reduce((n,t)=>n+t.clips.length,0)]'); ok('recovered, still unsaved', s[0] === 'Lost Work' && s[1] === true && s[3] === 2, s);
  await crash(); await start(own); await until("return !!document.querySelector('dialog[open]')"); ok('offered again until it is dealt with', (await box()).includes('Lost Work')); await press("Don't Recover"); await wait(1500);
  s = await js('return [app.ed.path, app.ed.dirty]'); ok('left alone, what was opened stays', s[0] === own && !s[1], s); for (let i = 0; i < 50 && index().some((x) => x.pending); i++) await wait(100); ok('nothing waits', index().every((x) => !x.pending), index());
  await js("app.checkpoint('x'); app.ed.project.background='#123456'; app.changed('doc'); const x=await import('/ext/autosave/index.js'); await x.keep()"); ok('the project file itself is not written', fs.readFileSync(own, 'utf8') === untouched && index()[0].pending && index()[0].path === own);
  await js("await app.run('file.save'); await new Promise(r=>setTimeout(r,1500))"); ok('saving settles it', index().every((x) => !x.pending) && fs.readFileSync(own, 'utf8').includes('#123456'), index());
  await js("app.ed.project.background='#654321'; app.changed('doc')"); const before = index().length; await wait(4500);
  const early = index().length; await js("const p=performance.now.bind(performance); performance.now=()=>p()+121000"); await wait(2800); ok('by itself, when the time has passed and not before', early === before && index().length === before + 1, [before, early, index().length]);
  for (let i = 0; i < 12; i++) await js("app.changed('doc'); const x=await import('/ext/autosave/index.js'); await x.keep()"); list = index(); const kept = fs.readdirSync(path.join(dir, 'data/autosaves')).filter((f) => f !== 'index.json').length; ok('ten copies of a project, no strays', list.filter((x) => x.path === own).length === 10 && kept === list.length, [list.length, kept]);
  const end = new Promise((r) => app.on('exit', r)); if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(app.pid)]); else app.kill(); await until("return !!document.querySelector('dialog[open]')"); await press("Don't Save").catch(() => {}); await Promise.race([end, wait(20000)]); ok("closed with Don't Save, nothing waits", app.exitCode !== null && index().every((x) => !x.pending), [app.exitCode, index()[0]]);
  await start(); await wait(1500); ok('and nothing is offered', !(await box()), await box());
  js("app.run('autosave.restore')"); await wait(1500); ok('a copy can still be restored', (await box()).includes('Restore Autosave')); await press('Restore'); await until('return app.ed.dirty').catch(() => {}); s = await js('return [app.ed.path, app.ed.project.background, app.ed.dirty]'); ok('restored', s[0] === own && s[1] === '#654321' && s[2], s);
});
