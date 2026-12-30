// Write Extensions in the app: each kind New Extension starts with works as it
// is, saving reloads, and Code opens an extension's, a core one as a copy.
// With --export-dir no editor is started (electron/extension-code.js).
import fs from 'node:fs';
import path from 'node:path';
import { start, js, ok, run, wait, dir } from './copy.mjs';

const own = (...p) => path.join(dir, 'data/workspace/extensions', ...p);
// Waits for the page that comes after this one, then for the extension.
const after = async (id) => { for (let i = 0; i < 160; i++) { await wait(150); try { const s = await js(`return window.__before || !window.app || document.getElementById('loading').classList.contains('starting') ? null : (await app.load('extensions')).extensionStatus().find((x) => x.id === '${id}') || null`); if (s?.status) return s; } catch { /* on its way out */ } } return null; };
const make = async (name, kind) => {
  await js("app.run('extensions.new'); await new Promise((r) => setTimeout(r, 400))");
  await js(`const d = document.querySelector('dialog[open]'); d.querySelector('input').value = ${JSON.stringify(name)}; d.querySelector('select').value = '${kind}'; window.__before = 1; [...d.querySelectorAll('button')].find((b) => b.textContent === 'Create').click()`);
};
const works = async (name, kind, id) => { await make(name, kind); const s = await after(id); ok(`${kind} starts`, s?.status === 'active', s); };
const code = (id) => js(`[...document.querySelector('.lib-card[data-id="${id}"]').querySelectorAll('button')].find((b) => b.textContent === 'Code').click(); await new Promise((r) => setTimeout(r, 400))`);
const library = async () => { await js("app.run('extensions.library'); await new Promise((r) => setTimeout(r, 900))"); };

await run(async () => {
  await start();
  const clips = () => js("return app.ed.project.tracks.flatMap((t) => t.clips).map((c) => ({ opacity: c.opacity, kind: c.kind, x: c.x, data: c.data, effects: c.effects.map((e) => e.kind) }))");
  await works('Tint "Two"', 'effect', 'tint-two');
  await js("const { addMade, addEffect } = await app.load('apply'); addMade('text', { text: 'Tint', color: '#ffffff', size: 600 }); addEffect('tint-two')");
  const pixel = await js(`const { Pictures } = await app.load('media'), { frameCanvas } = await app.load('render'), p = new Pictures(app.ed.project), c = await frameCanvas(app.ed.project, 0, p), g = new OffscreenCanvas(c.width, c.height).getContext('2d'); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; p.close?.(); let best = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) if (d[i] > best[0]) best = [d[i], d[i + 1], d[i + 2]]; return best`);
  ok('it tints', pixel?.[0] > 240 && Math.abs(pixel[1] - 179) < 8 && Math.abs(pixel[2] - 92) < 8, pixel);

  await works('Half Seen', 'command', 'half-seen');
  await js("const m = await app.load('editor'); m.select([app.ed.project.tracks.flatMap((t) => t.clips)[0].id]); app.run('half-seen.run')");
  ok('it changes the clip', (await clips())[0].opacity === 50, await clips());
  await js("(await app.load('editor')).undo()"); ok('as one undo step', (await clips())[0].opacity === 100, await clips());
  await js('window.__before = 1'); const f = own('half-seen', 'index.js');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('opacity = 50', 'opacity = 20')); await after('half-seen');
  await js("const m = await app.load('editor'); m.select([app.ed.project.tracks.flatMap((t) => t.clips)[0].id]); app.run('half-seen.run')");
  ok('saving reloads, with the project kept', (await clips())[0]?.opacity === 20, await clips());

  await works('Word Drop', 'tool', 'word-drop');
  await js("const r = (await app.load('registry')).tools.get('word-drop'); r.stage.down({ x: 100, y: 100 })");
  ok('it puts words there', (await clips()).some((c) => c.data.text === 'Hello' && c.x === 100 - 960), await clips());

  await works('Title Box', 'panel', 'title-box'); const before = (await clips()).length;
  await js("app.run('window.title-box'); await new Promise((r) => setTimeout(r, 500)); [...document.querySelectorAll('button')].find((b) => b.textContent === 'Add Text' && b.offsetParent).click()");
  ok('its button adds a clip', (await clips()).length === before + 1);
  await works('Dusk', 'theme', 'dusk');

  await library(); await code('markers'); ok('Code asks before a core one is copied', /Make a copy of/.test(await js("return [...document.querySelectorAll('dialog[open]')].pop().innerText")));
  await js("window.__before = 1; [...[...document.querySelectorAll('dialog[open]')].pop().querySelectorAll('button')].find((b) => b.textContent === 'Make Copy').click()");
  const s = await after('markers'); ok('and the copy starts', s?.status === 'active' && fs.existsSync(own('markers', 'index.js')), s);
  await js("document.querySelector('dialog.lib')?.close(); window.__before = 1");
  fs.writeFileSync(own('word-drop', 'index.js'), 'export default 1;'); const b = await after('word-drop'); ok('one that no longer works says so', b?.status === 'failed' && !!b.error, b);
  await library(); ok('on its card, with Code', await js("const c = document.querySelector('.lib-card[data-id=\"word-drop\"]').textContent; return /Failed/.test(c) && /Code/.test(c)"));
}, /The Word Drop extension failed to start: Error: index.js has no activate/);
