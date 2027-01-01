// An agent saving: the project, the video, the sound, a frame and subtitles go
// where it says with no window to press Save in; nothing there is written over
// unasked, and nothing goes where programs keep their files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.NO_EXPORT_DIR = '1';
const { start, js, ok, run, wait, box, press } = await import('./copy.mjs');

const to = path.join(os.homedir(), `save-test-${process.pid}`), at = (f) => path.join(to, f), size = (f) => { try { return fs.statSync(at(f)).size; } catch { return 0; } };
try {
  await run(async () => {
    await start();
    const call = (name, input) => js(`const r = await (await app.load('claude-tools')).runTool('${name}', ${JSON.stringify(input)}); return { bad: !!r.isError, text: r.content[0].text }`);
    let r = await call('edit_clips', { actions: [{ do: 'add', kind: 'text', at: '0s', length: '1s' }] });
    // A volume is a multiple, not a percentage: 100 made every sound a roar.
    const own = await js("return app.ed.project.tracks.flatMap((x) => x.clips)[0].id"), volume = (gain) => js(`const t=await app.load('claude-tools'); const x=await t.runTool('edit_clips',{actions:[{do:'set',id:'${own}',gain:${JSON.stringify(gain)}}]}); return [!!x.isError, app.ed.project.tracks.flatMap((x) => x.clips)[0].gain]`);
    const loud = await volume(100), keyed = await volume({ keys: [['0s', 1], ['0.5s', 45]] }), half = await volume(0.5); ok('a volume given as a percentage is refused', loud[0] && loud[1] === 1 && keyed[0] && keyed[1] === 1 && !half[0] && half[1] === 0.5, [loud, keyed, half]);
    ok('something to export', !r.bad, r);
    r = await call('run_command', { id: 'file.save-as' });
    ok('a save window is not opened for it', r.bad && /save_file/.test(r.text), r);
    r = await call('save_file', { file: at('new folder/film.mp4'), options: { Quality: 'Small File', Audio: false } });
    ok('exports the video', !r.bad && size('new folder/film.mp4') > 1000, r);
    ok('nothing left open', !(await box()), await box());
    r = await call('save_file', { file: at('frame.png') });
    ok('exports a frame', !r.bad && size('frame.png') > 100, r);
    r = await call('save_file', { file: at('film.mp4'), options: { Quality: 'Enormous' } });
    ok('a setting it has not got is told', r.bad && /Small File, Good/.test(r.text) && !size('film.mp4'), r);
    r = await call('save_file', { file: at('pictures'), command: 'file.export-png-sequence', options: { Width: 320 } });
    ok('pictures into a folder', !r.bad && fs.readdirSync(at('pictures')).length > 10, r);
    r = await call('save_file', { file: at(`one.${await js("return (await app.load('brand')).EXT")}`) });
    ok('saves the project', !r.bad && /one\./.test(await js('return app.ed.path')) && !(await js('return app.ed.dirty')), r);
    const named = await js(`const e=await app.load('editor'), m=await app.load('model'); app.ed.whole.name='Untitled'; const live=e.projectName(); app.ed.whole.name='Untitled'; e.openProject(m.readProject(m.writeProject(app.ed.whole)), app.ed.path); const back=app.ed.project.name; app.ed.project.name='Untitled';
      const q=await import('/ext/export-queue/dialog.js'); await (await import('/ext/export-queue/run.js')).formats(); (await app.load('commands')).run('file.export-media'); let d; for(let i=0;i<60&&!d;i++){await new Promise(r=>setTimeout(r,50)); d=document.querySelector('dialog.xq input[type=text]')} const shown=d?.value; d?.closest('dialog').close(); app.ed.project.name='one'; return [live, back, shown]`);
    ok('a video is named after the saved project', named?.every((x) => x === 'one'), named);
    r = await call('save_file', { file: 'beside.png' });
    ok('a bare name goes beside it', !r.bad && size('beside.png') > 100, r);
    r = await call('save_file', { file: path.join(os.homedir(), 'AppData', 'Roaming', 'x.png') });
    ok('not where programs keep theirs', r.bad && /Programs keep/.test(r.text), r);

    fs.writeFileSync(at('mine.png'), 'mine');
    for (const [answer, kept] of [['Cancel', true], ['Replace', false]]) {
      const going = call('save_file', { file: at('mine.png') });
      for (let i = 0; i < 50 && !/already exists/.test(await box()); i++) await wait(100);
      ok('asks before replacing', /mine\.png already exists/.test(await box()), await box());
      await press(answer); r = await going;
      ok(`${answer}: ${kept ? 'kept' : 'replaced'}`, (size('mine.png') === 4) === kept && r.bad === kept, r);
    }
  });
} finally { fs.rmSync(to, { recursive: true, force: true }); }
