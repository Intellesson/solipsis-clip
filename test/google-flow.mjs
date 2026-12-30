// Google Flow: what counts as a video from there, whose it is, and shots from
// the panel to the timeline. Flow itself and the real Downloads are never used.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { whose, titleOf, reordered } from '../app/extensions/google-flow/shots.js';
import { dir, ff, T, start, js, ok, wait, until, run } from './copy.mjs';

// flow.js asks for electron as it loads; only its plain parts are used here.
const require = createRequire(import.meta.url), Module = require('node:module'), load = Module._load;
Module._load = (n, ...a) => (n === 'electron' ? {} : load(n, ...a));
const { watch, elsewhere, browsersIn } = require('../electron/flow.js');
Module._load = load;

ok('a file from Flow is taken', !elsewhere('[ZoneTransfer]\r\nZoneId=3\r\nReferrerUrl=https://flow.google.com/\r\nHostUrl=https://storage.googleapis.com/x/a.mp4'));
ok('also one that says nothing, or only the page', !elsewhere('') && !elsewhere('ZoneId=3\r\nHostUrl=about:internet') && !elsewhere('HostUrl=blob:https://flow.google.com/123'));
ok('one from another site is not', elsewhere('ReferrerUrl=https://example.com/a\r\nHostUrl=https://cdn.example.com/a.mp4') && elsewhere('HostUrl=https://notgoogle.com/a.mp4') && elsewhere('HostUrl=https://google.com.example.net/a.mp4'));
const two = [{ key: 'a', prompt: 'A red kite over a windy beach' }, { key: 'b', prompt: 'An old lighthouse at night, waves breaking' }];
ok('a name that says the prompt finds its shot', whose('Old_lighthouse_night_waves_202612301200.mp4', two).key === 'b');
{ // The user's own prompts and what Flow called the videos: the same goose in all of them.
  const same = 'Polished 3D film, warm light. A plush white goose', l = [{ key: 1, prompt: `${same} in a claw machine watches a child leave` }, { key: 2, prompt: `Inside a claw machine. ${same}, sad` }, { key: 3, prompt: `${same} in a claw machine, a couple stands in front, watching` }];
  ok('shots with the same characters are told apart', whose('Plush_goose_watching_child_leave_53babff4.mp4', [l[2], l[0]], l).key === 1 && whose('White_goose_plush_in_claw_95a2f32c.mp4', [l[1], l[2]], l).key === 2);
}
ok('any other goes to the first that waits', whose('video (3).mp4', two).key === 'a' && whose('x.mp4', []) === null);
ok('another order keeps the spaces', JSON.stringify([...reordered([{ key: 'a', at: 10, length: 4 }, { key: 'b', at: 14, length: 8 }, { key: 'c', at: 25, length: 2 }], 'c', 0)]) === '[["c",10],["a",12],["b",19]]');
ok('a long prompt makes a short name', titleOf('word '.repeat(30)).length <= 40 && titleOf('  ') === 'Shot');

