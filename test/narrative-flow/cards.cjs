// The intro and the ending: switching them on, their panel, what is on them, and their time.
'use strict';

module.exports = async (t) => {
  const { ok, js, until, answer, clean, near } = t;
  const { start, load, sees, kept, save, like, importPictures, undo } = require('./common.cjs')(t);
  await start({ background: { kind: 'colour', colour: '#202020' }, defaultStyle: { box: { x: 0.02, y: 0.8, w: 0.3, h: 0.18 } } }, [
    { text: 'The rain had stopped by morning.', takes: [2] }, { text: 'The road was empty again.', takes: [2] }]); // 4.5 s
  const TIMES = "return [V.text('time'), V.text('dur'), V.text('range-note')]";
  const [red] = await importPictures([['red.png', 160, 90, '#ff0000']]);
  const own = (key) => (f) => f.elements.filter((e) => e.scope === key).map((e) => [e.role || e.kind, e.x, e.y, e.start, e.end]);

  for (const key of ['ending', 'intro']) {
    const intro = key === 'intro'; const name = intro ? 'Intro' : 'Ending'; const p = intro ? 'in' : 'end';
    const list = intro ? 'inlist' : 'endlist';
    // The card is on from `from`, on the clock where the narration starts at 0.
    const mid = (len) => (intro ? -len / 2 : 4.5 + len / 2);
    const card = (f) => f[key];
    const cardBar = `.vf-bar-${key}`;
    console.log(` the ${key}`);
    await sees('there is none at first', `return [V.id('${key}-on').checked, V.text('${list}'), V.id('${key}-sect').classList.contains('vf-card-off')]`, ([on, s, off]) => !on && s === `No ${key}.` && off);
    await kept('ticking it adds six seconds', `V.id('${key}-on').click()`, (f) => card(f).enabled && card(f).duration === 6, card);
    await sees('opens it, and goes there', `return [V.text('props-head'), ...(() => { ${TIMES} })()]`, ([h, time, dur, note]) => h === name && time === (intro ? '0:00.0' : '0:05.5') && dur === '0:10.5' && note === (intro ? '0:06.0 intro + 0:04.5 · 2 lines' : '0:04.5 · 2 lines · + 0:06.0 ending'));
    await sees('it has a bar with its hand-over', `return [V.bars('${cardBar}')[0], V.bars('.vf-trans-${key}')[0]]`, ([b, h]) => b.text === `${name} · 0:06.0 · Fade` && near(b.start, intro ? -6 : 4.5, 0.03) && near(b.dur, 6, 0.03) && near(h.start, intro ? -1 : 4.5, 0.05) && near(h.dur, 1, 0.03));
    await sees('and says when it is on', 'return V.notes()', (s) => s === (intro ? '0:00.0 to 0:06.0, leaving from 0:05.0.' : '0:04.5 to 0:10.5, on screen by 0:05.5.'));
    await kept('its colour', "V.set('Colour', '#0000ff')", (f) => card(f).background.colour === '#0000ff', card);
    await sees('covers the scene', `V.scrub(${mid(4)}); const a = V.px(1700, 100); V.scrub(2.25); return [a, V.px(1700, 100)]`, ([a, b]) => like(a, [0, 0, 255]) && like(b, [0x20, 0x20, 0x20]));
    await sees('the panel followed the playhead there', "return V.text('props-head')", (h) => h === name);
    await js("V.id('lane-heads').querySelector('[data-lane=text]').click(); V.scrub(2);");
    await sees('and leaves other choices alone', "return V.text('props-head')", (h) => h === 'Default style');
    await js(`V.scrub(${mid(4)})`);
    await sees('until the playhead crosses into it', "return V.text('props-head')", (h) => h === name);
    await kept('its length', "V.set('Length (s)', '4')", (f) => card(f).duration === 4, card);
    await kept('within limits', "V.set('Length (s)', '900'); V.set('Delay (s)', '-3');", (f) => card(f).duration === 120 && card(f).delay === 0, card);
    await kept('a pause between it and the narration', "V.set('Length (s)', '4'); V.set('Delay (s)', '1');", (f) => card(f).duration === 4 && card(f).delay === 1, card);
    await sees('is on the lane', `return [V.bars('.vf-hold-${key}')[0], document.querySelector('.vf-hold-${key}').title, V.text('dur')]`, ([b, s, d]) => near(b.start, intro ? -1 : 4.5, 0.05) && near(b.dur, 1, 0.05) && s.includes('scene holds for 0:01.0') && d === '0:09.5');
    await js("V.set('Delay (s)', '0')");
    await kept('its bar is pulled longer', `await T.drag('${cardBar} .vf-bar-el-grip', ${intro ? -2 : 2} * V.pps())`, (f) => near(card(f).duration, 6, 0.11), card);
    await js(`V.id('lane-heads').querySelector('[data-lane=text]').click(); T.click('${cardBar} .vf-bar-el-label');`);
    await sees('pressing the bar opens it', "return V.text('props-head')", (h) => h === name);
    await js(`V.id('lane-heads').querySelector('[data-lane=text]').click(); V.id('lane-heads').querySelector('[data-lane=${key}]').click();`);
    await sees('so does the name of its lane', "return V.text('props-head')", (h) => h === name);
    await js(`V.id('lane-heads').querySelector('[data-lane=text]').click(); V.scrub(2); V.id('${key}-edit').click();`);
    await sees('and Edit goes to it', `return [V.text('props-head'), V.text('time')]`, ([h, s]) => h === name && s === (intro ? '0:00.0' : '0:05.5'));

    console.log(' its transition and background');
    await kept('another transition', `V.set('Length (s)', '4'); V.set('Transition', 'wipe'); V.set('Duration (s)', '2');`, (f) => card(f).transition.type === 'wipe' && card(f).transition.duration === 2, card);
    await sees('is drawn half way', `V.scrub(${intro ? -1 : 5.5}); return [V.px(200, 100), V.px(1700, 100)]`, ([a, b]) => like(a, [0, 0, 255]) !== like(b, [0, 0, 255]));
    await kept('ink', "V.set('Transition', 'matte:paint-drip'); V.set('Duration (s)', '2'); V.set('Seed', '12');", (f) => card(f).transition.matte === 'paint-drip' && card(f).transition.seed === 12, card);
    ok('covers part of it', await until(`(() => { V.scrub(${intro ? -1 : 5.5}); const s = V.share(0, 0, 1920, 1080, [0, 0, 255], 60); return s > 0.02 && s < 0.99; })()`));
    await kept('or none', "V.set('Transition', 'none')", (f) => card(f).transition === null, card);
    await sees('and it says Cut', `return V.bars('${cardBar}')[0].text`, (s) => s === `${name} · 0:04.0 · Cut`);
    await kept('a picture', `V.set('Background', 'image'); V.set('Picture', '${red}'); V.set('Fit', 'contain');`, (f) => card(f).background.kind === 'image' && card(f).background.asset === red && card(f).background.fit === 'contain', card);
    ok('fills it', await until(`(() => { V.scrub(${mid(4)}); return V.px(1700, 100).join() === '255,0,0'; })()`));
    await kept('or the scene shows through', "V.set('Background', 'none')", (f) => card(f).background.kind === 'none', card);
    await sees('with no colour to choose', "return [V.field('Colour'), V.px(1700, 100)]", ([c, x]) => !c && like(x, [0x20, 0x20, 0x20]));
    await js("V.set('Background', 'colour')");
    clean();

    console.log(' things on it');
    await kept('a shape and words, in its own time', `V.id('${p}-rect').click(); V.set('Fill', '#00ff00'); V.id('${p}-ellipse').click(); V.id('${p}-text').click();`, (f) => own(key)(f).map((e) => e[0]).join() === 'rect,ellipse,text', own(key));
    await sees('listed with it, not with the rest', `return [V.rows('${list}').map((r) => r.name).join(), V.text('ellist'), V.text('props-head')]`, ([a, b, h]) => a === 'Rectangle,Ellipse,Text' && b === 'Nothing placed yet.' && h === `Text element · in the ${key}`);
    await sees('their bars are under it', `return V.bars('.vf-lane-el .vf-scope-${key}')`, (b) => b.length === 3 && b.every((x) => near(x.start, intro ? -4 : 4.5, 0.03) && near(x.dur, 4, 0.03)));
    await sees('times count from its start', 'return V.notes()', (s) => s === (intro ? 'Times run from 0:00.0, the first frame of the video.' : 'Times run from 0:04.5, when the ending begins arriving.'));
    await kept('a picture and a shot', `V.id('${p}-image').click(); V.id('${p}-story').click(); V.id('${p}-story').click();`, (f) => { const s = own(key)(f); return s[3][0] === 'image' && s[4][0] === 'storyboard' && near(s[4][3], 0) && near(s[4][4], 3) && near(s[5][3], 3) && near(s[5][4], 4); }, own(key));
    await kept('its shots make way for each other', "V.set('From', '2')", (f) => { const s = own(key)(f); return near(s[4][4], 2) && near(s[5][3], 2); }, own(key));
    for (let i = 0; i < 2; i += 1) { await js(`V.id('${list}').querySelector('.vf-el:last-child [data-del]').click()`); }
    await kept('they are deleted there', '', (f) => own(key)(f).length === 4 && !own(key)(f).some((e) => e[0] === 'storyboard'), own(key));
    await js(`V.scrub(${mid(4)}); V.click(1200, 700);`);
    await sees('they are pressed on the picture', "return V.text('props-head')", (h) => h.endsWith(`· in the ${key}`));
    await js('V.click(100, 1000)');
    await sees('beside them, it is the card', "return V.text('props-head')", (h) => h === name);
    await kept('one can be locked', `V.id('${list}').querySelector('[data-lock]').click()`, (f) => f.elements.filter((e) => e.locked).length === 1, own(key));
    await kept('and unlocked with the rest of it', `V.id('${list}').querySelector('[data-unlock-all]').click()`, (f) => !f.elements.some((e) => e.locked), own(key));
    await kept('a picture dropped on the picture lands on it', `V.drop(V.id('canvas'), '${red}', V.at(200, 1000))`, (f) => { const s = own(key)(f); return s.length === 5 && near(s[4][1], 200, 3) && near(s[4][2], 1000, 3); }, own(key));

    console.log(' giving things to it');
    await kept('off again', `V.id('${key}-on').click()`, (f) => !card(f).enabled && own(key)(f).length === 5, card);
    await sees('the video is as long as the narration', TIMES, ([, d, n]) => d === '0:04.5' && n === '0:04.5 · 2 lines');
    await sees('dragging a picture over its section lights it', `const s = V.id('${key}-sect'); const a = V.drop(s, '${red}', {}, 'dragover'); const on = s.classList.contains('drop'); V.drop(s, '${red}', { relatedTarget: s.firstElementChild }, 'dragleave'); const still = s.classList.contains('drop'); V.drop(s, '${red}', {}, 'dragleave'); return [a, on, still, s.classList.contains('drop'), V.drop(s, '', {}, 'dragover')].join()`, (s) => s === 'true,true,true,false,false');
    await kept('dropped, it is on the card, which comes on', `V.drop(V.id('${key}-sect'), '${red}')`, (f) => card(f).enabled && own(key)(f).length === 6 && own(key)(f)[5][1] === 960, own(key));
    await kept('something else dropped is not', `V.drop(V.id('${key}-sect'), '')`, (f) => own(key)(f).length === 6, own(key));
    await js(`V.id('${key}-on').click(); V.id('el-rect').click();`);
    await kept('anything can be moved to it', `V.set('Belongs to', '${key}')`, (f) => card(f).enabled && own(key)(f).length === 7, own(key));
    await js(`[...V.id('${list}').querySelectorAll('.vf-el')].filter((r) => r.querySelector('.vf-el-name').textContent === 'Rectangle').pop().click()`);
    await kept('and back', "V.set('Belongs to', '')", (f) => own(key)(f).length === 6, own(key));
    await js(`V.id('${key}-on').click(); V.id('an-story').click();`);
    await kept('a shot too', `V.set('Belongs to', '${key}')`, (f) => card(f).enabled && own(key)(f).length === 7, own(key));
    await js(`V.id('${key}-on').click()`);
    await kept('a new shot brings it on', `V.id('${p}-story').click()`, (f) => card(f).enabled && own(key)(f).length === 8, own(key));
    await js("V.id('ellist').querySelector('[data-del]').click()");
    clean();
    // The next card starts from a plain flow.
    const f = await save();
    await js(`V.id('${key}-on').click(); V.press();`);
    await save();
    ok('all of it is kept while it is off', (await save()).elements.length === f.elements.length);
  }

  console.log(' both, around a scene');
  const RECT = { kind: 'rect', x: 1500, y: 300, width: 300, height: 300, origin: 'c,m', fill: '#00ff00', opacity: 1, layer: 0, stroke: { width: 0 }, anims: {}, mask: {}, name: '' };
  const NONE = { kind: 'none', colour: '#000000', asset: null, fit: 'cover' };
  await start({ background: { kind: 'colour', colour: '#202020' }, elements: [{ ...RECT, id: 'a', start: 0, end: 4.5 }, { ...RECT, id: 'b', x: 900, start: 1, end: 3 }],
    intro: { enabled: true, duration: 2, delay: 0, transition: null, background: NONE }, ending: { enabled: true, duration: 2, delay: 0, transition: { type: 'matte:ink-splat', matte: 'ink-splat', duration: 1 }, background: NONE } }, [
    { text: 'The rain had stopped by morning.', takes: [2] }, { text: 'The road was empty again.', takes: [2] }]);
  await js("T.click(V.id('ellist').querySelector('.vf-el'))");
  await sees('what fills the narration is held under both', 'return V.notes()', (s) => s === 'Held under the ending until 0:08.5. | Held under the intro from the first frame of the video.');
  await sees('and drawn there', 'return [-1, 6].map((s) => { V.scrub(s); return [V.px(1580, 380), V.px(980, 380)]; })', (v) => v.every(([a, b]) => like(a, [0, 255, 0]) && like(b, [0x20, 0x20, 0x20])));
  await js("T.click(V.id('ellist').querySelector('.vf-el')); V.scrub(-1); T.click(V.id('ellist').querySelector('.vf-el'));");
  await sees('it cannot be pulled about from there', 'return V.hover(1350, 150)', (c) => c !== 'nwse-resize');
  await js("V.id('rewind').click()");
  await sees('the start is the start of the intro', "return V.text('time')", (s) => s === '0:00.0');
  await js("const i = V.id('sheet-inner'); i.dispatchEvent(T.ev('mousedown', { clientX: V.x(-0.5), clientY: i.getBoundingClientRect().top + 60 })); document.dispatchEvent(T.ev('mouseup', {}));");
  await sees('pressing the room before the narration goes there', "return Number(V.text('time').slice(2))", (s) => near(s, 1.5, 0.11));
  await js("V.id('play').click()");
  ok('playing runs from the intro into the narration', await until("Number(document.getElementById('vf-time').textContent.slice(2)) > 2.2"));
  await js("V.id('play').click(); V.scrub(5.8); V.id('play').click();");
  ok('and through the ending back to the beginning', await until("document.getElementById('vf-play').textContent === '▶' && document.getElementById('vf-time').textContent === '0:00.0'"));
  await js('V.scrub(2.25)');
  await js("V.id('an-char').click()");
  await sees('a character is warned off the cards', "return V.field('Belongs to').closest('label').title", (s) => s.startsWith('Nobody speaks on a card'));
  await undo();
  await kept('off, with the playhead on it, the playhead comes back in', "V.scrub(6); V.set('Play an ending after the last line', false);", (f) => !f.ending.enabled, (f) => f.ending);
  await sees('to the end of what is left', "return V.text('time') === V.text('dur')");
  await js("V.id('intro-edit').click(); V.set('Background', 'image');");
  await sees('with no pictures it says to bring some in', "return [V.notes(), V.field('Picture')]", ([n, x]) => n.includes('import one on the left and it can be the card') && !x);
  await load();
  clean();
};
