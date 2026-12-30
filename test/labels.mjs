// Labels on a label track and on a sound, every kind of track in Add Track, and the
// Agent Backdoor reading them.
import { T, start, js, ok, wait, run } from './copy.mjs';
const PORT = Number(process.env.PORT_FOR_TEST) || 9872;
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m.result); };
  const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const mouse = (type, x, y, clickCount = 1, button = 'left') => cdp('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : button === 'right' ? 2 : 1, clickCount });
  const move = (x, y) => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const twice = async (x, y) => { await move(x, y); for (const c of [1, 2]) { await mouse('mousePressed', x, y, c); await mouse('mouseReleased', x, y, c); } await wait(150); };
  const right = async (x, y) => { await move(x, y); await mouse('mousePressed', x, y, 1, 'right'); await mouse('mouseReleased', x, y, 1, 'right'); await wait(120); };
  const drag = async (x, y, x2) => { await move(x, y); await mouse('mousePressed', x, y); for (let i = 1; i <= 6; i++) await mouse('mouseMoved', x + ((x2 - x) * i) / 6, y); await mouse('mouseReleased', x2, y); await wait(120); };
  const click = (what) => js(`const b = ${what}; if (!b) throw new Error('not there'); b.click(); await new Promise((r) => setTimeout(r, 120)); return true`);
  const rowsNow = () => js("return [...document.querySelectorAll('.flyout.menu')].at(-1) ? [...[...document.querySelectorAll('.flyout.menu')].at(-1).querySelectorAll('.flyout-row span')].map((x) => x.textContent) : []");
  const pick = (label) => click(`[...document.querySelectorAll('.flyout-row')].find((b) => b.textContent.replace('▸', '') === ${JSON.stringify(label)})`);
  const answer = (name) => js(`const d = document.querySelector('dialog[open]'), f = d.querySelector('input'); f.value = ${JSON.stringify(name)}; f.dispatchEvent(new Event('input', { bubbles: true })); (d.querySelector('button.default') || d.querySelector('button[type=submit]') || [...d.querySelectorAll('button')].at(-1)).click(); await new Promise((r) => setTimeout(r, 150))`);
  const labels = () => js(`const { allLabels } = await import('/js/labels.js'); return allLabels(app.ed.project).map((l) => l.name + ' ' + (l.at / ${T}).toFixed(1) + '+' + (l.length / ${T}).toFixed(1)).join(', ')`);
  const names = () => js("const { trackName } = await import('/js/track-names.js'); return app.ed.project.tracks.map((t) => trackName(app.ed.project, t))"), undo = async () => { await js("document.activeElement?.blur(); await app.run('edit.undo')"); await wait(100); };
  const tool = (name, input) => js(`const r = await (await app.load('claude-tools')).runTool('${name}', ${JSON.stringify(input)}); return { error: !!r.isError, text: r.content[0].text }`);
  // A song of 40 s, from 2 s.
  await js(`const M = await app.load('model'), e = await app.load('editor'), p = M.newProject(); p.media.push({ id: 'm1', kind: 'audio', name: 'song.wav', path: 'C:/none/song.wav', length: 40 * ${T}, sound: { rate: 48000, channels: 2 } });
    p.tracks.find((x) => x.kind === 'sound').clips.push(M.newClip({ id: 'song', kind: 'audio', media: 'm1', name: 'song', at: 2 * ${T}, length: 40 * ${T} })); e.openProject(p); app.ed.timeline.left = 0; app.ed.timeline.scale = 20; app.changed('view')`); await wait(300);
  await js("(await import('/ext/timeline/index.js')).setSnap(false)");
  // Add Track
  await click("document.querySelector('.tl-bar .add')"); let s = await rowsNow(); ok('Add Track lists what there is', ['Video Track', 'Audio Track', 'Label Track', 'Text Track', 'Shape Track', 'Effects Track', 'Drawing Track', 'Particle System Track'].every((x) => s.includes(x)) && s[2] === 'Label Track' && new Set(s).size === s.length, s);
  await pick('Text Track'); s = await names(); ok('a text track, empty, says so', s[0] === 'Text Track 1', s);
  await js("const a = await app.load('apply'); a.addMade('shape', {}); a.addMade('text', {})"); s = await js("const { trackName } = await import('/js/track-names.js'); return app.ed.project.tracks.map((t) => trackName(app.ed.project, t) + ':' + t.clips.map((c) => c.kind))"); ok('text made goes on it', s.includes('Text Track 1:text'), s);
  await click("document.querySelector('.tl-bar .add')"); await pick('Label Track'); s = await names(); ok('a label track, over the sound', s.at(-2) === 'Label Track 1' && s.at(-1) === 'Audio Track 1', s);
  const at = (kind, sec, dy = 0.5) => js(`const X = await import('/ext/timeline/index.js'), r = X.hold().getBoundingClientRect(), q = X.rows().find((k) => k.track.kind === '${kind}'); return [r.left + X.xOf(${sec} * ${T}), r.top + q.y + q.clips * ${dy}]`);
  // On the label track
  let [x, y] = await at('label', 10); await twice(x, y); await answer('Verse'); s = await labels(); ok('a double-click names one, to the end', s === 'Verse 10.0+32.0', s);
  [x, y] = await at('label', 20); await right(x, y); s = await rowsNow(); ok('a right-click on one', s.includes('Rename Label…'), s); await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  await js(`(await import('/js/player.js')).seek(20 * ${T}); app.ed.playing = true; await app.run('labels.add'); app.ed.playing = false`); await wait(150); s = await labels(); ok('one started as it plays ends the one before', s === 'Verse 10.0+10.0, Label 1 20.0+22.0', s);
  [x, y] = await at('label', 25); await twice(x, y); await answer('Chorus'); s = await labels(); ok('renamed by a double-click', s === 'Verse 10.0+10.0, Chorus 20.0+22.0', s);
  [x, y] = await at('label', 42); let [x2] = await at('label', 32); await drag(x - 2, y, x2 - 2); s = await labels(); ok('its end dragged', s === 'Verse 10.0+10.0, Chorus 20.0+12.0', s);
  [x, y] = await at('label', 25); [x2] = await at('label', 27); await drag(x, y, x2); s = await labels(); ok('and moved', s === 'Verse 10.0+10.0, Chorus 22.0+12.0', s); await undo(); s = await labels(); ok('undone', s === 'Verse 10.0+10.0, Chorus 20.0+12.0', s);
  await js(`await app.run('edit.copy'); (await import('/js/player.js')).seek(35 * ${T}); await app.run('edit.paste')`); await wait(100); s = await labels(); ok('copied', s === 'Verse 10.0+10.0, Chorus 20.0+12.0, Chorus 35.0+12.0', s); await js("await app.run('edit.delete')"); await wait(80); s = await labels(); ok('deleted', s === 'Verse 10.0+10.0, Chorus 20.0+12.0', s);
  // On the song itself
  await js("const e = await app.load('editor'); e.select([])"); [x, y] = await at('sound', 6, 0.9); await right(x, y); s = await rowsNow(); ok('a sound takes them', s.includes('Add Label Here…'), s); await pick('Add Label Here…'); await answer('Intro'); s = await labels(); ok('to its end', s.includes('Intro 6.0+36.0'), s);
  await js(`const M = await app.load('model'), p = app.ed.project, c = M.findClip(p, 'song').clip; app.load; const e = await app.load('editor'); e.checkpoint('Trim'); M.trimHead(p, c, 8 * ${T}); M.trimTail(p, c, -20 * ${T}); c.at += ${T}; app.changed('doc')`); s = await labels(); ok('it stays with the sound', s.includes('Intro 11.0+12.0'), s); await undo();
  // Saved and opened
  const before = await labels(); await js("const M = await app.load('model'), e = await app.load('editor'); e.openProject(M.readProject(M.writeProject(app.ed.project)))"); await wait(200); s = [await labels(), (await names()).at(-2)]; ok('kept in the file', s[0] === before && s[1] === 'Label Track 1', s);
  // The agent
  s = await tool('get_project', {}); ok('the Agent Backdoor sees them', /label l\d+ .*"Verse"/.test(s.text) && /"Intro" \(on song\)/.test(s.text) && /\(label/.test(s.text), s.text.slice(-500));
  s = await tool('labels', { action: 'add', labels: [{ name: 'Bridge', start: '34s', end: '38s' }] }); ok('and adds', !s.error && / 4\.00 s long\) "Bridge" on track/.test(s.text), s);
  const id = /(l\d+) [^\n]*"Bridge"/.exec(s.text)[1]; s = await tool('labels', { action: 'set', ids: [id], name: 'Outro', start: '36s' }); ok('changes', /\(36\.00 s, 4\.00 s long\) "Outro"/.test(s.text), s); s = await tool('labels', { action: 'delete', ids: [id] }); ok('and deletes', !s.text.includes('Outro'), s);
  s = await tool('edit_clips', { actions: [{ do: 'add_track', kind: 'shape' }, { do: 'add_track', kind: 'sound' }] }); ok('it adds any kind of track', !s.error && /Shape Track/.test(s.text) && /Audio Track 2/.test(s.text), s); s = await tool('edit_clips', { actions: [{ do: 'add_track', kind: 'nonsense' }] }); ok('but no other', s.error, s); await undo();
  // Shots, where Google Flow is there
  if (await js("return !!document.querySelector('[data-panel=\"google-flow\"]') || (await import('/js/registry.js')).panels.has('google-flow')")) {
    await js("(await app.load('dock')).showPanel('google-flow')"); await wait(250); await js("const p = app.ed.project; for (const t of p.tracks) for (const c of t.clips) delete c.ext.labels; app.changed('doc')"); await wait(150); await click("[...document.querySelectorAll('.gf-bar button')].find((b) => b.textContent === 'Shots from Labels' && !b.hidden)");
    s = await js(`return app.ed.project.tracks.flatMap((t) => t.clips).filter((c) => c.ext.flow).sort((a, b) => a.at - b.at).map((c) => (c.at / ${T}).toFixed(1) + '+' + (c.length / ${T}).toFixed(1)).join(', ')`); ok('shots from the labels, none over 8 s', s === '10.0+5.0, 15.0+5.0, 20.0+6.0, 26.0+6.0', s);
    s = await js("return [[...document.querySelectorAll('.gf-state')].map((x) => x.textContent).join('; '), [...document.querySelectorAll('.gf-bar button')].filter((b) => !b.hidden).map((b) => b.textContent).join()]"); ok('each says which label it is under', s[0] === 'Verse · 5 s; Verse · 5 s; Chorus · 6 s; Chorus · 6 s' && s[1] === 'Add Shot', s); await undo();
  }
  if (process.env.SHOT) { const fs = await import('node:fs'); await js(`const e = await app.load('editor'); e.select([]); const c = app.ed.project.tracks.flatMap((t) => t.clips).find((k) => k.id === 'song'); c.ext.labels = [{ id: 'l90', from: 0, length: 9 * ${T}, name: 'Intro' }, { id: 'l91', from: 9 * ${T}, length: 12 * ${T}, name: 'Guitar' }]; app.changed('doc')`); await wait(200); await click("document.querySelector('.tl-bar .add')"); const p = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.SHOT, Buffer.from(p.data, 'base64')); }
});
