// Opening NarrativeFlow: what of the chapter is shown, and where.
'use strict';

const fs = require('fs');

// Bursts of sound at the given times, over a hiss far below them.
function speech(wav, seconds, bursts, hz = 200) {
  const b = wav(seconds, hz, { level: 9000 });
  const n = (b.length - 44) / 2;
  let seed = 1;
  for (let i = 0; i < n; i += 1) {
    const t = i / 48000;
    seed = (seed * 16807) % 2147483647;
    const hit = bursts.find(([a, z]) => t >= a && t < z);
    const v = hit ? b.readInt16LE(44 + i * 2) * Math.sin((Math.PI * (t - hit[0])) / (hit[1] - hit[0])) : 0;
    b.writeInt16LE(Math.round(v + (seed / 2147483647 - 0.5) * 12), 44 + i * 2);
  }
  return b;
}

module.exports = async (t) => {
  const { ok, js, until, build, clean, near } = t;
  const { start, sees, save, like } = require('./common.cjs')(t), { IN_PAGE } = require('./common.cjs');
  await build([
    { text: 'The rain had stopped.', takes: [2] },
    { text: '“Are you coming?”', speaker: 'mara', takes: [1.2], gens: [{ sec: 1.6, voice: 'Anna' }] },
    { text: 'Loudly.', kind: 'direction' },
    { text: 'Nobody answered.', takes: [3], vsegs: [{ id: 'a', off: 0, dur: 1 }, { id: 'b', off: 2, dur: 1 }] },
    { text: 'This one was cut.', takes: [1], omitFromCompile: true },
    { text: 'The road was empty.' },
    { text: 'A dog barked.', takes: [1], gapAfter: 1 },
    { text: '“Hush,”', speaker: 'mara', takes: [1] },
  ], { compileLeadInSec: 0.5, compileDefaultGap: 0.4, compileRoomTone: { on: false, gainDb: 0 }, compileVoiceFade: { on: false, ms: 20 } });
  await js(IN_PAGE);

  console.log(' the page');
  await sees('the title says where you are', "return [V.text('title'), document.title]", ([a, b]) => a === 'Test Book › One' && b === 'NarrativeFlow');
  await sees('Undo and Redo have nothing to do', "return V.id('undo').disabled && V.id('redo').disabled");
  await sees('the comp is 1920 x 1080', "const c = V.id('canvas'); return [c.width, c.height, V.text('size-note')]", ([w, h, n]) => w === 1920 && h === 1080 && n.startsWith('1920 x 1080'));
  await sees('it fits its pane without being squashed', "const r = V.id('canvas').getBoundingClientRect(); const s = V.id('stage').getBoundingClientRect(); return [r.width / r.height, r.width <= s.width && r.height <= s.height]", ([a, fits]) => near(a, 16 / 9, 0.02) && fits);
  await sees('sound options wait until there is music', "return V.id('media-sect').classList.contains('hidden')");

  console.log(' the timeline');
  const lines = await js("return V.bars('.vf-bar-text')");
  const est = lines[3] ? lines[3].dur : 0;
  const want = [[0.5, 2], [2.9, 1.6], [4.9, 2], [7.3, est], [7.7 + est, 1], [9.7 + est, 1]];
  ok('each line is where Compile puts it, notes and left-out lines skipped', lines.length === 6 && want.every(([s, d], i) => near(lines[i].start, s, 0.05) && near(lines[i].dur, d, 0.05)), JSON.stringify(lines.map((l) => [l.start, l.dur])));
  ok('a line with no take gets a reading time', est > 1 && est < 3.5, String(est));
  const voice = await js("return V.bars('.vf-bar-voice')");
  ok('the voice lane has every piece', voice.length === 7 && near(voice[2].dur, 1, 0.05) && near(voice[3].start, voice[2].start + 1, 0.05), JSON.stringify(voice));
  ok('and says which line has no audio', voice[4].text === 'no audio' && voice.filter((v) => v.text).length === 1);
  await sees('waveforms are drawn in the others', "return [...document.querySelectorAll('.vf-voice-wave')].map((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v))", (w) => w.length === 6 && w.every(Boolean));
  await sees('the summary counts how lines were timed', "return V.text('timing')", (s) => /^Timing: 1 snapped \(17%\) · 4 even · 1 guessed$/.test(s));
  await sees('and the bars show it', "return [...document.querySelectorAll('.vf-bar-text')].map((b) => ['m-nuclei', 'm-proportional', 'm-estimate'].findIndex((c) => b.classList.contains(c)) + (b.classList.contains('guessed') ? 10 : 0)).join()", (s) => s === '0,1,1,12,1,1');
  await sees('words sit on their line in order', "const w = [...document.querySelectorAll('.vf-bar-text')].map((b) => [...b.querySelectorAll('.vf-w')].map((x) => parseFloat(x.style.left) + parseFloat(x.style.width) / 2)); return w.map((l) => l.length + (l.every((x, i) => !i || x > l[i - 1]) ? '' : '!')).join()", (s) => s === '4,3,2,4,3,1');
  await sees('the length is in the transport, the note and the estimate', "return [V.text('dur'), V.text('range-note'), V.text('est'), V.id('range-start').value, V.id('range-end').value]", ([d, n, e, a, b]) => near(Number(d.slice(2)), 10.7 + est, 0.06) && n === `${d} · 6 lines` && near(Number(e.split(' ')[0]) / 30, 10.7 + est, 0.06) && e.endsWith('1920x1080') && a === '0:00.0' && b === d);
  await sees('empty lanes say so', "return V.id('lanes').textContent", (s) => ['No intro.', 'No animations yet.', 'No elements yet.', 'No ending.'].every((x) => s.includes(x)));
  await sees('the background is one bar over it all', "return V.bars('.vf-bar-bg')", ([b]) => b.text === 'Gradient' && near(b.start, 0) && near(b.dur, 10.7 + est, 0.1));
  await sees('only characters who speak here are listed', "return [...document.querySelectorAll('.vf-char-name')].map((x) => x.textContent).join()", (s) => s === 'Default style,Narrator,Mara');

  console.log(' the picture');
  await sees('the gradient is drawn', 'return [V.px(1915, 5), V.px(5, 1075)]', ([a, b]) => like(a, [0x1f, 0x20, 0x28]) && like(b, [0x0b, 0x0c, 0x10]));
  await js('V.scrub(2.4)');
  const said = await js('return V.share(300, 300, 1320, 480, [255, 255, 255])');
  await js('V.scrub(4.7)');
  const gone = await js('return V.share(300, 300, 1320, 480, [255, 255, 255])');
  ok('the words are up at the end of their line, and gone after it', said > 0.01 && gone < said / 4, `${said} ${gone}`);
  await sees('the clock follows the playhead', "return [V.text('time'), V.text('time2')]", ([a, b]) => a === b && near(Number(a.slice(2)), 4.7, 0.06));

  ok('looking around changes nothing', !(await t.main("return app.ed.dirty")));
  clean();

  console.log(' coming from the chapter');
  await start(null, [{ text: 'One line.', takes: [1] }], { title: 'Two' });
  await sees('one line is one line', "return V.text('range-note')", (s) => s.endsWith('· 1 line'));
  await sees('with nobody else to style', "return [...document.querySelectorAll('.vf-char-name')].map((x) => x.textContent).join()", (s) => s === 'Default style,Narrator');
  clean();
};