{ // As reg.exe prints them.
  const K = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Clients\\StartMenuInternet', v = (s) => `    (Default)    REG_SZ    ${s}`;
  const l = browsersIn([K, v('X'), `${K}\\Fox-1`, v('Fox Browser'), `${K}\\Fox-1\\DefaultIcon`, v('C:\\Fox\\fox.exe,0'), `${K}\\Fox-1\\shell\\open\\command`, v('"C:\\Fox\\fox.exe"'), `${K}\\Fox-1\\shell\\properties\\command`, v('"C:\\Fox\\other.exe" -p'), `${K}\\IEXPLORE.EXE`, v('Internet Explorer'), `${K}\\IEXPLORE.EXE\\shell\\open\\command`, v('C:\\IE\\iexplore.exe'), `${K}\\Broken`, v('No Program')].join('\r\n'));
  ok('the browsers on this computer', JSON.stringify(l) === JSON.stringify([{ id: 'Fox-1', name: 'Fox Browser', exe: 'C:\\Fox\\fox.exe' }]), l);
}
{ // The folder: only whole, new videos.
  const box = path.join(dir, 'watched'), got = []; fs.mkdirSync(box); fs.writeFileSync(path.join(box, 'old.mp4'), 'x');
  const eye = watch(box, (f) => got.push(path.basename(f)), { every: 60, noteOf: async (f) => (/other/.test(f) ? 'HostUrl=https://example.com/a' : '') });
  await eye.start();
  for (const n of ['notes.txt', 'coming.mp4.crdownload', 'other.mp4', 'fox.mp4', 'fox.mp4.part', 'new.mp4']) fs.writeFileSync(path.join(box, n), 'abc');
  fs.writeFileSync(path.join(box, 'empty.mp4'), '');
  await wait(400); ok('only a whole new video is taken', got.join() === 'new.mp4', got);
  fs.rmSync(path.join(box, 'fox.mp4.part')); fs.renameSync(path.join(box, 'coming.mp4.crdownload'), path.join(box, 'coming.mp4')); await wait(400);
  ok('the others once they are finished', [...got].sort().join() === 'coming.mp4,fox.mp4,new.mp4', got);
  eye.stop(); fs.writeFileSync(path.join(box, 'late.mp4'), 'abc'); await wait(200); ok('nothing once it has stopped', got.length === 3, got);
}

