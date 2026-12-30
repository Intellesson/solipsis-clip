// Fix Captions: what sounds alike, a caption put right with its times kept, and
// (with the language model there) the word that was meant offered and used.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { start, js, ok, run, wait, until, T } from './copy.mjs';

const { sounds, apart, Words, questions, sift } = createRequire(import.meta.url)('../electron/likely.js');
const far = (a, b) => apart(sounds(a), sounds(b)), vocab = fs.readFileSync(new URL('../electron/likely-vocab.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean);
await run(async () => {
  ok('what sounds alike is near, what does not is far', far('here', 'hear') < 0.2 && far('write', 'right') < 0.2 && far('us', 'it') < 0.6 && far('us', 'dinosaur') > 0.8, ['us', 'it', far('us', 'it')]);
  const w = new Words(vocab), q = questions(w, ['We met Anna at 10.', "Don't tell Bob, okay?"], 1);
  ok('names, numbers and shortened words are left alone', q.map((x) => x.word).join() === 'tell,okay' && w.ids.get('[MASK]') === q[0].ids[q[0].mask], q);
  ok('words round a wrong one are not blamed', sift([{ at: 0, better: [['a', 3]] }, { at: 5, better: [['b', 9], ['c', 2]] }]).map((f) => f.better.length).join() === '1', null);
  await start();
  await js(`const C = await import('/ext/captions/index.js'), m = await app.load('model'), e = await app.load('editor'); e.openProject(m.newProject());
    const said = [['How did the whole thing begin?', 0.8], ['And would you do us again?', 4], ['Tomorrow, but I would sleep first.', 7]].flatMap(([l, at]) => l.split(' ').map((w, i) => [w, at + i * 0.3, at + 0.28 + i * 0.3])); C.place(said, 'boxed'); (await app.load('dock')).showPanel('fix-captions');`);
  await until("return document.querySelectorAll('.fc-row').length === 3");
  const row = (n) => `[...document.querySelectorAll('.fc-row')][${n}]`, before = await js("const c = (await import('/ext/fix-captions/index.js')).captions()[1]; return [c.at, c.length, JSON.stringify(c.data.say)]");
  ok('every caption is listed', (await js("return [...document.querySelectorAll('.fc-row textarea')].map((a) => a.value.replace(/\\n/g, ' '))"))?.join('|') === 'How did the whole thing begin?|And would you do us again?|Tomorrow, but I would sleep first.');
  const model = await js('return (await bridge.likely.state()).model');
  if (model) {
    const found = await until(`return [...${row(1)}.querySelectorAll('.fc-ideas button.small')].map((b) => b.textContent).join()`, 300);
    ok('“do us again” is offered as “do it again”', /^it\b/.test(found), found);
    await until("return !document.querySelector('.fc-top .quiet').textContent", 300);
    ok('and the others are left alone', await js("return document.querySelectorAll('.fc-ideas button.small').length") === found.split(',').length, null);
    await js(`${row(1)}.querySelector('.fc-ideas button.small').click()`); await wait(200);
  } else { console.log('     (no language model here: suggestions not tried)'); await js(`const a = ${row(1)}.querySelector('textarea'); a.value = 'And would you do it again?'; a.dispatchEvent(new Event('change'))`); await wait(200); }
  const after = await js("const c = (await import('/ext/fix-captions/index.js')).captions()[1]; return [c.at, c.length, JSON.stringify(c.data.say), c.data.text.replace(/\\n/g, ' '), c.name]");
  ok('put right, its times kept', after[3] === 'And would you do it again?' && after[4] === after[3] && after.slice(0, 3).join() === before.join(), after);
  await js("(await app.load('editor')).undo()"); await wait(150);
  ok('one undo brings it back', (await js(`return ${row(1)}.querySelector('textarea').value`)).includes('us'), null);
  if (model) { await until(`return ${row(1)}.querySelector('.fc-ideas .ic')`, 300); await js(`${row(1)}.querySelector('.fc-ideas .ic').click()`); await wait(200); ok('× says the word is right', await js(`return !${row(1)}.querySelector('.fc-ideas button')`), null); }
  await js(`const a = ${row(0)}.querySelector('textarea'); a.focus(); a.value = 'How did it all begin?'; a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); if (!document.hasFocus()) ${row(1)}.querySelector('textarea').dispatchEvent(new FocusEvent('focus'));`); await wait(200);
  const typed = await js(`return [(await import('/ext/fix-captions/index.js')).captions()[0].data.text, document.activeElement === ${row(1)}.querySelector('textarea'), app.ed.t]`);
  ok('typed over, Enter goes on to the next', typed[0] === 'How did it all begin?' && typed[1] && Math.abs(typed[2] - 4 * T) < T / 10, typed);
  const agent = await js("const t = await app.load('claude-tools'), id = (await import('/ext/fix-captions/index.js')).captions()[2].id, a = await t.runTool('fix_captions', { action: 'fix', fixes: [{ id, text: 'Tomorrow, but I’d sleep first.' }] }), b = await t.runTool('fix_captions', { action: 'fix', fixes: [{ id: 'c999', text: 'x' }] }); return [a.isError, b.isError, (await t.runTool('fix_captions', { action: 'check' })).content[0].text]");
  ok('agents can check and fix', !agent[0] && agent[1] && agent[2].includes('I’d sleep'), agent);
});
