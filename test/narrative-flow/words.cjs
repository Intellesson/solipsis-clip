// Retiming words on the timeline: choosing, dragging, nudging and re-aligning them.
'use strict';

module.exports = async (t) => {
  const { ok, js, until, answer, dialogText, pick, clean, near } = t;
  const { start, sees, kept, save, undo, redo, load } = require('./common.cjs')(t);
  await start(null, [
    { text: 'The rain had stopped by morning.', takes: [3] },
    { text: '“Are you coming?”', speaker: 'mara', takes: [3] },
  ]);
  const tick = (li, wi) => `.vf-w[data-line="${li}"][data-w="${wi}"] .vf-wtick`;
  const press = (li, wi, more = {}) => js(`T.click('${tick(li, wi)}', ${JSON.stringify(more)}); await T.frame();`);
  const PICKED = "return [...document.querySelectorAll('.vf-w.picked')].map((w) => w.dataset.line + ':' + w.dataset.w).join()";
  const nudges = (f) => f.nudges;
  const same = (f, want) => Object.keys(f.nudges).sort().join() === Object.keys(want).sort().join() && Object.entries(want).every(([k, v]) => near(f.nudges[k], v, 0.02));
  // Seconds from the start of its line to a word's marker, as drawn.
  const marks = (li) => js(`const p = V.pps(); return [...document.querySelectorAll('.vf-w[data-line="${li}"]')].map((w) => (parseFloat(w.style.left) + parseFloat(w.style.width) / 2) / p)`);
  const menu = async (sel) => { await js(`T.q('${sel}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }))`); return t.menu(); };
  const measured = await marks(0);

  console.log(' choosing words');
  await press(0, 1);
  await sees('pressing a marker chooses its word', PICKED, (s) => s === '0:1');
  await press(0, 3, { shiftKey: true });
  await sees('Shift chooses up to it', PICKED, (s) => s === '0:1,0:2,0:3');
  await sees('and they are counted', "return V.text('timing')", (s) => s.startsWith('3 words selected'));
  await press(0, 2, { ctrlKey: true });
  await sees('Ctrl takes one out', PICKED, (s) => s === '0:1,0:3');
  await press(0, 5, { ctrlKey: true });
  await sees('or puts one in', PICKED, (s) => s === '0:1,0:3,0:5');
  await press(1, 0, { ctrlKey: true });
  await sees('a word of another line starts afresh', PICKED, (s) => s === '1:0');
  await js("document.body.focus(); T.key('Escape'); await T.frame();");
  await sees('Escape lets go', PICKED, (s) => s === '');

  console.log(' a band around them');
  const band = (li, from, to, more = {}) => js(`const p = V.pps(); const b = T.q('.vf-bar-text[data-line="${li}"]').getBoundingClientRect(); await T.drag('.vf-bar-text[data-line="${li}"]', ${to - from} * p, 0, ${JSON.stringify(more)}, ${from} * p / b.width, 0.9)`);
  await band(0, measured[1] - 0.1, measured[3] + 0.1);
  await sees('takes the words it crosses', PICKED, (s) => s === '0:1,0:2,0:3');
  await band(0, measured[5] - 0.1, measured[5] + 0.2, { shiftKey: true });
  await sees('and adds to them with Shift', PICKED, (s) => s === '0:1,0:2,0:3,0:5');
  await js("V.scrub(1); const l = T.q('.vf-lane[data-lane=elements]'); const r = T.q('.vf-bar-text').getBoundingClientRect(); const p = T.at(l, 0, 0.5); const y = r.top + 20; const at = (x, yy) => ({ clientX: x, clientY: yy }); l.dispatchEvent(T.ev('mousedown', at(r.right, p.clientY))); document.dispatchEvent(T.ev('mousemove', at(r.right - 20, p.clientY))); window.band = [!!document.querySelector('.vf-marquee')]; document.dispatchEvent(T.ev('mousemove', at(r.left - 5, y))); await T.frame(); document.dispatchEvent(T.ev('mouseup', at(r.left - 5, y))); await T.frame(); window.band.push(!!document.querySelector('.vf-marquee'));");
  await sees('a band begun elsewhere takes the line it reaches', PICKED, (s) => s === '0:0,0:1,0:2,0:3,0:4,0:5');
  ok('it is drawn while it is pulled', JSON.stringify(await js('return window.band')) === '[true,false]');
  // From beside the lines' names down over part of the timeline, in seconds.
  const over = (from, to, more = {}) => js(`const l = T.q('.vf-lane[data-lane=elements]').getBoundingClientRect(); const r = T.q('.vf-bar-text').getBoundingClientRect(); const p = (s, y) => ({ clientX: V.x(s), clientY: y }); T.q('.vf-lane[data-lane=elements]').dispatchEvent(T.ev('mousedown', p(${from}, l.top + l.height / 2), ${JSON.stringify(more)})); document.dispatchEvent(T.ev('mousemove', p(${to}, r.top + 20))); document.dispatchEvent(T.ev('mouseup', p(${to}, r.top + 20))); await T.frame();`);
  await over(6.6, 3.4);
  await sees('of lines side by side, the one it is over', PICKED, (s) => s === '1:0,1:1,1:2');
  await over(measured[1] - 0.1, measured[2] + 0.1, { shiftKey: true });
  await sees('with nothing left over from another line', PICKED, (s) => s === '0:1,0:2');
  await over(6.6, 2.9);
  await sees('and of two crossed, the one at the pointer', PICKED, (s) => s.startsWith('0:') || s === '');
  await over(3.1, 3.4);
  await sees('between lines it takes none', PICKED, (s) => s === '');
  await js("T.click('.vf-lane[data-lane=elements]', {}, 0.5, 0.9); await T.frame();");
  await sees('pressing an empty place lets go', PICKED, (s) => s === '');
  await js("T.click('.vf-bar-text[data-line=\"1\"]', {}, 0.5, 0.9); await T.frame();");
  await sees('pressing a line chooses it and who says it', "return [V.text('props-head'), document.querySelector('.vf-bar-text.sel').dataset.line]", ([h, l]) => h === 'Mara' && l === '1');

  console.log(' moving them');
  await kept('a word is dragged later', `await T.drag('${tick(0, 1)}', 0.2 * V.pps())`, (f) => same(f, { '0:1': 0.2 }), nudges);
  let now = await marks(0);
  ok('its marker moves, the others do not', near(now[1] - measured[1], 0.2, 0.02) && near(now[2], measured[2], 0.005), JSON.stringify([measured, now]));
  await sees('and is marked as moved', "return [document.querySelectorAll('.vf-w.nudged').length, document.querySelector('.vf-w.nudged').title, document.querySelector('.vf-reline').textContent]", ([n, title, b]) => n === 1 && /nudged \+0\.\d+s/.test(title) && b === '↺ 1');
  await press(0, 2); await press(0, 4, { shiftKey: true });
  await kept('chosen words move together', `await T.drag('${tick(0, 3)}', -0.1 * V.pps())`, (f) => same(f, { '0:1': 0.2, '0:2': -0.1, '0:3': -0.1, '0:4': -0.1 }), nudges);
  await kept('no further than their line goes', `await T.drag('${tick(0, 3)}', 50 * V.pps())`, (f) => { const d = f.nudges['0:4']; return near(measured[4] + d, 3, 0.02) && near(f.nudges['0:2'], d, 0.011); }, nudges);
  await undo(); await undo();
  await kept('Undo takes the moves back', '', (f) => same(f, { '0:1': 0.2 }), nudges);
  await redo();
  await kept('Redo makes them again', '', (f) => near(f.nudges['0:3'], -0.1, 0.02), nudges);
  await undo();
  await save();
  await load();
  now = await marks(0);
  ok('they are there after opening again', near(now[1] - measured[1], 0.2, 0.02) && near(now[3], measured[3], 0.005));
  await press(1, 1);
  await kept('the arrows move by a hundredth', "document.body.focus(); T.key('ArrowRight'); T.key('ArrowRight'); T.key('ArrowRight');", (f) => near(f.nudges['1:1'], 0.03, 0.001), nudges);
  await kept('five with Shift', "T.key('ArrowLeft', { shiftKey: true })", (f) => near(f.nudges['1:1'], -0.02, 0.001), nudges);
  await kept('and back to nothing', "T.key('ArrowRight'); T.key('ArrowRight');", (f) => !('1:1' in f.nudges), nudges);
  await kept('a word let go where it was is not moved', `await T.drag('${tick(1, 1)}', 0)`, (f) => !('1:1' in f.nudges), nudges);
  await kept('a double click puts one back', `T.q('${tick(0, 1)}').dispatchEvent(T.ev('dblclick', {}))`, (f) => same(f, {}), nudges);
  now = await marks(0);
  ok('where it was measured', now.every((x, i) => near(x, measured[i], 0.005)));
  clean();

  console.log(' the menu');
  await js("document.body.focus(); T.key('Escape');");
  let items = await menu('.vf-w[data-line="0"][data-w="3"]');
  ok('it offers what can be chosen', items.join() === 'Select this word and the rest of the line,Select the whole line', items.join());
  await pick(items[0]);
  await sees('the rest of the line', PICKED, (s) => s === '0:3,0:4,0:5');
  await menu('.vf-w[data-line="1"][data-w="2"]');
  await pick(items[1]);
  await sees('or all of it', PICKED, (s) => s === '1:0,1:1,1:2');
  await js("T.key('ArrowRight'); await T.frame();");
  await kept('moving it all', '', (f) => same(f, { '1:0': 0.01, '1:1': 0.01, '1:2': 0.01 }), nudges);
  await js(`await T.drag('${tick(0, 2)}', 0.2 * V.pps())`);
  items = await menu('.vf-w[data-line="0"][data-w="2"]');
  ok('moved words can be put back from it', items.slice(2).join('|') === 'Reset "had" to its measured position|Re-align this line (clears 1 correction)|Re-align the whole chapter (clears 4)', items.join('|'));
  await pick(items[2]);
  await kept('one of them', '', (f) => !('0:2' in f.nudges) && Object.keys(f.nudges).length === 3, nudges);
  items = await menu('.vf-bar-text[data-line="0"]');
  ok('a line with none moved only offers the chapter', items.join() === 'Re-align the whole chapter (clears 3)', items.join());
  await pick(items[0]);
  ok('which asks', (await dialogText()).includes('Clear all 3 hand corrections'));
  await answer('cancel');
  items = await menu('.vf-bar-text[data-line="1"]');
  await pick(items[0]);
  await kept('one line', '', (f) => same(f, {}), nudges);
  await js(`await T.drag('${tick(0, 2)}', 0.2 * V.pps()); await T.drag('${tick(1, 1)}', 0.2 * V.pps());`);
  await kept('the button on a line does it too', "T.click('.vf-reline[data-line=\"0\"]')", (f) => same(f, { '1:1': 0.2 }), nudges);
  items = await menu('.vf-bar-text[data-line="0"]');
  await pick(items[0]);
  await answer();
  await until("!document.querySelector('.vf-w.nudged')");
  ok('or the whole chapter', Object.keys((await save()).nudges).length === 0);
  await sees('anywhere else the usual menu is left alone', "return T.q('.vf-ruler').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))");
  clean();
};
