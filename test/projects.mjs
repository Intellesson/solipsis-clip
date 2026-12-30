// The New Project page: the projects on it with their scenes and length, what opens it
// and what puts it away.
import fs from 'node:fs';
import path from 'node:path';
import { start, js, ok, run, until, dir } from './copy.mjs';
import { scenesOf, lengthOf } from '../app/extensions/new-project/scenes.js';

const brand = JSON.parse(fs.readFileSync(new URL('../app/brand.json', import.meta.url), 'utf8')), T = 705600000;
const row = (n, what) => Array.from({ length: n }, (_, i) => [i, 1, what]);
ok('two pre-comps or more are the scenes', scenesOf({ tracks: [row(9, 'media'), row(3, 'comp')] }) === 3);
ok('else the shots, not the titles over them', scenesOf({ tracks: [row(12, 'made'), row(5, 'media'), row(1, 'media')] }) === 5);
ok('a project of only type and shapes counts those', scenesOf({ tracks: [row(4, 'made')] }) === 4 && scenesOf({ tracks: [[]] }) === 0);
ok('lengths read as a clock does', lengthOf({ ticks: 1, end: 65 }) === '1:05' && lengthOf({ ticks: 1, end: 3725 }) === '1:02:05');

await run(async () => {
  await start();
  const has = "return !!document.querySelector('dialog.newproj[open]')", films = path.join(dir, 'Films'), file = (n) => path.join(films, `${n}.${brand.ext}`);
  fs.mkdirSync(films);
  for (const [name, n] of [['Garden', 4], ['Empty one', 0]]) fs.writeFileSync(file(name), await js(`const m = await app.load('model'), p = m.newProject(); p.tracks[0].clips = Array.from({ length: ${n} }, (_, i) => m.newClip({ id: 'c' + (i + 10), kind: 'colour', at: i * 5 * ${T} })); return m.writeProject(p)`));
  fs.copyFileSync(file('Garden'), file('Made by an agent')); fs.utimesSync(file('Made by an agent'), 1e9, 1e9);
  fs.writeFileSync(path.join(dir, 'data', 'recent.json'), JSON.stringify(['Garden', 'Empty one', 'Gone'].map((n, i) => ({ path: file(n), opened: Date.now() - i * 9e7 }))));
  const cards = () => js("return [...document.querySelectorAll('.nd-project')].map((c) => [c.querySelector('strong').textContent, c.querySelector('b').textContent, c.classList.contains('missing')].join('|')).join(' ')");
  await js("void app.run('file.new')"); ok('File > New Project opens the page', await until(has));
  await until("return !!document.querySelectorAll('.nd-project b')[3]?.textContent");
  ok('each project says what it has', await cards() === 'Garden|4 scenes, 0:20|false Empty one|Empty|false Gone||true Made by an agent|4 scenes, 0:20|false', await cards());
  await js("document.querySelector('.nd-project').click()"); ok('a click opens one, and the page goes', await until("return !document.querySelector('dialog.newproj') && /Garden/.test(app.ed.path)"));
  await js("void app.run('file.new')"); await until(has);
  await js("[...document.querySelectorAll('.nd-tab')].find((b) => b.textContent === 'Social').click(); document.querySelector('.nd-card').click(); const f = document.querySelector('.nd-details').elements; f.name.value = 'Reel'; f.rate.value = '25/1'; f.rate.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.nd-create').click()");
  ok('Create makes the project as it says', await until("return app.ed.project.name === 'Reel' && app.ed.project.size.join() === '1080,1920' && app.ed.project.rate.join() === '25,1' && !app.ed.path && !app.ed.dirty"));
  await js("app.checkpoint('x'); app.changed('doc'); void app.run('file.new')"); await until(has); await js("document.querySelector('.nd-create').click()");
  ok('unsaved work is asked about first', await until("return /Save changes/.test([...document.querySelectorAll('dialog[open]')].at(-1)?.innerText || '')"));
  await js("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === 'Cancel').click()"); ok('and Cancel changes nothing', await until("return app.ed.dirty && document.querySelectorAll('dialog[open]').length === 1"));
});
