// Pictures timed by the narration: backgrounds, characters and their turns.
'use strict';

module.exports = async (t) => {
  const { ok, js, until, answer, build, clean, near } = t;
  const { start, load, sees, kept, save, like, importPictures, undo, DRY } = require('./common.cjs')(t);
  await start({ background: { kind: 'colour', colour: '#000000' }, defaultStyle: { box: { x: 0.02, y: 0.8, w: 0.3, h: 0.18 } } }, [
    { text: 'The rain had stopped by morning.', takes: [2] },          // 0-2
    { text: '“Are you coming?”', speaker: 'mara', takes: [1.5] },      // 2.5-4
    { text: 'The road was empty again.', takes: [2] },               // 4.5-6.5
    { text: '“Hello?”', speaker: 'mara', takes: [1.5] },               // 7-8.5
  ]);
  const [blue, green, red] = await importPictures([['blue.png', 160, 90, '#0000ff'], ['green.png', 100, 100, '#00ff00'], ['red.png', 100, 100, '#ff0000']]);
  const els = (f) => f.elements;
  const bars = (want, eps = 0.06) => (b) => b.length === want.length && want.every(([s, d], i) => near(b[i].start, s, eps) && near(b[i].dur, d, eps));

  console.log(' a background');
  let f = await kept('it fills the frame behind the words', `V.id('an-bg').click(); V.set('Asset', '${blue}');`, ({ elements: [e] }) => e.role === 'background' && e.width === 1920 && e.height === 1080 && e.x === 960 && e.fit === 'cover' && e.asset === blue && e.layer < 0, els);
  await sees('for the whole video', "V.scrub(2.25); const a = V.px(1700, 200); return [a, V.bars('.vf-bar-an'), V.notes()]", ([p, b, n]) => like(p, [0, 0, 255]) && b.length === 1 && near(b[0].dur, 8.5, 0.05) && n.includes('The whole video, 0:00.0 to 0:08.5'));
  await sees('with a track of its own', "return [...document.querySelectorAll('.vf-track-name')].map((n) => n.textContent + n.classList.contains('sel')).join()", (s) => s === 'Background animationtrue');
  await js("V.id('lane-heads').querySelector('[data-lane=text]').click(); T.click('.vf-bar-an');");
  await sees('its bar chooses it', "return V.text('props-head')", (h) => h === 'Background animation');
  await js("V.id('lane-heads').querySelector('[data-lane=text]').click(); T.click('.vf-track-name');");
  await sees('so does its name', "return [V.text('props-head'), V.rows('anlist')[0].sel]", ([h, s]) => h === 'Background animation' && s);

  console.log(' a character');
  f = await kept('starts as whoever speaks most, fading in and out', "V.id('an-char').click()", ({ elements: [, e] }) => e.role === 'character' && e.character === 'narrator' && e.anims.enter[0].type === 'fade_in' && e.anims.exit[0].type === 'fade_out', els);
  await sees('with a bar for each turn', "return V.bars('.vf-bar-an.vf-role-character')", bars([[0, 2.8], [3.7, 3.6]]));
  await sees('the choice puts speakers first', "return V.options(document.querySelector('.vf-an-who')).join()", (s) => s === 'Pick a character,Narrator,Mara,Tom (silent here)');
  await kept('another can be picked in the list', `T.set('.vf-an-who', 'mara'); V.set('Asset', '${green}');`, (x) => x.elements[1].character === 'mara' && x.elements[1].asset === green, els);
  await sees('the turns are listed', 'return V.notes()', (s) => s.includes('2 turns: 0:01.7-0:04.8, 0:06.2-0:08.5.'));
  const HER = 'return V.px(300, 500)';
  await sees('she is up while she speaks', `V.scrub(3.2); ${HER}`, (p) => like(p, [0, 255, 0]));
  await sees('and gone when she does not', `V.scrub(5.5); ${HER}`, (p) => like(p, [0, 0, 255]));
  await kept('or picked in the panel', "V.set('Character', 'tom')", (x) => x.elements[1].character === 'tom', els);
  await sees('who may say nothing', 'return V.notes()', (s) => s.includes('Tom does not speak in the trimmed range, so this never plays.'));
  await js("V.set('Character', '')");
  await sees('nobody is possible too', "return [V.notes(), document.querySelectorAll('.vf-track-name')[1].textContent]", ([n, s]) => n.includes('No character picked.') && s === 'Character (none picked)');
  await js("V.set('Character', 'mara')");

  console.log(' one turn on its own');
  await js('V.scrub(5.5)');
  const NOTE = "return [V.field('Independent').disabled, V.field('Independent').checked, document.getElementById('vf-an-indep-note').textContent]";
  await sees('there is none between turns', NOTE, ([off, on, n]) => off && !on && n === 'The playhead is not in one of its turns');
  await js('V.scrub(3.2)');
  await sees('in one it is offered', NOTE, ([off, on, n]) => !off && !on && n === 'Turn at 0:01.7 - 0:04.8');
  await sees('until then nothing is set by hand', "return [V.bars('.vf-bar-hand').length, V.bars('.vf-bar-an.vf-role-character').length].join()", (s) => s === '0,2');
  await kept('ticking it changes nothing yet', "V.field('Independent').click()", (x) => { const tn = x.elements[1].turns; return Object.keys(tn).join() === '1' && near(tn[1].start, 1.7, 0.03) && near(tn[1].end, 4.8, 0.03); }, (x) => x.elements[1].turns);
  await sees('the panel is now about this turn', "return [V.text('props-head'), document.getElementById('vf-an-indep-note').textContent]", ([h, n]) => h === 'Character animation · this turn' && n.endsWith('edits here apply to this turn only'));
  await kept('its picture can differ', `V.set('Asset', '${red}')`, (x) => x.elements[1].asset === green && x.elements[1].turns[1].asset === red, els);
  await sees('only in this turn', `V.scrub(3.2); const a = V.px(300, 500); V.scrub(7.8); return [a, V.px(300, 500)]`, ([a, b]) => like(a, [255, 0, 0]) && like(b, [0, 255, 0]));
  await sees('and the panel goes back to the rest', "return [V.text('props-head'), V.value('Asset')]", ([h, a]) => h === 'Character animation' && a === green);
  await js('V.scrub(3.2)');
  await kept('so can its shadow and movements', "V.set('Drop shadow', true); V.button('+ Add loop').click();", ({ elements: [, e] }) => e.turns[1].shadow.on === true && !(e.shadow && e.shadow.on) && e.turns[1].anims.loop.length === 1 && e.anims.loop.length === 0 && e.turns[1].anims.enter.length === 1, (x) => x.elements[1]);
  await kept('but it is the same person in the same place', "V.set('X', '500')", (x) => x.elements[1].x === 500 && x.elements[1].turns[1].x === undefined, els);
  await js("V.id('zoom-fit').click()");
  await kept('its bar moves', "await T.drag('.vf-bar-hand', 0.5 * V.pps())", (x) => near(x.elements[1].turns[1].start, 2.2, 0.05) && near(x.elements[1].turns[1].end, 5.3, 0.05), (x) => x.elements[1].turns);
  await kept('and is trimmed', "await T.drag('.vf-bar-hand [data-edge=l]', -1 * V.pps()); await T.drag('.vf-bar-hand [data-edge=r]', 0.5 * V.pps());", (x) => near(x.elements[1].turns[1].start, 1.2, 0.08) && near(x.elements[1].turns[1].end, 5.8, 0.08), (x) => x.elements[1].turns);
  await sees('the other turn keeps following her voice', "return V.bars('.vf-bar-an.vf-role-character').length", (n) => n === 1);
  await kept('unticked, it follows her voice again', "V.scrub(3.2); V.field('Independent').click();", (x) => !x.elements[1].turns, (x) => x.elements[1]);
  clean();

  console.log(' what it plays as');
  await kept('a character can become an image', "V.set('Plays as', 'image')", (x) => x.elements[1].role === 'image', els);
  await sees('with a bar that is timed by hand', "return V.bars('.vf-bar-image')", bars([[0, 8.5]]));
  await kept('dragged like any other', "await T.drag('.vf-bar-image [data-edge=r]', -3 * V.pps())", (x) => near(x.elements[1].end, 5.5, 0.05), els);
  await kept('or a shot, which fills the frame', "V.set('Plays as', 'storyboard')", ({ elements: [, e] }) => e.role === 'storyboard' && e.width === 1920 && e.x === 960 && e.fit === 'cover' && e.transition.type === 'dissolve', els);
  await kept('an image is added at two fifths', "V.id('an-image').click()", ({ elements: [, , e] }) => e.role === 'image' && e.width === 768 && e.height === 432, els);
  await sees('the list groups them', "return [...document.querySelectorAll('.vf-an-group-head')].map((h) => h.textContent).join()", (s) => s === 'Background,Storyboard,Image');
  await kept('one can be locked', "V.id('anlist').querySelectorAll('[data-lock]')[2].click()", (x) => x.elements[2].locked, els);
  await kept('and they are unlocked together', "V.button('Unlock all animations (1)', V.id('anlist')).click()", (x) => !x.elements[2].locked, els);
  await js("V.id('anlist').querySelectorAll('[data-del]')[2].click()");
  await kept('one can be deleted', '', (x) => x.elements.length === 2, els);
  await undo();
  await kept('and brought back', '', (x) => x.elements.length === 3, els);
  clean();

  console.log(' many turns, and nobody');
  await start(null, Array.from({ length: 14 }, (x, i) => ({ text: i % 2 ? '“Yes.”' : 'She waited.', speaker: i % 2 ? 'mara' : 'narrator', takes: [0.4] })), DRY);
  await js("V.id('an-char').click()");
  await sees('only the first few are written out', 'return V.notes()', (s) => /^.*7 turns: ([^,]+, ){6}\.{4} The bars/.test(s));
  await sees('all are on the lane', "return V.bars('.vf-bar-an').length", (n) => n === 7);
  await build([{ text: 'One line.', takes: [1] }], DRY, { characters: [] });
  await load();
  await js("V.id('an-char').click()");
  await until("document.querySelector('.vf-an-who')");
  await sees('a book with no characters says so', "return [V.notes(), V.options(document.querySelector('.vf-an-who')).join()]", ([n, o]) => n.includes('This book has no characters yet') && o === 'Pick a character');
  ok('and it is still kept', (await save()).elements.length === 1);
  clean();
};
