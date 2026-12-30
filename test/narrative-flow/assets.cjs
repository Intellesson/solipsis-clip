// The asset panel: bringing pictures in, using, replacing and removing them.
'use strict';

module.exports = async (t) => {
  const { ok, js, until, answer, dialogText, clean, near, exists } = t;
  const { start, sees, kept, save, like, undo, importPictures, load } = require('./common.cjs')(t);
  await start({ background: { kind: 'colour', colour: '#000000' } });
  const tiles = "return [...document.querySelectorAll('.vf-asset-cat')].map((d) => [d.querySelector('summary').textContent, ...[...d.querySelectorAll('.nm')].map((n) => n.textContent)].join('/')).join()";
  const tile = (name) => `[...document.querySelectorAll('.vf-asset-tile')].find((x) => x.querySelector('.nm').textContent === '${name}')`;
  const svg = (name, text) => `new File([${JSON.stringify(text)}], '${name}', { type: 'image/svg+xml' })`;
  const count = (n) => until(`document.querySelectorAll('.vf-asset-tile').length === ${n}`);

  console.log(' importing');
  await sees('there are none at first', "return V.text('asset-cats')", (s) => s === 'No assets yet - import some.');
  const [red, wide] = await importPictures([['red.png', 100, 100, '#ff0000'], ['wide.png', 1600, 400, '#00ff00', '#0000ff']], 'props');
  ok('pictures are stored with the chapter', await exists(red) && await exists(wide) && red.endsWith('/red.png'));
  await kept('with their size and category', '', (f) => f.assets.length === 2 && f.assets[1].width === 1600 && f.assets[1].height === 400 && f.assets[1].category === 'props' && f.assets[1].originalName === 'wide.png', (f) => f.assets);
  await js("V.id('asset-cat').value = ''");
  await t.choose([['sun.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ffff00"/></svg>'], ['odd.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="1em"/>'], ['torn.svg', '<svg viewBox="0 0 10 10"><rect']], "V.id('asset-import').click()");
  ok('a broken drawing is refused, and named', (await dialogText()).includes('torn.svg'));
  await answer();
  await count(4);
  let f = await kept('a drawing is made as large as the frame', '', (x) => x.assets[2].width === 1920 && x.assets[2].category === 'uncategorised', (x) => x.assets);
  ok('one with no size is listed without a picture', f.assets[3].width === 0);
  const sun = f.assets[2].filename;
  await sees('they are listed by category', tiles, (s) => s === 'props (2)/red.png/wide.png,uncategorised (2)/sun.svg/odd.svg');
  await t.choose([], "V.id('asset-import').click()");
  ok('choosing nothing adds nothing', (await save()).assets.length === 4);
  clean();

  console.log(' putting them on the picture');
  const dropAt = (file, x, y) => `V.drop(V.id('canvas'), '${file}', V.at(${x}, ${y}))`;
  await sees('a tile can be dragged', `const dt = new DataTransfer(); ${tile('red.png')}.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); return [${tile('red.png')}.draggable, dt.getData('text/flow-asset'), V.drop(V.id('canvas'), '', V.at(5, 5), 'dragover')]`, ([d, s, over]) => d && s === red && over);
  await js('V.scrub(1)');
  f = await kept('dropped on the frame it is placed there', dropAt(wide, 960, 250), ({ elements: [e] }) => e.kind === 'animation' && e.role === 'image' && e.asset === wide && near(e.x, 960, 3) && near(e.y, 250, 3) && e.width === 768 && e.height === 192, (x) => x.elements);
  await sees('and drawn', 'return [V.px(700, 200), V.px(1250, 200)]', ([a, b]) => like(a, [0, 255, 0]) && like(b, [0, 0, 255]));
  await sees('and chosen', "return [V.text('props-head'), V.rows('anlist')[0].name, V.value('Asset')]", ([h, n, a]) => h === 'Image animation' && n === 'wide.png' && a === wide);
  await kept('dropped on a picture it takes its place', dropAt(red, 700, 220), (x) => x.elements.length === 1 && x.elements[0].asset === red && x.elements[0].width === 768, (x) => x.elements);
  await kept('something else dropped does nothing', `V.drop(V.id('canvas'), '', V.at(100, 100)); ${dropAt('media/unknown.png', 100, 100)}`, (x) => x.elements.length === 1, (x) => x.elements);
  await js("V.id('el-rect').click()");
  await kept('dropped on a shape it goes on top', dropAt(wide, 960, 540), (x) => x.elements.length === 3 && x.elements[1].kind === 'rect' && x.elements[2].asset === wide, (x) => x.elements);
  await sees('the tile says how often it is used', `return [${tile('red.png')}.title, ${tile('sun.svg')}.title]`, ([, b]) => b.endsWith('not used yet'));

  console.log(' putting them on a row');
  const row = "V.id('anlist').querySelectorAll('.vf-el')[1]";
  await sees('the row lights up under it', `const a = V.drop(${row}, '${sun}', {}, 'dragover'); const on = ${row}.classList.contains('drop'); V.drop(${row}, '${sun}', {}, 'dragleave'); return [a, on, ${row}.classList.contains('drop'), V.drop(${row}, '', {}, 'dragover')]`, (s) => s.join() === 'true,true,false,false');
  await kept('dropped there it becomes that picture', `V.drop(${row}, '${sun}')`, (x) => x.elements[2].asset === sun, (x) => x.elements);
  await kept('and nothing else does', `V.drop(${row}, '')`, (x) => x.elements[2].asset === sun, (x) => x.elements);
  await kept('the panel chooses one as well', "V.set('Asset', '')", (x) => x.elements[2].asset === '', (x) => x.elements);
  await sees('an empty one asks for it', "return V.rows('anlist')[1]", (r) => r.name === 'Image (drop an asset in)' && r.note === 'Drop an asset');
  await js(`V.set('Asset', '${sun}')`);

  console.log(' replacing');
  await js("V.id('lane-heads').querySelector('[data-lane=background]').click(); V.set('Kind', 'image')");
  // The background's own picture, by way of a saved flow.
  f = await save();
  await start({ ...f, background: { ...f.background, file: red }, ending: { ...f.ending, enabled: true, background: { ...f.ending.background, kind: 'image', asset: red } } });
  await count(4);
  await sees('every use of a picture is counted', `return ${tile('red.png')}.title`, (s) => s === 'red.png - used in 3 places');
  await t.choose([], `V.button('Replace', ${tile('red.png')}).click()`);
  await t.choose([['blue.png', 300, 200, '#0000ff']], `V.button('Replace', ${tile('red.png')}).click()`);
  ok('the new one takes over the tile', await until(`!!${tile('blue.png')} && !${tile('red.png')}`));
  f = await kept('and every place it was used', '', (x) => { const b = x.assets[0]; return b.originalName === 'blue.png' && b.width === 300 && b.category === 'props' && x.elements[0].asset === b.filename && x.background.file === b.filename && x.ending.background.asset === b.filename; }, (x) => [x.assets, x.background, x.ending]);
  await sees('it is what is drawn', 'return V.px(20, 1060)', (p) => like(p, [0, 0, 255]));
  await t.choose([['odd2.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>']], `V.button('Replace', ${tile('blue.png')}).click()`);
  ok('one with no size takes over too', await until(`!!${tile('odd2.svg')}`) && (await save()).assets[0].width === 0);
  await undo();
  await undo();
  await kept('Undo brings the old one back', '', (x) => x.assets[0].filename === red && x.background.file === red, (x) => x.assets);
  clean(/404/);

  console.log(' removing');
  await start({ background: { kind: 'colour', colour: '#000000' } });
  const [green] = await importPictures([['green.png', 100, 100, '#00ff00']]);
  await js(`V.scrub(1); ${dropAt(green, 960, 250)};`);
  await save();
  await load();
  await js(`V.scrub(1); V.button('Remove', ${tile('green.png')}).click();`);
  ok('it asks, and says where it is used', (await dialogText()).includes('1 place using it will show as missing'));
  await answer('cancel');
  ok('Cancel keeps it', (await save()).assets.length === 1);
  await js(`V.button('Remove', ${tile('green.png')}).click()`);
  await answer();
  await count(0);
  await kept('it goes from the panel, its places stay', '', (x) => x.assets.length === 0 && x.elements[0].asset === green, (x) => x.assets);
  ok('and the file is kept', await exists(green));
  await sees('the picture shows a gap where it was', "return [V.rows('anlist')[0].note, V.rows('anlist')[0].name, V.share(910, 200, 100, 30, [0, 255, 0]), V.px(925, 215).some((v) => v > 5)]", ([a, b, g, tint]) => a === 'Missing image' && b === 'Missing image' && g === 0 && tint);
  await save();
  await load();
  await sees('still there after opening again', "return V.rows('anlist')[0].name", (s) => s === 'Missing image');
  clean();
};
