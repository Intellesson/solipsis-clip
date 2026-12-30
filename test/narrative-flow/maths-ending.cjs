#!/usr/bin/env node
/*
 * maths-ending.cjs - the card after the last line
 * (flow/ending.js), painted by the same drawFrame the encoder calls.
 *
 *   node test/narrative-flow/maths-ending.cjs      exit 0 = green
 *
 * A flow without an ending draws op for op as before. The ending arrives at the
 * trimmed end of the narration plus its delay; its elements run on that clock
 * and never paint in the main scene; anything ending on the narration's end is
 * held to the end of the video; the reveal leaves no clip once done; and the
 * card's pictures fade with the card.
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
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// A canvas that records what was asked of it; `ops` is the transcript.
function recCtx() {
  const ops = [];
  const grad = { addColorStop() {} };
  return {
    ops,
    canvas: null,
    font: '', fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1,
    textAlign: '', textBaseline: '', shadowColor: '', shadowBlur: 0, shadowOffsetY: 0,
    save() { ops.push('save'); }, restore() { ops.push('restore'); },
    translate() {}, rotate() {}, scale() {},
    setLineDash() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
    clip() { ops.push('clip'); },
    beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arcTo() {}, arc() {},
    rect() {}, roundRect() {}, ellipse() { ops.push('ellipse'); },
    fill() { ops.push(`fill:${this.fillStyle}`); }, stroke() { ops.push('stroke'); },
    fillRect(x, y, w, h) { ops.push(`fillRect:${this.fillStyle}:${w}x${h}`); },
    strokeRect() {}, clearRect() {},
    fillText(s) { ops.push(`text:${s}`); }, strokeText() {},
    measureText(s) {
      const m = /(\d+)px/.exec(this.font || '');
      const px = m ? Number(m[1]) : 20;
      return { width: String(s).length * px * 0.5 };
    },
    drawImage(im) { ops.push(`image:${im.tag || '?'}`); },
  };
}

(async () => {
  const dir = path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow');
  const load = (f) => import(pathToFileURL(path.join(dir, f)).href);
  const { newFlow, drawFrame } = await load('engine.js');
  const { newElement, elRange, elementWindows } = await load('elements.js');
  const { defaultTransition } = await load('transitions.js');
  const X = await load('ending.js');
  const { endingSec, endingClock, endingReveal, isEndingElement, newEnding, holdFrom,
    withEndingDefaults, stripEndingFiles, MIN_ENDING, MAX_ENDING, MAX_DELAY, ENDING_SCOPE } = X;

  const dims = { w: 1920, h: 1080 };
  const MAIN = 10;                        // the narration's length
  const word = (w, s, e) => ({ word: w, start: s, end: e, measured: true });
  const lines = [{ index: 0, lineIndex: 0, speaker: '', text: 'hello there', start: 1, end: 3,
    words: [word('hello', 1, 2), word('there', 2, 3)] }];

  // Main-scene elements: open-ended, ending on the narration's end, ending
  // earlier; and two in the ending.
  const mainRect = newElement('rect', { id: 'main', start: 0, end: null, layer: 0, fill: '#111111' });
  const lastShot = newElement('rect', { id: 'last', start: 5, end: MAIN, layer: -5, fill: '#222222' });
  const early = newElement('rect', { id: 'early', start: 5, end: MAIN - 1, layer: -4, fill: '#333333' });
  const endEll = newElement('ellipse', { id: 'endel', scope: ENDING_SCOPE, start: 0, end: null });
  const lateText = newElement('text', { id: 'late', scope: ENDING_SCOPE, text: 'THE END',
    start: 2, end: null });

  const withEnding = (over = {}) => {
    const f = newFlow();
    f.background = { ...f.background, kind: 'colour', colour: '#202020' };
    f.elements = [mainRect, lastShot, early, endEll, lateText];
    f.ending = { ...newEnding(), enabled: true, duration: 4,
      transition: { ...defaultTransition('wipe'), duration: 1 },
      background: { kind: 'colour', colour: '#aa0000', asset: null, fit: 'cover' },
      ...over };
    f.__totalSec = MAIN + endingSec(f);
    return f;
  };
  const frameOps = (flow, at) => { const c = recCtx(); drawFrame(c, flow, lines, at, {}); return c.ops; };
  const card = (ops) => ops.filter((o) => o.startsWith('fillRect:#aa0000')).length;
  const has = (ops, fill) => ops.includes(`fill:${fill}`);

  console.log('A. the model');

  t('a new flow carries a switched-off ending');
  const bare = newFlow();
  ok(bare.ending && bare.ending.enabled === false && endingSec(bare) === 0 && bare.ending.delay === 0,
    JSON.stringify(bare.ending));

  t('defaults are merged in per branch, and a cut is kept as a cut');
  const merged = withEndingDefaults({ enabled: true, background: { colour: '#123456' } });
  const cut = withEndingDefaults({ enabled: true, transition: null });
  ok(merged.duration === newEnding().duration && merged.delay === 0 && merged.background.colour === '#123456'
    && merged.background.kind === 'colour' && merged.transition && merged.transition.type === 'dissolve'
    && cut.transition === null && withEndingDefaults(null).enabled === false,
  `${merged.duration}s ${merged.background.colour} ${merged.transition.type}; cut kept: ${cut.transition}`);

  t('the length and the delay are clamped to something that is an ending');
  ok(endingSec({ ending: { enabled: true, duration: 0.01 } }) === MIN_ENDING
    && endingSec({ ending: { enabled: true, duration: 9999 } }) === MAX_ENDING
    && endingSec({ ending: { enabled: true, duration: 'x' } }) === MIN_ENDING
    && endingSec({ ending: { enabled: true, duration: 4, delay: -3 } }) === 4
    && endingSec({ ending: { enabled: true, duration: 4, delay: 9999 } }) === 4 + MAX_DELAY
    && endingSec({ ending: { enabled: false, duration: 5 } }) === 0,
  `${MIN_ENDING}..${MAX_ENDING}, delay 0..${MAX_DELAY}, off = 0`);

  t('the design-library copy drops the picture but keeps the look');
  const stripped = stripEndingFiles({ enabled: true, duration: 3,
    background: { kind: 'image', asset: 'cover.png', colour: '#000000' } });
  ok(stripped.background.asset === null && stripped.background.kind === 'image'
    && stripped.duration === 3, JSON.stringify(stripped.background));

  console.log('B. the clock');

  t('the ending begins arriving at the narration\'s end, its transition is the first part of its length');
  const clk = endingClock(withEnding(), MAIN + 4);
  ok(clk && near(clk.hold, MAIN) && near(clk.start, MAIN) && near(clk.at, MAIN + 1) && near(clk.end, MAIN + 4)
    && near(clk.d, 1) && near(clk.span, 4),
  clk ? `hold ${clk.hold} start ${clk.start} at ${clk.at} end ${clk.end} d ${clk.d} span ${clk.span}` : 'null');

  t('a delay holds the final scene first, and adds to the video');
  const delayed = withEnding({ delay: 2 });
  const clkD = endingClock(delayed, delayed.__totalSec);
  ok(near(delayed.__totalSec, MAIN + 6) && near(clkD.hold, MAIN) && near(clkD.start, MAIN + 2)
    && near(clkD.at, MAIN + 3) && near(clkD.end, MAIN + 6) && near(clkD.span, 4),
  `hold ${clkD.hold} start ${clkD.start} at ${clkD.at} end ${clkD.end}`);

  t('...so the transition never eats into the narration, and never lengthens the video');
  const long = withEnding({ transition: { ...defaultTransition('dissolve'), duration: 3 } });
  const clkLong = endingClock(long, long.__totalSec);
  ok(near(clkLong.start, MAIN) && near(clkLong.end, MAIN + 4) && near(clkLong.d, 3) && near(clkLong.at, MAIN + 3),
    `arrives ${clkLong.start}-${clkLong.at}, video ends at ${clkLong.end}`);

  t('a transition longer than the ending is capped to it - the card is fully there before the end');
  const tooLong = withEnding({ transition: { ...defaultTransition('dissolve'), duration: 6 } });
  ok(near(endingClock(tooLong, tooLong.__totalSec).d, 4), `d ${endingClock(tooLong, tooLong.__totalSec).d}`);

  t('a cut has no run-up: the card is simply there as the narration ends');
  const clkCut = endingClock(withEnding({ transition: null }), MAIN + 4);
  ok(near(clkCut.d, 0) && near(clkCut.start, clkCut.at) && near(clkCut.start, MAIN), `d ${clkCut.d}`);

  t('no ending, no clock, nothing held');
  ok(endingClock(newFlow(), MAIN) === null && endingClock(withEnding({ enabled: false }), MAIN) === null
    && holdFrom(newFlow(), MAIN) === undefined && near(holdFrom(withEnding(), MAIN + 4), MAIN), 'null both ways');

  t('the reveal runs 0..1 across the transition and sits at 1 for the rest');
  const f1 = withEnding();
  const r0 = endingReveal(f1, MAIN + 4, MAIN);
  const rMid = endingReveal(f1, MAIN + 4, MAIN + 0.5);
  const rAt = endingReveal(f1, MAIN + 4, MAIN + 1);
  const rLate = endingReveal(f1, MAIN + 4, MAIN + 3);
  ok(endingReveal(f1, MAIN + 4, MAIN - 0.5) === null && near(r0.p, 0) && near(rMid.p, 0.5)
    && near(rAt.p, 1) && near(rLate.p, 1) && near(rLate.local, 3),
  `${r0.p} ${rMid.p} ${rAt.p} ${rLate.p}, local at +3 = ${rLate.local}`);

  console.log('C. the hold');

  t('an element ending on the narration\'s end is held to the end of the video; one ending earlier is not');
  const [, heldEnd] = elRange(lastShot, MAIN + 4, MAIN);
  const [, earlyEnd] = elRange(early, MAIN + 4, MAIN);
  const [, noHold] = elRange(lastShot, MAIN + 4);
  ok(near(heldEnd, MAIN + 4) && near(earlyEnd, MAIN - 1) && near(noHold, MAIN),
    `held to ${heldEnd}, early ${earlyEnd}, without a hold ${noHold}`);

  t('...through elementWindows too, and a storyboard shot alike');
  const shot = newElement('animation', { role: 'storyboard', start: 5, end: MAIN });
  ok(near(elementWindows(shot, MAIN + 4, [], [shot], MAIN)[0][1], MAIN + 4)
    && near(elementWindows(lastShot, MAIN + 4, [], [], MAIN)[0][1], MAIN + 4),
  'both run on');

  t('drawFrame stamps the hold: the last shot is still painted under the ending, the early one is not');
  const during = frameOps(withEnding({ delay: 2 }), MAIN + 1);     // in the hold
  const arriving = frameOps(withEnding({ delay: 2 }), MAIN + 2.5);  // mid-transition
  ok(has(during, '#222222') && !has(during, '#333333') && card(during) === 0
    && has(arriving, '#222222') && card(arriving) === 1,
  `hold: ${has(during, '#222222')}/${has(during, '#333333')}, arriving: ${has(arriving, '#222222')}`);

  t('...and without an ending the same element ends where it was put');
  const plain = { ...withEnding({ enabled: false }), __totalSec: MAIN };
  ok(has(frameOps(plain, MAIN - 0.5), '#222222') && !has(frameOps(plain, MAIN + 0.5), '#222222'), 'ends at 10');

  console.log('D. what is drawn');

  t('a flow with no ending draws exactly what it always drew');
  const before = newFlow();
  delete before.ending;                 // a chapter saved before endings existed
  before.elements = [mainRect];
  before.__totalSec = MAIN;
  const off = { ...before, ending: { ...newEnding(), enabled: false } };
  const same = [0, 2.5, 9.9].every((at) => frameOps(before, at).join('|') === frameOps(off, at).join('|'));
  ok(same && !frameOps(off, 9.9).some((o) => o.startsWith('fillRect:#aa0000')), 'op for op');

  t('before the narration ends nothing of the ending is painted');
  const earlyOps = frameOps(withEnding(), MAIN - 0.5);
  ok(card(earlyOps) === 0 && !earlyOps.includes('ellipse') && !earlyOps.some((o) => o === 'text:THE END'),
    `${earlyOps.length} ops, no card`);

  t('an ending element with start 0 never paints in the main scene, however early');
  ok(!frameOps(withEnding(), 0.5).includes('ellipse') && !frameOps(withEnding(), 5).includes('ellipse'),
    'the ellipse waits for the ending');

  t('during the transition the card is painted through a clip, over the live final scene');
  const mid = frameOps(withEnding(), MAIN + 0.5);
  const cardAt = mid.findIndex((o) => o.startsWith('fillRect:#aa0000'));
  const mainFillAt = mid.indexOf('fill:#111111');
  ok(cardAt > 0 && mainFillAt >= 0 && mainFillAt < cardAt
    && mid.slice(0, cardAt).includes('clip') && mid.slice(cardAt).includes('ellipse'),
  `main rect at ${mainFillAt}, clip then card at ${cardAt}, ellipse revealed with it`);

  t('once the reveal is done there is no clip at all - coverage is certain');
  const done = frameOps(withEnding(), MAIN + 1.5);
  const cardDone = done.findIndex((o) => o.startsWith('fillRect:#aa0000'));
  // The main scene may clip on its own (an image element does); only ops from
  // the ending's save onwards belong to it.
  const endingOps = done.slice(done.lastIndexOf('save', cardDone));
  ok(cardDone > 0 && !endingOps.includes('clip') && endingOps.includes('ellipse'),
    `${endingOps.filter((o) => o !== 'save' && o !== 'restore').join(',')}`);

  t('the main scene keeps drawing underneath the ending');
  ok(done.indexOf('fill:#111111') >= 0 && done.indexOf('fill:#111111') < cardDone, 'the main rect is under the card');

  t('an ending element is timed on the ending clock: start 2 = two seconds after the card began arriving');
  const t1 = frameOps(withEnding(), MAIN + 1.5);
  const t2 = frameOps(withEnding(), MAIN + 2.5);
  ok(!t1.includes('text:THE END') && t2.includes('text:THE END'), 'absent at +1.5, present at +2.5 (local)');

  t('...and with a delay, from the delayed arrival, not from the narration\'s end');
  const dl = withEnding({ delay: 2 });
  ok(!frameOps(dl, MAIN + 3.5).includes('text:THE END') && frameOps(dl, MAIN + 4.5).includes('text:THE END'),
    'absent at +3.5, present at +4.5');

  t('...and "to the end" means the end of the video, not of the narration');
  ok(frameOps(withEnding(), MAIN + 3.9).includes('ellipse'), 'still up at the last frame');

  t('a `none` background paints no card, so the final scene shows through');
  const seeThrough = frameOps(withEnding({ background: { kind: 'none' } }), MAIN + 1.5);
  ok(card(seeThrough) === 0 && seeThrough.includes('ellipse') && has(seeThrough, '#111111'),
    'no card, the ellipse and the main rect both drawn');

  t('an image background paints the colour first and the picture over it, clipped to the frame');
  const pic = recCtx();
  drawFrame(pic, withEnding({ background: { kind: 'image', asset: 'cover.png', colour: '#aa0000', fit: 'contain' } }),
    lines, MAIN + 1.5, { 'cover.png': { width: 100, height: 100, tag: 'cover' } });
  const ci = pic.ops.findIndex((o) => o.startsWith('fillRect:#aa0000'));
  const ii = pic.ops.indexOf('image:cover');
  ok(ci >= 0 && ii > ci && pic.ops.slice(ci, ii).includes('clip'), `colour at ${ci}, picture at ${ii}`);

  t('...and a picture that is not loaded still leaves a card');
  const noPic = frameOps(withEnding({ background: { kind: 'image', asset: 'gone.png', colour: '#aa0000' } }), MAIN + 1.5);
  ok(card(noPic) === 1 && !noPic.some((o) => o.startsWith('image:')), 'colour only');

  t('the transition is the storyboard catalog: a GL one falls back to a fade where there is no WebGL');
  const glf = withEnding({ transition: { ...defaultTransition('gl:ripple'), duration: 1 } });
  const glOps = frameOps(glf, MAIN + 0.5);
  ok(card(glOps) === 1 && !glOps.includes('clip'), 'painted, no clip (alpha fade instead)');

  t('a storyboard inside the ending is its own sequence: the second shot is revealed through the first\'s transition');
  const s1 = newElement('animation', { id: 's1', role: 'storyboard', scope: ENDING_SCOPE, start: 0, end: 2,
    asset: 'a.png', transition: { ...defaultTransition('wipe'), duration: 0.5 } });
  const s2 = newElement('animation', { id: 's2', role: 'storyboard', scope: ENDING_SCOPE, start: 2, end: null,
    asset: 'b.png' });
  const bitmaps = { 'a.png': { width: 8, height: 8, tag: 'a' }, 'b.png': { width: 8, height: 8, tag: 'b' } };
  const sbFlow = withEnding({ transition: null });
  sbFlow.elements = [s1, s2];
  const seqOps = (at) => { const c = recCtx(); drawFrame(c, sbFlow, lines, at, bitmaps); return c.ops; };
  const firstOnly = seqOps(MAIN + 1);              // local 1: shot 1 alone
  const handing = seqOps(MAIN + 1.75);             // local 1.75: shot 2 arriving over shot 1
  const secondOnly = seqOps(MAIN + 3);             // local 3: shot 2 alone
  const afterCard = (ops) => ops.slice(ops.findIndex((o) => o.startsWith('fillRect:#aa0000')));
  ok(afterCard(firstOnly).includes('image:a') && !afterCard(firstOnly).includes('image:b')
    && afterCard(handing).join(',').includes('image:a') && afterCard(handing).join(',').includes('image:b')
    && afterCard(handing).indexOf('image:a') < afterCard(handing).indexOf('image:b')
    && afterCard(handing).slice(afterCard(handing).indexOf('image:a')).includes('clip')
    && !afterCard(secondOnly).includes('image:a') && afterCard(secondOnly).includes('image:b'),
  `1: ${afterCard(firstOnly).filter((o) => o.startsWith('image')).join()} `
    + `1.75: ${afterCard(handing).filter((o) => o.startsWith('image') || o === 'clip').join()} `
    + `3: ${afterCard(secondOnly).filter((o) => o.startsWith('image')).join()}`);

  t('...and an image animation in the ending runs on the ending clock like any element');
  const endPic = newElement('animation', { id: 'ep', role: 'image', scope: ENDING_SCOPE, start: 1, end: 3, asset: 'a.png' });
  const picFlow = withEnding({ transition: null });
  picFlow.elements = [endPic];
  const picOps = (at) => { const c = recCtx(); drawFrame(c, picFlow, lines, at, bitmaps); return c.ops; };
  ok(!picOps(MAIN + 0.5).includes('image:a') && picOps(MAIN + 2).includes('image:a') && !picOps(MAIN + 3.5).includes('image:a'),
    'absent at local 0.5, present at 2, gone at 3.5');

  t('scope is the one test of what belongs to the ending');
  ok(isEndingElement(endEll) && !isEndingElement(mainRect) && !isEndingElement(null)
    && !isEndingElement(newElement('rect')), 'scope: ending');

  console.log('H. the ending\'s pictures arrive with the card, not before it');
  // The dissolve lowers the context's alpha; the element painter must multiply
  // into it, not replace it, or every picture pops in at full opacity.
  const alphaCtx = () => {
    const base = recCtx();
    const stack = [];
    const c = Object.assign(base, {
      draws: [],
      save() { stack.push(this.globalAlpha); base.ops.push('save'); },
      restore() { this.globalAlpha = stack.pop(); base.ops.push('restore'); },
      fillRect(x, y, w, h) { base.ops.push(`fillRect:${this.fillStyle}:${w}x${h}`); this.draws.push({ what: `fillRect:${this.fillStyle}`, a: this.globalAlpha }); },
      drawImage(im) { base.ops.push(`image:${im.tag || '?'}`); this.draws.push({ what: `image:${im.tag || '?'}`, a: this.globalAlpha }); },
    });
    return c;
  };
  const fadePic = Object.assign(newElement('animation', { role: 'image', start: 0, end: null }), { scope: 'ending', asset: 'pic.png', opacity: 1 });
  const fadeFlow = {
    ...newFlow(),
    ending: { ...newEnding(), enabled: true, duration: 6, delay: 0, transition: { type: 'dissolve', duration: 1 }, background: { kind: 'colour', colour: '#aa0000', asset: null, fit: 'cover' } },
    elements: [fadePic],
    __totalSec: MAIN + 6,
  };
  const fadeBitmap = { 'pic.png': { width: 640, height: 360, tag: 'pic' } };
  const drawsAt = (at) => { const c = alphaCtx(); drawFrame(c, fadeFlow, lines, at, fadeBitmap); return c.draws; };
  const midway = drawsAt(MAIN + 0.5);
  const cardMid = midway.find((d) => d.what === 'fillRect:#aa0000');
  const picMid = midway.find((d) => d.what === 'image:pic');
  t('halfway through the dissolve the card is translucent');
  ok(cardMid && cardMid.a > 0.2 && cardMid.a < 0.8, cardMid && cardMid.a.toFixed(2));
  t('and the picture on it is exactly as translucent - it fades with the card');
  ok(picMid && cardMid && near(picMid.a, cardMid.a, 1e-6), `picture ${picMid && picMid.a.toFixed(2)} vs card ${cardMid && cardMid.a.toFixed(2)}`);
  t('once the reveal is complete both are opaque');
  const settled = drawsAt(MAIN + 2);
  ok(settled.find((d) => d.what === 'image:pic').a === 1 && settled.find((d) => d.what === 'fillRect:#aa0000').a === 1);
  t('a picture with its own opacity keeps it, multiplied into the fade');
  fadePic.opacity = 0.5;
  const half = drawsAt(MAIN + 0.5);
  const c2 = half.find((d) => d.what === 'fillRect:#aa0000'); const p2 = half.find((d) => d.what === 'image:pic');
  ok(p2 && c2 && near(p2.a, c2.a * 0.5, 1e-6), `picture ${p2 && p2.a.toFixed(3)} vs card*0.5 ${c2 && (c2.a * 0.5).toFixed(3)}`);
  fadePic.opacity = 1;

  console.log(failures ? `\n${failures} FAILED` : '\nall green');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