const down = path.join(dir, 'Downloads'); fs.mkdirSync(down);
ff('-f', 'lavfi', '-i', 'testsrc=s=1280x720:r=24:d=8', '-f', 'lavfi', '-i', 'sine=400:d=8', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', 'made.mp4');
const said = () => { try { return fs.readFileSync(`${down}.txt`, 'utf8'); } catch { return ''; } }, arrives = (name) => fs.copyFileSync(path.join(dir, 'made.mp4'), path.join(down, name));
const clips = "app.ed.project.tracks.flatMap((t) => t.clips.map((c) => ({ kind: c.kind, id: c.id, at: c.at, length: c.length, scale: c.scaleX, name: c.name, prompt: c.ext.flow?.prompt }))).sort((a, b) => a.at - b.at)";
const press = (i, text) => js(`const b = [...document.querySelectorAll('.gf-shot')[${i}].querySelectorAll('button')].find((x) => x.textContent === ${JSON.stringify(text)}); b?.click(); return !!b`);
await run(async () => {
  await start(`--downloads=${down}`);
  await js("await app.run('google-flow.add')"); ok('Add Shot opens the panel with a shot', await until("return document.querySelectorAll('.gf-shot').length === 1"));
  await js("const t = document.querySelector('.gf-prompt'); t.value = 'A red kite over a windy beach'; t.dispatchEvent(new Event('input'))");
  await js("await app.run('google-flow.add')"); await until("return document.querySelectorAll('.gf-shot').length === 2");
  await js("const t = document.querySelectorAll('.gf-prompt')[1]; t.value = 'An old lighthouse at night, waves breaking'; t.dispatchEvent(new Event('input'))"); await wait(200);
  let c = await js(`return ${clips}`);
  ok('each on a track of its own', await js("return app.ed.project.tracks.filter((t) => t.kind === 'picture').every((t) => t.clips.length === 1)"));
  ok('they are empty places one after the other', c.length === 2 && c.every((x) => x.kind === 'flow-shot' && x.length === 8 * T) && c[1].at === 8 * T && c[0].name === 'Shot 1' && c[1].name === 'Shot 2', c);
  const drag = (from, to) => js(`const s = [...document.querySelectorAll('.gf-shot')], a = s[${from}].querySelector('.gf-top'), b = s[${to}].getBoundingClientRect(), r = a.getBoundingClientRect(), y = ${from} < ${to} ? b.bottom - 3 : b.top + 3, f = (t, on, yy) => on.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, clientX: r.x + 60, clientY: yy, pointerId: 1 })); a.setPointerCapture = () => {}; f('pointerdown', a, r.y + 5); f('pointermove', a, r.y + 20); f('pointermove', a, y); f('pointerup', a, y)`);
  await drag(1, 0); await wait(300); c = await js(`return ${clips}`);
  ok('dragged above, it is first on the timeline too', c.length === 2 && c[0].prompt.startsWith('An old') && c[0].at === 0 && c[1].at === 8 * T && await js("return document.querySelector('.gf-prompt').value.startsWith('An old')"), c);
  ok('and numbered so', c[0].name === 'Shot 1' && c[1].name === 'Shot 2', c);
  await drag(0, 1); await wait(300); c = await js(`return ${clips}`); ok('and back down', c[0].prompt.startsWith('A red') && c[1].at === 8 * T, c);
  await js("const n = document.querySelectorAll('.gf-name')[1]; n.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }))"); await wait(200); ok('by the keyboard, undone in one', (await js(`return ${clips}`))[0].prompt.startsWith('An old'));
  await js("document.activeElement.blur(); await app.run('edit.undo')"); await wait(200); ok('undone', (await js(`return ${clips}`))[0].prompt.startsWith('A red'));
  ok('Copy & Open Flow', await press(0, 'Copy & Open Flow') && await until("return document.querySelector('.gf-shot').classList.contains('waiting')") && said() === 'https://flow.google.com/ same tab\nA red kite over a windy beach', said());
  const picked = await js("const s = document.querySelector('.gf-browser select'); if (s.options.length < 2) return ''; s.selectedIndex = 1; s.dispatchEvent(new Event('change')); return s.value");
  await press(1, 'Copy & Open Flow'); await until("return document.querySelectorAll('.gf-shot.waiting').length === 2");
  ok('in the browser picked', !picked || said().startsWith(`https://flow.google.com/ in ${picked}\n`) || said().startsWith(`https://flow.google.com/ same tab in ${picked}\n`), said());
  await js("const s = [...document.querySelectorAll('.gf-browser select')][1]; s.value = 'new'; s.dispatchEvent(new Event('change'))"); await press(1, 'Copy & Open Flow'); await wait(250); ok('always a new tab, if that is picked', !/same tab/.test(said()), said());
  ok('Stop Waiting is beside it while it waits', await press(0, 'Stop Waiting') && await until("return !document.querySelector('.gf-shot').classList.contains('waiting') && document.querySelector('.gf-foot button').hidden")); await press(0, 'Copy & Open Flow'); await until("return document.querySelectorAll('.gf-shot.waiting').length === 2");
  ok('Copy alone opens nothing, and waits all the same', await press(0, 'Stop Waiting') && await press(0, 'Copy') && await until("return document.querySelector('.gf-shot').classList.contains('waiting')") && /^copied[^\n]*\nA red kite/.test(said()), said());
  ok('the panel is wide enough for both', await js("const f = document.querySelector('.gf-foot'); return f.scrollWidth <= f.clientWidth && f.closest('.dock-panel').offsetWidth >= 350 && f.offsetHeight < 45"), await js("return [document.querySelector('.gf-foot').closest('.dock-panel')?.offsetWidth, document.querySelector('.gf-foot').offsetHeight]"));
  arrives('Old_lighthouse_night_waves.mp4');
  ok('the second comes first and finds its place', await until("return document.querySelectorAll('.gf-shot')[1].classList.contains('done')", 120));
  c = await js(`return ${clips}`); ok('the video fills the picture', c[1].kind === 'video' && c[1].at === 8 * T && c[1].length === 8 * T && Math.abs(c[1].scale - 150) < 0.01 && c[0].kind === 'flow-shot', c);
  arrives('download.mp4'); ok('and the first', await until("return document.querySelectorAll('.gf-shot.done').length === 2", 120));
  arrives('holiday.mp4'); await wait(3500); ok('a video nobody waits for is left alone', await js('return app.ed.project.media.length') === 2);
  { const s = "const s = document.querySelectorAll('.gf-where')[0]; s.value = s.options[1].value; s.dispatchEvent(new Event('change'))", media = `return app.ed.project.tracks.flatMap((t) => t.clips).sort((a, b) => a.at - b.at).map((c) => [c.media, c.at, c.name.slice(0, 5)])`, before = await js(media); await js(s); await wait(300); const after = await js(media);
    ok('a video given to another shot, both change places', after[0][0] === before[1][0] && after[1][0] === before[0][0] && after[0][2] === before[0][2] && after[0][1] === 0 && after[1][1] === 8 * T, [before, after]); await js("document.activeElement.blur(); await app.run('edit.undo')"); await wait(200); }
  await js("document.activeElement.blur(); await app.run('edit.undo')"); await wait(200); ok('one undo takes it out again, prompt kept', (await js(`return ${clips}`))[0].kind === 'flow-shot' && await js('return app.ed.project.media.length') === 1, [await js(`return ${clips}`), await js('return app.ed.project.media.length')]);
  await press(1, 'Copy & Open Flow'); await until("return document.querySelectorAll('.gf-shot')[1].classList.contains('waiting')"); arrives('again.mp4');
  ok('sent again, the new one takes its place', await until("return app.ed.project.media.length === 2 && document.querySelectorAll('.gf-shot')[1].classList.contains('done')", 120) && (await js(`return ${clips}`)).length === 2);
  ok('the wheel over a prompt goes through the shots', await js("document.activeElement?.blur(); const l = document.querySelector('.gf-list'), h = l.style.maxHeight; l.style.maxHeight = '120px'; l.scrollTop = 0; document.querySelector('.gf-prompt').dispatchEvent(new WheelEvent('wheel', { deltaY: 60, bubbles: true, cancelable: true })); const y = l.scrollTop; l.style.maxHeight = h; return y > 30"));
  { // Pictures: into Assets, ticked for a shot, copied, dragged.
    ff('-f', 'lavfi', '-i', 'color=red:s=300x200', '-frames:v', '1', 'goose.png'); ff('-f', 'lavfi', '-i', 'color=blue:s=80x90', '-frames:v', '1', 'child.jpg');
    const had = await js('return app.ed.project.media.length');
    await js(`const m = await import('/js/media.js'); await m.importFiles(await window.bridge.media.grant(${JSON.stringify(['goose.png', 'child.jpg'].map((f) => path.join(dir, f)))}))`);
    await js("[...document.querySelectorAll('.gf-views button')][1].click()"); ok('the Pictures tab has them', await until("return document.querySelectorAll('.gf-picture').length === 2 && !!document.querySelector('.gf-face').dataset.made", 80));
    const chip = (i, text) => js(`[...document.querySelectorAll('.gf-picture')[${i}].querySelectorAll('.gf-chip')].find((b) => b.textContent === '${text}').click()`), flows = () => js("return app.ed.project.tracks.flatMap((t) => t.clips).sort((a, b) => a.at - b.at).map((c) => (c.ext.flow?.pictures || []).length)");
    await chip(0, 'All'); await wait(200); await chip(1, '2'); await wait(200); ok('one for every shot, one for the second', (await flows()).join() === '1,2', await flows());
    const wide = await js("const p = document.querySelector('.gf-sheet'); return p.scrollWidth <= p.clientWidth"); ok('and it fits', wide);
    await js("[...document.querySelectorAll('.gf-picture')[0].querySelectorAll('button')].find((b) => b.textContent === 'Copy Image').click()"); await wait(500); ok('Copy Image, whole', said() === 'picture\n300x200', said());
    await js("[...document.querySelectorAll('.gf-views button')][0].click()"); ok('the shots show theirs', await until("return document.querySelectorAll('.gf-shot')[1].querySelectorAll('.gf-pic').length === 2 && document.querySelectorAll('.gf-shot')[0].querySelectorAll('.gf-pic').length === 1"));
    await js("document.querySelectorAll('.gf-shot')[1].querySelector('.gf-pic').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true }))"); await wait(300); ok('dragged, both go', /^drag\n.*goose\.png\n.*child\.jpg$/.test(said()), said());
    await js(`window.bridge.flow.drag(['C:/Windows/win.ini', ${JSON.stringify(path.join(dir, 'other.png'))}])`); fs.writeFileSync(`${down}.txt`, ''); await wait(300); ok('nothing the page was not given', said() === '', said());
    await js(`document.activeElement?.blur(); app.ed.project.media.splice(${had}); app.changed?.('doc')`); await wait(200); ok('a picture gone from Assets is gone from its shots', await js("(await import('/js/editor.js')).changed('doc'); await new Promise((r) => setTimeout(r, 200)); return !document.querySelector('.gf-pic')"));
  }
  { // Lengths: a third shot, the first one's video 3 s long.
    await js("window.kept = JSON.stringify([app.ed.project.tracks, app.ed.project.media])");
    ff('-f', 'lavfi', '-i', 'color=red:s=320x180:r=24:d=3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', 'short.mp4'); const short = (n) => fs.copyFileSync(path.join(dir, 'short.mp4'), path.join(down, n)), undo = async () => { await js("document.activeElement?.blur(); await app.run('edit.undo')"); await wait(200); };
    const title = await js(`const M = await import('/js/model.js'), p = app.ed.project; M.addTrack(p, 'picture').clips.push(M.newClip({ id: 'title', kind: 'solid', name: 'Title', at: 8 * ${T}, length: ${T} })); (await import('/js/editor.js')).changed('doc'); return 'title'`);
    await js("await app.run('google-flow.add')"); await wait(200); const only = async () => (await js(`return ${clips}`)).filter((x) => x.prompt !== undefined).map((x) => `${x.at / T}+${x.length / T}`).join(' ');
    ok('three shots of 8 s', await only() === '0+8 8+8 16+8', await only());
    await press(0, 'Copy'); await wait(250); short('three.mp4'); await until("return document.querySelectorAll('.gf-shot')[0].classList.contains('done')", 120); ok('a shorter video, and the others close up', await only() === '0+3 3+8 11+8', await only());
    ok('nothing but shots moves', await js(`return app.ed.project.tracks.flatMap((t) => t.clips).find((c) => c.id === '${title}').at`) === 8 * T);
    await js("const s = document.querySelectorAll('.gf-where')[0]; s.value = s.options[1].value; s.dispatchEvent(new Event('change'))"); await wait(250); ok('given to another, each keeps its length', await only() === '0+8 8+3 11+8', await only()); await undo();
    await undo(); ok('one undo puts them all back', await only() === '0+8 8+8 16+8', await only());
    await js("[...document.querySelectorAll('.gf-views button')][2].click(); document.querySelector('.gf-tick input').click(); [...document.querySelectorAll('.gf-views button')][0].click()"); await press(0, 'Copy'); await wait(250); short('four.mp4'); await until("return document.querySelectorAll('.gf-shot')[0].classList.contains('done')", 120); ok('off in Options, they stay', await only() === '0+3 8+8 16+8', await only());
    await js("const b = [...document.querySelectorAll('.gf-bar button')].find((x) => x.textContent === 'Close Gaps'); if (b.hidden) throw new Error('hidden'); b.click()"); await wait(250); ok('Close Gaps', await only() === '0+3 3+8 11+8' && await js("return [...document.querySelectorAll('.gf-bar button')][1].hidden"), await only());
    await js("[...document.querySelectorAll('.gf-views button')][2].click(); document.querySelector('.gf-tick input').click(); [...document.querySelectorAll('.gf-views button')][0].click()"); await press(0, 'Copy'); await wait(250); arrives('long.mp4'); await until(`return app.ed.project.media.some((m) => /long/.test(m.name)) && document.querySelectorAll('.gf-shot')[0].classList.contains('done') && app.ed.project.tracks.flatMap((t) => t.clips).some((c) => c.at === 8 * ${T} && c.ext.flow)`, 60); ok('a longer one makes room', await only() === '0+8 8+8 16+8', await only());
    await js("[app.ed.project.tracks, app.ed.project.media] = JSON.parse(window.kept); (await import('/js/editor.js')).changed('doc')"); await wait(250);
  }
  await js("app.ed.project.tracks.find((t) => t.clips.some((c) => c.kind === 'flow-shot')).locked = true"); await press(0, 'Copy & Open Flow'); await wait(300); arrives('locked.mp4');
  ok('on a locked track nothing changes', await until('return app.ed.project.media.length === 3', 120) && (await js(`return ${clips}`))[0].kind === 'flow-shot');
});
