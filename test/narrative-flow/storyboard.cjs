// Shots: laying them out, pushing and snapping, and how one gives way to the next.
'use strict';

module.exports = async (t) => {
  const { ok, js, until, answer, clean, near } = t;
  const { start, load, sees, kept, save, like, importPictures, undo } = require('./common.cjs')(t);
  await start({ background: { kind: 'colour', colour: '#000000' }, defaultStyle: { box: { x: 0.02, y: 0.8, w: 0.3, h: 0.18 } } }, [
    { text: 'The rain had stopped by morning.', takes: [5] },
    { text: 'The road was empty again.', takes: [4.5] },
  ]); // 10 s
  const shots = (f) => f.elements.filter((e) => e.role === 'storyboard').map((e) => [e.start, e.end]);
  const laid = (want, eps = 0.06) => (f) => { const s = shots(f).sort((a, b) => a[0] - b[0]); return s.length === want.length && want.every(([a, b], i) => near(s[i][0], a, eps) && near(s[i][1] == null ? 10 : s[i][1], b, eps)); };
  const names = "return V.rows('anlist').map((r) => r.name).join()";
  const choose = (n) => js(`T.click(V.id('anlist').querySelectorAll('.vf-el')[${n}]); await T.frame();`);
  const bar = (n) => `.vf-bar-shot[data-el="\${V.rows('anlist')[${n}].id}"]`;
  const pull = (n, edge, sec) => `await T.drag(\`${bar(n)}${edge ? ` [data-edge=${edge}]` : ''}\`, ${sec} * V.pps())`;
  const [red, green, blue] = await importPictures([['red.png', 160, 90, '#ff0000'], ['green.png', 160, 90, '#00ff00'], ['blue.png', 160, 90, '#0000ff']]);

  console.log(' laying them out');
  await kept('the first starts at the beginning', `V.id('an-story').click(); V.set('Asset', '${red}');`, (f) => laid([[0, 3]])(f) && f.elements[0].width === 1920 && f.elements[0].fit === 'cover' && f.elements[0].transition.type === 'dissolve', shots);
  await kept('the next follow on', `V.id('an-story').click(); V.set('Asset', '${green}'); V.id('an-story').click(); V.set('Asset', '${blue}');`, laid([[0, 3], [3, 6], [6, 9]]), shots);
  await kept('the last takes what is left', "V.id('an-story').click()", laid([[0, 3], [3, 6], [6, 9], [9, 10]]), shots);
  await undo();
  await sees('they are numbered in order', names, (s) => s === 'Shot 1 - red.png,Shot 2 - green.png,Shot 3 - blue.png');
  await sees('on one track, each hand-over marked', "return [[...document.querySelectorAll('.vf-track-name')].map((n) => n.textContent).join(), [...document.querySelectorAll('.vf-bar-trans')].map((b) => b.title).join(), V.bars('.vf-bar-trans')]", ([n, s, b]) => n === 'Storyboard' && s === 'Fade,Fade' && near(b[0].start, 2.4, 0.03) && near(b[0].dur, 0.6, 0.03));
  await sees('they play one after another', 'return [1, 4, 7, 9.5].map((s) => { V.scrub(s); return V.px(1700, 100); })', ([a, b, c, d]) => like(a, [255, 0, 0]) && like(b, [0, 255, 0]) && like(c, [0, 0, 255]) && like(d, [0, 0, 0]));
  await sees('fading into each other', 'V.scrub(2.7); return V.px(1700, 100)', ([r, g]) => r > 20 && r < 235 && g > 20 && g < 235);

  console.log(' moving them');
  await kept('stretching one pushes the next', pull(0, 'r', 1), laid([[0, 4], [4, 6], [6, 9]]), shots);
  await kept('from the other side too', pull(1, 'l', -2), laid([[0, 2], [2, 6], [6, 9]]), shots);
  await kept('an edge near another clicks onto it', "V.id('zoom-fit').click(); " + pull(1, 'r', -2) + '; ' + pull(2, 'l', -1.95), laid([[0, 2], [2, 4], [4, 9]], 0.02), shots);
  await kept('one moved over keeps its length, the others give way', pull(1, '', 1), laid([[0, 2], [3, 5], [5, 9]]), shots);
  await kept('and never vanish', pull(1, 'r', 5), (f) => shots(f).every(([a, b]) => (b == null ? 10 : b) - a >= 0.19), shots);
  await undo();
  await kept('in either direction', pull(2, 'l', -9), (f) => shots(f).every(([a, b]) => (b == null ? 10 : b) - a >= 0.19), shots);
  await undo();
  await kept('the first can be moved to the end', `${pull(2, 'r', 0)}; ${pull(0, '', 8)}`, (f) => { const e = f.elements.find((x) => x.asset === red); return near(e.end, 10, 0.05) && near(e.start, 8, 0.05); }, shots);
  await sees('and is numbered there', names, (s) => s === 'Shot 1 - green.png,Shot 2 - blue.png,Shot 3 - red.png');
  await undo();
  await choose(1);
  await kept('typed times push as well', "V.set('To', '7')", laid([[0, 2], [3, 7], [7, 9]]), shots);
  await kept('one can be set apart', "V.set('Separate from the sequence', true)", (f) => f.elements[1].separate === true, shots);
  await sees('on a track of its own', "return document.querySelectorAll('.vf-track-name').length", (n) => n === 2);
  await kept('it then pushes nothing', "V.set('To', '9')", (f) => near(f.elements[1].end, 9) && near(f.elements[2].start, 7, 0.05), shots);
  await kept('until it goes back in', "V.set('Separate from the sequence', false)", (f) => near(f.elements[2].start, 9, 0.05), shots);
  await kept('with no end it runs to the last moment', "V.set('To', '')", (f) => f.elements[1].end === null, shots);
  clean();

  console.log(' giving way');
  await start({ ...(await save()), elements: [
    ...[[0, 3, red], [3, 6, green], [6, null, blue]].map(([start0, end, asset], i) => ({ id: `s${i}`, kind: 'animation', role: 'storyboard', asset, x: 960, y: 540, width: 1920, height: 1080, origin: 'c,m', fit: 'cover', layer: -5, opacity: 1, start: start0, end, name: '', anims: {}, mask: {}, stroke: {}, transition: { type: 'wipe', duration: 1, direction: 'left' } })),
  ] }, [{ text: 'The rain had stopped by morning.', takes: [5] }, { text: 'The road was empty again.', takes: [4.5] }]);
  await choose(0);
  const files = await js("return [...V.field('Asset').options].map((o) => o.value).filter(Boolean)");
  ok('the pictures are still listed', files.length === 3);
  // The files belong to the chapter they were brought into, so they come in again.
  const again = await importPictures([['r.png', 160, 90, '#ff0000'], ['g.png', 160, 90, '#00ff00'], ['b.png', 160, 90, '#0000ff']]);
  for (const [i, a] of again.entries()) { await choose(i); await js(`V.set('Asset', '${a}')`); }
  await choose(0);
  const TWO = 'V.scrub(2.5); return [V.px(200, 100), V.px(1700, 100)]';
  await sees('a wipe uncovers the next one', TWO, ([a, b]) => like(a, [0, 255, 0]) && like(b, [255, 0, 0]));
  await kept('from the side that is chosen', "V.set('From', 'right', 'Transition into the next shot')", (f) => f.elements[0].transition.direction === 'right', (f) => f.elements[0].transition);
  await sees('it is seen', TWO, ([a, b]) => like(a, [255, 0, 0]) && like(b, [0, 255, 0]));
  await kept('a cut has nothing to set', "V.set('Transition', 'none')", (f) => f.elements[0].transition === null, (f) => f.elements[0].transition);
  await sees('and no run-up', `${TWO.replace('return [', 'return [V.bars(\'.vf-bar-trans\').length, ')}`, ([n, a, b]) => n === 1 && like(a, [255, 0, 0]) && like(b, [255, 0, 0]));
  await kept('another kind', "V.set('Transition', 'bars'); V.set('Vertical bars', false); V.set('Bars', '4');", (f) => f.elements[0].transition.type === 'bars' && f.elements[0].transition.vertical === false && f.elements[0].transition.count === 4, (f) => f.elements[0].transition);
  await kept('ink', "V.set('Transition', 'matte:ink-splat'); V.set('Duration (s)', '2', 'Transition into the next shot');", (f) => f.elements[0].transition.matte === 'ink-splat' && f.elements[0].transition.duration === 2, (f) => f.elements[0].transition);
  const green1 = "V.scrub(2); return V.share(0, 0, 1920, 800, [0, 255, 0], 90)";
  ok('covers some of it', await until(`(() => { ${green1.replace('return ', 'const s = ')}; return s > 0.03 && s < 0.99; })()`), String(await js(green1)));
  await kept('it has a colour and a pattern of its own', "V.set('Edge colour', '#ff00ff'); V.set('Brush motion', 'drip'); V.set('Marks', '30');", (f) => { const c = f.elements[0].transition; return c.edgeColor === '#ff00ff' && c.pattern === 'drip' && c.density === 30; }, (f) => f.elements[0].transition);
  await kept('a brush of one\'s own', "V.set('Transition', 'matte:'); V.set('Duration (s)', '2', 'Transition into the next shot');", (f) => f.elements[0].transition.type === 'matte:' && f.elements[0].transition.matte === '', (f) => f.elements[0].transition);
  await sees('is asked for', "return V.options(V.field('Brush shape')).includes('Choose a brush…') && V.value('Brush shape') === ''");
  await kept('and given', `V.set('Brush shape', 'asset:${again[2]}')`, (f) => f.elements[0].transition.matte === `asset:${again[2]}`, (f) => f.elements[0].transition);
  await save();
  await load();
  ok('it is ready when the flow is opened', await until(`(() => { ${green1.replace('return ', 'const s = ')}; return s > 0.03; })()`), String(await js(green1)));
  await choose(1);
  await sees('the time a hand-over takes is said', 'return V.notes()', (s) => s.includes('The previous shot spends 0:02.0 handing over to this one.'));
  await choose(2);
  await sees('and that nothing follows the last', 'return V.notes()', (s) => s.includes('Last shot: nothing arrives over it yet.'));
  await js("V.set('Width', '900')");
  await choose(2);
  await sees('a shot smaller than the frame is pointed out', 'return V.notes()', (s) => s.includes('This shot is smaller than the frame'));
  await kept('and can be made to fill it', "V.button('Fill the frame').click()", (f) => f.elements[2].width === 1920 && f.elements[2].x === 960, (f) => f.elements[2]);
  await js("V.id('anlist').querySelectorAll('.vf-el')[0].querySelector('[data-del]').click()");
  await sees('deleting one renumbers the rest', names, (s) => s.startsWith('Shot 1 - g.png,Shot 2 - '));
  clean(/404/);

  console.log(' a very short chapter');
  await start(null, [{ text: 'One line.', takes: [1.2] }]);
  await kept('shots share it', "V.id('an-story').click(); V.id('an-story').click();", (f) => { const s = shots(f); return s.length === 2 && near(s[0][1], 0.6, 0.02) && near(s[1][0], 0.6, 0.02) && near(s[1][1], 1.2, 0.02); }, shots);
  await start(null, [{ text: 'One line.', takes: [2.5] }]);
  await kept('or halve the last one', "V.id('an-story').click(); V.id('an-story').click();", (f) => { const s = shots(f); return s.length === 2 && near(s[0][1], 1.25, 0.02) && near(s[1][0], 1.25, 0.02) && near(s[1][1], 2.5, 0.02); }, shots);
  clean();
};
