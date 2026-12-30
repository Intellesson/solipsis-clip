// Clicking a card in the Extensions Library opens what the extension adds, and
// the Extensions menu lists the features, the user's own extensions included.
import fs from 'node:fs';
import path from 'node:path';
import { start, js, ok, run, until, dir } from './copy.mjs';

await run(async () => {
  const own = path.join(dir, 'data/workspace/extensions/my-thing');
  fs.mkdirSync(own, { recursive: true });
  fs.writeFileSync(path.join(own, 'extension.json'), JSON.stringify({ id: 'my-thing', name: 'My Thing', version: '1.0.0', description: 'A test.', features: ['Clip > Do It'], author: 'Test', apiVersion: 1, main: 'index.js' }));
  fs.writeFileSync(path.join(own, 'index.js'), "export function activate(api) { api.commands.add('my-thing.go', () => {}, { label: '&Do It', menu: 'Clip' }); }\n");
  // Updates has nothing in a copy run from source without a place to look: one nothing answers at.
  await start('--updates-from=http://127.0.0.1:9/');
  const click = (id) => js(`document.querySelectorAll('dialog[open]').forEach((d)=>d.close()); document.getElementById('status-msg').textContent=''; await app.run('extensions.library'); for (let i=0;i<60 && !document.querySelector('.lib-card[data-id="${id}"]');i++) await new Promise((r)=>setTimeout(r,50)); document.querySelector('.lib-card[data-id="${id}"] h3').click(); await new Promise((r)=>setTimeout(r,400));
    const D=await app.load('dock'), f=document.querySelector('.dock-panel[data-panel="effects"]'), on=D.isOpen('effects'); return { tool: app.ed.tool, said: document.getElementById('status-msg').textContent, dialog: (document.querySelector('dialog[open] h2') || document.querySelector('dialog[open]'))?.innerText || '', effects: on && f.querySelector('input').value, items: f?.querySelectorAll('.fx-item').length, project: !document.querySelector('.region-body[data-id="project"]').hidden, scopes: (await app.load('dock')).isOpen('scopes') }`);
  let r = await click('tool-razor'); ok('a tool is picked', r.tool === 'razor', r);
  r = await click('scopes'); ok('a panel opens', r.scopes, r);
  r = await click('chroma-key'); ok('an effect is found', r.effects === 'Chroma Key' && r.items === 1, r);
  r = await click('stylise'); ok('and a set of them', r.effects === 'Stylise' && r.items >= 8, r);
  r = await click('audio-effects'); ok('and sound effects', r.effects === 'Audio' && r.items >= 8, r);
  r = await click('transitions'); ok('and transitions', r.effects === 'Transitions' && r.items >= 3, r);
  r = await click('project-panel'); ok('a region comes to the front', r.project, r); ok('Assets has its panel to itself', (await js("return [...document.querySelectorAll('.region[data-place=left] .region-tab')].map((x)=>x.textContent).join()")) === 'Assets'); ok('and is called Assets', await js("return [...document.querySelectorAll('#left button, #left [role=tab], .region-tab, [data-region]')].some((x)=>x.textContent.trim()==='Assets') && !document.body.innerText.split('\\n').includes('Project')"));
  r = await click('autosave'); ok('a dialog opens', /Autosave/.test(r.dialog), r);
  r = await click('disco-elysium-theme'); ok('a theme opens the Themes Library', /Themes Library/.test(r.dialog), r);
  await js("document.querySelectorAll('dialog[open]').forEach((d)=>d.close()); await app.run('extensions.library')"); await until("return !!document.querySelector('.lib-heading')");
  const tags = await js("const t=(id)=>document.querySelector(`.lib-card[data-id=\"${id}\"] .lib-about`)?.textContent; return [t('bismuth-theme'), t('audio-mixer'), t('my-thing'), [...document.querySelectorAll('.lib-about')].filter((x)=>x.textContent==='Other').length, [...document.querySelectorAll('.lib-head, .lib-top')].filter((h)=>h.scrollWidth>h.clientWidth+1).length]");
  ok('each says what it is for', JSON.stringify(tags) === '["Themes","Sound","Other",1,0]', tags);
  const ids = await js("document.querySelectorAll('dialog[open]').forEach((d)=>d.close()); return (await bridge.workspace.extensions()).filter((e)=>!e.disabled).map((e)=>e.id)");
  const idle = [];
  for (const id of ids) { r = await click(id); if (/nothing to open/.test(r.said)) idle.push(id); }
  ok('none has nothing to open', !idle.length, idle);
  await js("document.querySelectorAll('dialog[open]').forEach((d)=>d.close())");

  const menu = await js("const t=(await app.load('menus')).menuTree(), p=(l)=>l.replace(/&/g,''); const of=(n)=>t.find((x)=>p(x.label)===n).submenu.map((x)=>x.type==='separator'?'-':p(x.label)+(x.submenu?'>'+x.submenu.map((y)=>p(y.label||'-')).join('/'):'')); return { ext: of('Extensions'), win: of('Window') }");
  console.log(menu.ext.join('\n'));
  ok('the libraries first', menu.ext.slice(0, 3).join() === 'Extensions Library…,Tools Library…,Themes Library…', menu.ext);
  ok('the features are listed', ['Autosave', 'Auto-Duck', 'Loudness Match…', 'Clip Speed…', 'Audio Mixer', 'Markers', 'Scopes', 'Guides', 'Subtitles', 'Themes'].every((n) => menu.ext.some((x) => x.split('>')[0] === n)), menu.ext);
  ok("and the user's own", menu.ext.includes('My Thing>Do It'), menu.ext);
  ok('Agent Backdoor is first in Window', menu.win[0] === 'Agent Backdoor' && !menu.ext.includes('Agent Backdoor'), menu.win);
  void until;
});
