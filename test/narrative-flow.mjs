// NarrativeFlow: a chapter sent by Narrative Studio opened, edited, sent again and
// exported, in the app itself.
import fs from 'node:fs';
import path from 'node:path';
import { dir, ff, T, start, js, ok, near, wait, box, press, until, run } from './copy.mjs';

const folder = path.join(dir, 'chapter'), project = path.join(folder, 'One.solc'), at = (f) => path.join(folder, f);
fs.mkdirSync(folder);
ff('-f', 'lavfi', '-i', 'sine=f=300:d=6:r=48000', 'chapter/voice-1.wav');
ff('-f', 'lavfi', '-i', 'sine=f=500:d=7:r=48000', 'chapter/voice-2.wav');
ff('-f', 'lavfi', '-i', 'sine=f=900:d=6:r=48000', 'chapter/music.wav');
ff('-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', 'chapter/art.png');
const words = (text, from, to) => text.split(' ').map((word, i, all) => ({ word, start: from + (to - from) * i / all.length, end: from + (to - from) * (i + 1) / all.length }));
const line = (index, speaker, text, from, to, silent = false) => ({ index, speaker, text, start: from, end: to, measured: !silent, method: 'pause', silent, segs: [{ start: from, dur: to - from }], words: words(text, from, to) });
const send = (stamp, over = {}) => fs.writeFileSync(at('narrative-flow.json'), JSON.stringify({
  format: 'narrative-flow', version: 1, stamp, book: 'Test Book', title: 'One', totalSec: 6, characters: [{ id: 'narrator', name: 'Narrator' }, { id: 'mara', name: 'Mara' }],
  lines: [line(0, 'narrator', 'The rain had stopped.', 0, 2), line(1, 'mara', 'Are you coming?', 2.5, 4), line(2, 'narrator', 'Not read yet.', 4.5, 6, true)],
  design: { sizeKey: 'square_1_1', background: { kind: 'colour', colour: '#103050' }, assets: [{ filename: 'art.png', originalName: 'art', type: 'image' }] }, files: { 'art.png': at('art.png') }, fonts: ['Georgia', 'Arial'], flows: [{ id: 'mine', name: 'Mine', flow: { fps: 25 }, modified: 5 }],
  sounds: [{ id: 'voice', name: 'Voice', voice: true, path: at('voice-1.wav') }, { id: 'track-1', name: 'Music', voice: false, path: at('music.wav') }], ...over,
}));
send('one');
fs.writeFileSync(project, JSON.stringify({ format: 'videoeditor', version: 1, name: 'One', tracks: [] }));

