#!/usr/bin/env node
/*
 * maths-emphasis.cjs - the engine measures and draws an italic word in an italic
 * font and a bold one heavier.
 *
 *   node test/narrative-flow/maths-emphasis.cjs      exit 0 = green
 */

'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

let failures = 0;
let current = '';
function t(name) { current = name; }
function ok(cond, detail) {
  console.log(`  ${cond ? '✓' : '✗'} ${current}${detail ? ` - ${detail}` : ''}`);
  if (!cond) failures += 1;
}

// A context that records every font it measured or drew with.
function fontCtx() {
  const fonts = { measured: [], drawn: [] };
  return {
    fonts,
    font: '', fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, textAlign: '', textBaseline: '',
    shadowColor: '', shadowBlur: 0, shadowOffsetY: 0, filter: '',
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {},
    beginPath() {}, closePath() {}, rect() {}, clip() {}, fill() {}, stroke() {}, fillRect() {}, strokeRect() {}, clearRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
    measureText(s) {
      fonts.measured.push(`${this.font}|${s}`);
      const m = /(\d+)px/.exec(this.font || '');
      return { width: String(s).length * (m ? Number(m[1]) : 20) * 0.5 };
    },
    fillText(s) { fonts.drawn.push(`${this.font}|${s}`); },
    strokeText() {},
    drawImage() {},
  };
}

(async () => {
  const dir = path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow');
  const load = (f) => import(pathToFileURL(path.join(dir, f)).href);
  const { newFlow, drawFrame, layoutCard, styleScale, DEFAULT_STYLE } = await load('engine.js');

  console.log('the engine measures and paints the emphasis');

  const dims = { w: 1920, h: 1080 };
  const scale = styleScale(dims);
  const line = { index: 0, lineIndex: 0, speaker: '', text: 'plain slanted heavy', start: 0, end: 3,
    words: [{ word: 'plain', start: 0, end: 1, measured: true },
      { word: 'slanted', start: 1, end: 2, measured: true, italic: true },
      { word: 'heavy', start: 2, end: 3, measured: true, bold: true }] };
  const style = { ...DEFAULT_STYLE, reveal: 'none', enter: { type: 'none' }, exit: { type: 'none' } };

  t('layout measures an italic word in an italic font and a bold one heavier, the rest as authored');
  const lc = fontCtx();
  layoutCard(lc, { words: line.words, start: 0, end: 3, line }, style, dims, scale);
  const fontOf = (w) => (lc.fonts.measured.find((m) => m.endsWith(`|${w}`)) || '').split('|')[0];
  ok(/^700 \d+px/.test(fontOf('plain')) && /^italic 700 \d+px/.test(fontOf('slanted')) && /^900 \d+px/.test(fontOf('heavy')),
    `${fontOf('plain')} / ${fontOf('slanted')} / ${fontOf('heavy')}`);

  t('...and the painter draws them the same way');
  const flow = newFlow();
  flow.__totalSec = 3;
  const pc = fontCtx();
  drawFrame(pc, { ...flow, defaultStyle: style }, [line], 1.5, {});
  const drawnWith = (w) => (pc.fonts.drawn.find((m) => m.endsWith(`|${w}`)) || '').split('|')[0];
  ok(/^700 /.test(drawnWith('plain')) && /^italic 700 /.test(drawnWith('slanted')) && /^900 /.test(drawnWith('heavy')),
    `${drawnWith('plain')} / ${drawnWith('slanted')} / ${drawnWith('heavy')}`);

  t('a word with no flags is unchanged: the font is exactly what it was');
  ok(fontOf('plain') === drawnWith('plain') && fontOf('plain').includes('"Josefin Sans"'), fontOf('plain'));

  console.log(failures ? `\n${failures} FAILED` : '\nall green');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
