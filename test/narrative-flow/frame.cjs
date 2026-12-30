// Working on the picture itself: the text box, the words, zooming, and the frame's size.
'use strict';

module.exports = async (t) => {
  const { ok, js, until, clean, near } = t;
  const { start, sees, kept, save, like, undo, LINES } = require('./common.cjs')(t);
  const lines = LINES.map((l, i) => (i === 0 ? { ...l, gapAfter: 2 } : l)); // 0-2, 4-5.5, 6-8
  await start({ background: { kind: 'colour', colour: '#000000' } }, lines);
  const box = (f) => f.defaultStyle.box;
  const at = (b, x, y, w, h) => near(b.x, x, 0.006) && near(b.y, y, 0.006) && near(b.w, w, 0.006) && near(b.h, h, 0.006);

  console.log(' the text box');
  await js('V.scrub(1)');
  await sees('the pointer says what can be done', 'return [[960, 700], [154, 540], [1766, 540], [960, 130], [960, 950], [154, 130], [1766, 950], [1766, 130], [154, 950], [40, 40]].map(([x, y]) => V.hover(x, y))', (c) => c.join() === 'move,ew-resize,ew-resize,ns-resize,ns-resize,nwse-resize,nwse-resize,nesw-resize,nesw-resize,default');
  await kept('the left edge is dragged', 'await V.drag(154, 540, 384, 540)', (f) => at(box(f), 0.2, 0.12, 0.72, 0.76), box);
  await kept('the right edge', 'await V.drag(1766, 540, 1344, 540)', (f) => at(box(f), 0.2, 0.12, 0.5, 0.76), box);
  await kept('the top edge', 'await V.drag(860, 130, 860, 324)', (f) => at(box(f), 0.2, 0.3, 0.5, 0.58), box);
  await kept('the bottom edge', 'await V.drag(860, 950, 860, 756)', (f) => at(box(f), 0.2, 0.3, 0.5, 0.4), box);
  await kept('two at once by a corner', 'await V.drag(1344, 756, 1536, 864)', (f) => at(box(f), 0.2, 0.3, 0.6, 0.5), box);
  await sees('the panel follows', "return ['Left %', 'Top %', 'Width %', 'Height %'].map((k) => V.value(k)).join()", (s) => s === '20,30,60,50');
  await kept('the inside moves it', 'await V.drag(960, 580, 768, 472)', (f) => at(box(f), 0.1, 0.2, 0.6, 0.5), box);
  await kept('no further than the frame', 'await V.drag(960, 500, 5000, 3000)', (f) => at(box(f), 0.4, 0.5, 0.6, 0.5), box);
  await kept('it cannot be narrower than a word', 'await V.drag(768, 800, 3000, 800)', (f) => near(box(f).w, 0.08, 0.001) && near(box(f).x, 0.92, 0.001), box);
  await kept('or flatter than a line', 'await V.drag(1840, 540, 1840, 3000)', (f) => near(box(f).h, 0.06, 0.001), box);
  for (let i = 0; i < 9; i += 1) await undo();
  await kept('nine Undos put it back', '', (f) => at(box(f), 0.08, 0.12, 0.84, 0.76), box);

  console.log(' one line on its own');
  await sees('off, and offered', 'return [V.id(\'independent\').checked, V.id(\'independent\').disabled]', ([on, off]) => !on && !off);
  await kept('ticking it changes nothing yet', "V.id('independent').click()", (f) => at(f.lineBoxes[0], 0.08, 0.12, 0.84, 0.76), (f) => f.lineBoxes);
  await kept('dragging then moves this line only', 'await V.drag(1766, 540, 960, 540)', (f) => at(f.lineBoxes[0], 0.08, 0.12, 0.42, 0.76) && at(box(f), 0.08, 0.12, 0.84, 0.76), (f) => [f.lineBoxes, box(f)]);
  const FIELDS = "return ['Left %', 'Top %', 'Width %', 'Height %'].map((k) => V.value(k)).join()";
  await sees('and the panel shows its place', FIELDS, (s) => s === '8,12,42,76');
  await kept('so does typing', "V.set('Top %', '40')", (f) => near(f.lineBoxes[0].y, 0.4, 1e-6) && near(box(f).y, 0.12, 1e-6), (f) => f.lineBoxes);
  await js('V.scrub(3)');
  await sees('between lines there is none to set apart', "return [V.id('independent').disabled, V.id('independent').checked, V.id('independent').parentElement.title]", ([off, on, s]) => off && !on && s === 'No line is on screen at the playhead');
  await js('V.scrub(4.7)');
  await sees('the next line is not', "return !V.id('independent').checked && !V.id('independent').disabled");
  await sees('and the panel shows its style\'s place', FIELDS, (s) => s === '8,12,84,76');
  await js('V.scrub(1)');
  await sees('the first still is', "return V.id('independent').checked");
  await sees('with its place back in the panel', FIELDS, (s) => s === '8,40,42,76');
  await kept('unticking joins it to its style again', "V.id('independent').click()", (f) => !Object.keys(f.lineBoxes).length, (f) => f.lineBoxes);
  clean();

  console.log(' whose box it is');
  const SQUARE = { id: 'sq', kind: 'rect', x: 1700, y: 150, width: 200, height: 200, origin: 'c,m', fill: '#00ff00', opacity: 1, layer: 0, start: 0, end: null, stroke: { width: 0 }, anims: {}, mask: { shape: '' }, name: 'Square' };
  await start({
    background: { kind: 'colour', colour: '#000000' },
    defaultStyle: { box: { x: 0.05, y: 0.05, w: 0.4, h: 0.4 }, enter: { type: 'none' } },
    characters: { mara: { box: { x: 0.55, y: 0.55, w: 0.4, h: 0.4 } } },
    elements: [SQUARE, { ...SQUARE, id: 'far', name: 'Far', x: 2100, y: 900, width: 200, height: 100, fill: '#0000ff' }, { ...SQUARE, id: 'low', name: 'Low', x: -150, y: 900, width: 200, height: 100, locked: true }, { ...SQUARE, id: 'late', name: 'Late', x: 2100, y: 300, start: 7, end: 8 }],
  }, lines);
  await js('V.scrub(4.7)');
  await sees('another style\'s box is outlined in amber', 'return V.share(1050, 590, 780, 446, [190, 136, 53], 30)', (x) => x > 0.0005);
  await js('V.click(1400, 700)');
  await sees('and pressing it goes there', "return V.text('props-head')", (h) => h === 'Mara');
  await js('V.scrub(1); V.click(400, 300);');
  await sees('and back', "return V.text('props-head')", (h) => h === 'Default style');
  await js('V.click(1400, 900)');
  await sees('pressing nothing lets go', "return [V.text('props-head'), V.id('props').innerHTML]", ([h, p]) => h === 'Nothing selected' && p === '');
  await js("T.click(V.id('ellist').querySelector('.vf-el'))");
  await sees('with an element chosen the words are the target', 'return [V.hover(450, 270), V.hover(1400, 900), V.hover(1700, 150)]', ([on, off, el]) => on === 'pointer' && off === 'default' && el === 'default');
  await js('V.click(450, 270)');
  await sees('pressing them goes to their style', "return V.text('props-head')", (h) => h === 'Default style');
  await js("T.click(V.id('ellist').querySelector('.vf-el')); V.scrub(4.9);");
  await js('V.click(1440, 800)');
  await sees('or to the character\'s', "return V.text('props-head')", (h) => h === 'Mara');
  await js("T.click(V.id('ellist').querySelector('.vf-el')); V.click(1440, 800, { button: 2 });");
  await sees('the other mouse button leaves things alone', "return V.text('props-head')", (h) => h === 'Rectangle element');
  await js("V.scrub(3); V.click(1440, 800);");
  await sees('with no words up there is nothing to press', "return V.text('props-head')", (h) => h === 'Nothing selected');
  await js("V.id('charlist').querySelector('.vf-char').click(); const s = V.id('stage'); s.dispatchEvent(T.ev('mousedown', T.at(s, 0.01, 0.99)));");
  await sees('pressing beside the frame lets go too', "return V.text('props-head')", (h) => h === 'Nothing selected');
  clean();

  console.log(' zooming out of the frame');
  await sees('it fits at first', "return [V.text('zoom-pct'), V.id('zoom-in-c').disabled, V.id('zoom-out-c').disabled]", ([p, i, o]) => p === '100%' && i && !o);
  await js("V.scrub(4.7); V.id('charlist').querySelector('.vf-char').click(); V.id('zoom-out-c').click(); V.id('zoom-out-c').click();");
  await sees('the buttons zoom out', "return V.text('zoom-pct')", (p) => p === '64%');
  await sees('showing the space around it', 'return [V.px(-200, 100), V.px(100, 1000)]', ([out, inside]) => like(out, [0x14, 0x14, 0x18]) && like(inside, [0, 0, 0]));
  const GREEN = 'return [V.share(1990, 840, 230, 130, [56, 114, 76], 30), V.share(-260, 840, 230, 130, [78, 83, 97], 25), V.share(1990, 190, 230, 230, [56, 114, 76], 30)]';
  await sees('where things out there are outlined, locked ones grey, ones not up yet not at all', GREEN, ([far, low, late]) => far > 0.005 && low > 0.005 && late === 0);
  await js("[...V.id('ellist').querySelectorAll('.vf-el')].find((r) => r.textContent.includes('Far')).click()");
  await kept('and can be picked up', 'await V.drag(2150, 870, 1050, 870)', (f) => near(f.elements[1].x, 1000, 4) && near(f.elements[1].y, 900, 4), (f) => f.elements[1]);
  ok('zooming itself is not saved', JSON.stringify(await save()).indexOf('viewZoom') < 0);
  await js("V.id('zoom-in-c').click()");
  await sees('the other button comes back in', "return V.text('zoom-pct')", (p) => p === '80%');
  await js("V.id('zoom-pct').click()");
  await sees('the number goes back to fitting', "return V.text('zoom-pct')", (p) => p === '100%');
  const wheel = (deltaY, more) => js(`V.id('stage').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: ${deltaY}, ...${JSON.stringify(more || {})} }))`);
  await wheel(100);
  await wheel(100, { ctrlKey: true });
  await sees('Ctrl and the wheel zoom, the wheel alone does not', "return V.text('zoom-pct')", (p) => p === '80%');
  await wheel(-100, { ctrlKey: true });
  await sees('both ways', "return V.text('zoom-pct')", (p) => p === '100%');
  await js("V.id('stage').dispatchEvent(new MouseEvent('mouseenter')); document.body.focus(); for (let i = 0; i < 12; i += 1) T.key('-', { ctrlKey: true });");
  await sees('Ctrl and minus over the picture stop at 20%', "return [V.text('zoom-pct'), V.id('zoom-out-c').disabled, V.id('zoom-in-c').disabled]", ([p, o, i]) => p === '20%' && o && !i);
  await js("T.key('=', { ctrlKey: true })");
  await sees('Ctrl and plus come back', "return V.text('zoom-pct')", (p) => p === '25%');
  await js("T.key('x', { ctrlKey: true }); T.key('0', { ctrlKey: true });");
  await sees('Ctrl and 0 all the way', "return V.text('zoom-pct')", (p) => p === '100%');
  await js("V.id('stage').dispatchEvent(new MouseEvent('mouseleave'))");
  clean();

  console.log(' the size of the video');
  await kept('a tall frame', "T.set('#vf-size', 'portrait_9_16')", (f) => f.sizeKey === 'portrait_9_16', (f) => f.sizeKey);
  await sees('is tall on screen as well', "const c = V.id('canvas'); const r = c.getBoundingClientRect(); return [c.width, c.height, r.width / r.height, V.text('size-note')]", ([w, h, a, n]) => w === 1080 && h === 1920 && near(a, 9 / 16, 0.02) && n.startsWith('1080 x 1920'));
  await kept('fewer frames a second', "T.set('#vf-fps', '24');", (f) => f.fps === 24, (f) => f.fps);
  await sees('is in the estimate', "return V.text('est')", (s) => s === '192 frames · 1080x1920');
  const h = await js("return V.id('sheet').getBoundingClientRect().height");
  const TALL = "document.getElementById('vf-canvas').getBoundingClientRect().height";
  const FITS = `${TALL} <= document.getElementById('vf-stage').clientHeight`;
  const first = await js(`return ${TALL}`);
  await js("await T.drag('#vf-seam', 0, -60)");
  await sees('the line above the timeline makes it taller', "return V.id('sheet').getBoundingClientRect().height", (x) => near(x, h + 60, 2));
  await sees('and the picture shrinks to the room left', `return [${TALL}, ${FITS}]`, ([x, fits]) => near(x, first - 60, 2) && fits);
  await js("await T.drag('#vf-seam', 0, 900)");
  await sees('but never closes it', "return V.id('sheet').getBoundingClientRect().height", (x) => near(x, 120, 2));
  const was = await js(`return ${TALL}`);
  ok('and the picture grows into the room', was > first + 50 && await js(`return ${FITS}`), `${first} ${was}`);
  await t.main('window.resizeTo(1280, 640)');
  ok('when the window changes the picture takes the room there is', await until(`${TALL} < ${was - 50} && ${FITS}`));
  await t.main('window.resizeTo(1280, 940)');
  clean();
  await start({ sizeKey: 'custom', width: 801, height: 600 });
  await sees('an unlisted size from an old flow is used as it is', "const c = V.id('canvas'); return [c.width, c.height, V.text('size-note')]", ([w, x, n]) => w === 800 && x === 600 && n === '');
  clean();
};