run(async () => {
  await start(project);
  const F = 'document.querySelector(".nf-editor")', D = `${F}.contentDocument`, id = (x) => `${D}.getElementById('vf-${x}')`;
  const ready = () => until(`return !!${F} && !!${F}.host.editor && !${id('overlay')}.classList.contains('on')`, 200);
  const clips = () => js(`return app.ed.project.tracks.flatMap(t=>t.clips.map(c=>({track:t.name,muted:t.muted,kind:c.kind,at:c.at/${T},length:c.length/${T},in:c.in/${T},media:c.media,id:c.id})))`);
  ok('it starts', !(await js("return app.status().filter((s)=>s.id==='narrative-flow'&&s.status!=='active').length")), await js("return app.status().filter(s=>s.id==='narrative-flow')"));
  ok('the editor opens by itself', await ready(), [await box(), await js(`return ${F}?.contentDocument?.body.innerText.slice(0,300)`)]);
  let c = await clips();
  ok('picture, voice and music laid out', c.length === 3 && c.every((x) => x.at === 0 && near(x.length, 6, 0.05)) && c[0].kind === 'narrative-flow', c);
  ok('named, and the music silent until asked for', c.some((x) => x.track === 'Voice' && !x.muted) && c.some((x) => x.track === 'Music' && x.muted), c);
  ok('the size of the design', (await js('return app.ed.project.size.join()')) === '1080,1080');
  ok('saved at once', JSON.parse(fs.readFileSync(project, 'utf8')).ext['narrative-flow'].stamp === 'one');
  ok('title, characters, waves', await js(`return ${id('title')}.textContent==='Test Book › One' && /Mara/.test(${D}.body.innerText) && ${D}.querySelectorAll('.vf-bar-voice').length===3`));
  ok('no picture is missing', await js(`return (${D}.querySelectorAll('img').length>0) && [...${D}.querySelectorAll('img')].every(i=>i.naturalWidth)`));
  ok('its fonts, and the saved design from Narrative Studio', await js(`return /Arial/.test(${D}.body.innerHTML) && ${id('flow-pick')}.options[0].textContent==='Mine'`));
  
  // A change of the frame rate and the music goes to the project.
  await js(`const s=${id('fps')}; s.value='25'; s.dispatchEvent(new Event('change',{bubbles:true})); ${id('include-media')}.click(); await new Promise(r=>setTimeout(r,500))`);
  ok('a change goes to the project', await js("return app.ed.project.rate.join()==='25,1' && !app.ed.project.tracks.find(t=>t.name==='Music').muted && app.ed.project.ext['narrative-flow'].design.fps===25"), await js("return [app.ed.project.rate,app.ed.project.ext['narrative-flow'].design.fps]"));
  await js(`${id('undo')}.click(); ${id('undo')}.click(); await new Promise(r=>setTimeout(r,500))`);
  ok("the editor's undo takes it back there too", await js("return app.ed.project.rate.join()==='30,1' && app.ed.project.tracks.find(t=>t.name==='Music').muted"));
  // Undo from the menu works on the design, not the timeline.
  await js(`await app.run('edit.redo'); await app.run('edit.redo'); await new Promise(r=>setTimeout(r,500))`);
  ok('redo from the menu', await js("return app.ed.project.rate.join()==='25,1'"));
  await js(`${id('range-start')}.value='0:02.5'; ${id('range-start')}.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,500))`);
  c = await clips(); ok('the range trims all three', c.every((x) => near(x.length, 3.5, 0.05)) && c.filter((x) => x.media).every((x) => near(x.in, 2.5, 0.05)), c);
  await js(`${id('intro-on')}.click(); await new Promise(r=>setTimeout(r,500))`);
  c = await clips(); const lead = c.find((x) => x.track === 'Voice').at;
  ok('an intro moves the sound along', lead > 1 && near(c[0].length, 3.5 + lead, 0.1), c);
  await js(`${id('undo')}.click(); ${id('undo')}.click(); await new Promise(r=>setTimeout(r,500))`);
  c = await clips(); ok('and back', c.every((x) => near(x.length, 6, 0.05) && x.at === 0), c);
  await js(`${id('done')}.click(); await new Promise(r=>setTimeout(r,200))`);
  ok('Done closes it', await js(`return !${F}`));

  // The picture on the stage and in the export is the design's.
  const frame = (sec) => js(`const {ed}=app, x=await app.load('editor'); const c=new OffscreenCanvas(270,270).getContext('2d'); const clip=ed.project.tracks.flatMap(t=>t.clips).find(k=>k.kind==='narrative-flow'); const kind=app.registry.clipKinds.get('narrative-flow'); c.setTransform(.25,0,0,.25,0,0); kind.draw(c,clip,Math.round(${sec}*${T}),ed.project); const d=c.getImageData(0,0,270,270).data; let ink=0; for(let i=0;i<d.length;i+=4) if(Math.abs(d[i]-16)+Math.abs(d[i+1]-48)+Math.abs(d[i+2]-80)>60) ink++; return [ink,[...d.slice(0,3)]]`);
  const early = await frame(0.05), late = await frame(1.9);
  ok('the words appear as they are said', late[0] > early[0] && late[0] > 300 && late[1].join() === '16,48,80', [early, late]);
  const main = c[0].id;
  await js(`const {select}=await app.load('editor'); select(['${main}']); (await app.load('editor')).setTime?.(${2 * T}); app.setTime?.(${2 * T}); await new Promise(r=>setTimeout(r,100)); await app.run('clip.split'); await new Promise(r=>setTimeout(r,200))`);
  c = await clips(); const parts = c.filter((x) => x.kind === 'narrative-flow');
  const later = await js(`const p=app.ed.project, two=p.tracks.flatMap(t=>t.clips).filter(k=>k.kind==='narrative-flow'); const {valueAt}=await app.load('model'); return two.map(k=>[valueAt(k.data.clock,0)/${T},k.at/${T}])`);
  ok('a cut keeps each part in its place in the chapter', parts.length === 2 && later.every(([a, b]) => near(a, b, 0.01)), later);
  await js("await app.run('edit.undo'); await new Promise(r=>setTimeout(r,200))");

  // The chapter comes again: longer, with new sound.
  await js("await app.run('file.save')");
  send('two', { totalSec: 7, title: 'One', sounds: [{ id: 'voice', name: 'Voice', voice: true, path: at('voice-2.wav') }, { id: 'track-1', name: 'Music', voice: false, path: at('music.wav') }], lines: [line(0, 'narrator', 'The rain had stopped.', 0, 2), line(1, 'mara', 'Are you coming?', 2.5, 4), line(2, 'narrator', 'It has been read now.', 4.5, 7)], design: { sizeKey: 'landscape_16_9' } });
  const again = () => js(`const {openProject}=await app.load('editor'); const {project,path}=app.ed; openProject(project,path); const {busy}=await app.load('loading'); for (let i=0, free=0; i<200 && free<8; i++) { await new Promise(r=>setTimeout(r,200)); free = busy() ? 0 : free + 1; }`);
  await again();
  c = await clips();
  ok('new takes come in', await js("const p=app.ed.project,k=p.ext['narrative-flow']; return k.stamp==='two' && k.lines[2].text==='It has been read now.' && /voice-2/.test(p.media.find(m=>m.id===k.sounds[0].media).path)"), c);
  ok('the clips follow, the design stays as edited here', near(c[0].length, 7, 0.05) && near(c.find((x) => x.track === 'Voice').length, 7, 0.05) && (await js("return app.ed.project.size.join()+app.ed.project.rate.join()")) === '1080,108025,1', [c, await js('return [app.ed.project.size,app.ed.project.rate]')]);
  ok('the editor stays closed', await js(`return !${F}`));
  ok('one undo', await js("await app.run('edit.undo'); return app.ed.project.ext['narrative-flow'].stamp==='one'")); await js("await app.run('edit.redo')");

  // Export.
  const out = await js("const m=await import('/ext/format-mp4/index.js'); return m.save({codec:'h264',size:'0.25',quality:'0.05',sound:true})");
  ok('exports', !!out && fs.existsSync(out), [out, await box()]);
  if (out) {
    const said = ff('-i', out, '-af', 'volumedetect', '-f', 'null', '-'), long = /Duration: 00:00:(\d+\.\d+)/.exec(said);
    ok('as long as the chapter, with its voice', long && near(Number(long[1]), 7, 0.2) && Number(/max_volume: (-?[\d.]+)/.exec(said)?.[1]) > -30, long?.[0]);
  }
  await js("await app.run('narrative-flow.edit')"); ok('and opens again from the menu', await ready());
  ok('no permanent notes', !(await js(`return ${D}.querySelectorAll('.vf-hint').length`)));
  await js(`${F}.contentWindow.dispatchEvent(new Event('blur')); ${id('done')}.click()`);
});
