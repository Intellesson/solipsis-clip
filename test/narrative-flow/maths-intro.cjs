#!/usr/bin/env node
/*
 * maths-intro.cjs - the card before the first line
 * (flow/intro.js), painted by the same drawFrame the encoder calls.
 *
 *   node test/narrative-flow/maths-intro.cjs      exit 0 = green
 *
 * A flow without an intro draws op for op as before. The main scene is shifted
 * by the intro rather than rewritten; intro elements run on video time and never
 * paint in the scene; a scene element starting with the narration is held back
 * to the first frame so the departure has something to uncover; the departure
 * is the transition played backwards.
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

// A canvas that records what was asked of it.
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
  const { newEnding, endingSec } = await load('ending.js');
  const I = await load('intro.js');
  const { introSec, introClock, introReveal, holdTo, isIntroElement, newIntro,
    withIntroDefaults, stripIntroFiles, MIN_INTRO, MAX_INTRO, MAX_INTRO_DELAY, INTRO_SCOPE,
    INTRO_BACKGROUNDS } = I;

  const MAIN = 10;                        // the narration's length
  const INTRO = 4;                        // the intro's length in the fixtures
  const word = (w, s, e) => ({ word: w, start: s, end: e, measured: true });
  const lines = [{ index: 0, lineIndex: 0, speaker: '', text: 'hello there', start: 1, end: 3,
    words: [word('hello', 1, 2), word('there', 2, 3)] }];

  // Main-scene elements starting with the narration and later; two on the intro.
  const withNarration = newElement('rect', { id: 'with', start: 0, end: null, layer: 0, fill: '#111111' });
  const later = newElement('rect', { id: 'later', start: 2, end: null, layer: -4, fill: '#333333' });
  const introEll = newElement('ellipse', { id: 'inel', scope: INTRO_SCOPE, start: 0, end: null });
  const lateTitle = newElement('text', { id: 'title', scope: INTRO_SCOPE, text: 'A TITLE', start: 2, end: null });

  const withIntro = (over = {}, ending = false) => {
    const f = newFlow();
    f.background = { ...f.background, kind: 'colour', colour: '#202020' };
    f.elements = [withNarration, later, introEll, lateTitle];
    f.intro = { ...newIntro(), enabled: true, duration: INTRO,
      transition: { ...defaultTransition('wipe'), duration: 1 },
      background: { kind: 'colour', colour: '#0000aa', asset: null, fit: 'cover' },
      ...over };
    if (ending) {
      f.ending = { ...newEnding(), enabled: true, duration: 3, transition: null,
        background: { kind: 'colour', colour: '#aa0000', asset: null, fit: 'cover' } };
    }
    f.__totalSec = introSec(f) + MAIN + endingSec(f);
    return f;
  };
  const frameOps = (flow, at) => { const c = recCtx(); drawFrame(c, flow, lines, at, {}); return c.ops; };
  const card = (ops) => ops.filter((o) => o.startsWith('fillRect:#0000aa')).length;
  const has = (ops, fill) => ops.includes(`fill:${fill}`);

  console.log('A. the model');

  t('a new flow carries a switched-off intro, and it adds nothing');
  const bare = newFlow();
  ok(bare.intro && bare.intro.enabled === false && introSec(bare) === 0 && bare.intro.delay === 0
    && introClock(bare) === null && holdTo(bare) === undefined, JSON.stringify(bare.intro));

  t('defaults are merged in per branch, and a cut is kept as a cut');
  const merged = withIntroDefaults({ enabled: true, background: { colour: '#123456' } });
  const cut = withIntroDefaults({ enabled: true, transition: null });
  ok(merged.duration === newIntro().duration && merged.delay === 0 && merged.background.colour === '#123456'
    && merged.background.kind === 'colour' && merged.transition && merged.transition.type === 'dissolve'
    && cut.transition === null && withIntroDefaults(null).enabled === false,
  `${merged.duration}s ${merged.background.colour} ${merged.transition.type}; cut kept: ${cut.transition}`);

  t('the limits are the ending\'s');
  ok(introSec({ intro: { enabled: true, duration: 0.01 } }) === MIN_INTRO
    && introSec({ intro: { enabled: true, duration: 9999 } }) === MAX_INTRO
    && introSec({ intro: { enabled: true, duration: 4, delay: 9999 } }) === 4 + MAX_INTRO_DELAY
    && introSec({ intro: { enabled: false, duration: 5 } }) === 0,
  `${MIN_INTRO}..${MAX_INTRO}, delay 0..${MAX_INTRO_DELAY}, off = 0`);

  t('the backgrounds are the ending\'s, with "none" saying what shows through');
  ok(INTRO_BACKGROUNDS.length === 3 && INTRO_BACKGROUNDS.find((b) => b.key === 'none').label.includes('opening')
    && INTRO_BACKGROUNDS.find((b) => b.key === 'colour'), INTRO_BACKGROUNDS.map((b) => b.key).join());

  t('the design-library copy drops the picture but keeps the look');
  const stripped = stripIntroFiles({ enabled: true, duration: 3,
    background: { kind: 'image', asset: 'cover.png', colour: '#000000' } });
  ok(stripped.background.asset === null && stripped.background.kind === 'image' && stripped.duration === 3,
    JSON.stringify(stripped.background));

  console.log('B. the clock');

  t('on from the first frame, the transition is the last part of its length, the narration begins after it');
  const clk = introClock(withIntro());
  ok(clk && near(clk.start, 0) && near(clk.leave, INTRO - 1) && near(clk.end, INTRO) && near(clk.hold, INTRO)
    && near(clk.d, 1) && near(clk.span, INTRO),
  clk ? `start ${clk.start} leave ${clk.leave} end ${clk.end} hold ${clk.hold} d ${clk.d} span ${clk.span}` : 'null');

  t('a delay holds the opening scene after the card has gone, and adds to the video');
  const dl = withIntro({ delay: 2 });
  const clkD = introClock(dl);
  ok(near(introSec(dl), INTRO + 2) && near(clkD.end, INTRO) && near(clkD.hold, INTRO + 2)
    && near(dl.__totalSec, INTRO + 2 + MAIN), `end ${clkD.end} hold ${clkD.hold} video ${dl.__totalSec}`);

  t('a transition longer than the intro is capped to it - the card is whole at the first frame');
  const tooLong = withIntro({ transition: { ...defaultTransition('dissolve'), duration: 6 } });
  ok(near(introClock(tooLong).d, INTRO) && near(introClock(tooLong).leave, 0), `d ${introClock(tooLong).d}`);

  t('a cut has no departure: the card is simply gone as the narration begins');
  const clkCut = introClock(withIntro({ transition: null }));
  ok(near(clkCut.d, 0) && near(clkCut.leave, clkCut.end), `d ${clkCut.d}`);

  t('the departure runs 0..1 over the last part, is 0 while the card holds, and null once it has gone');
  const f1 = withIntro();
  ok(near(introReveal(f1, 0).p, 0) && near(introReveal(f1, 2).p, 0) && near(introReveal(f1, 3).p, 0)
    && near(introReveal(f1, 3.5).p, 0.5) && near(introReveal(f1, 3.999).p, 0.999, 1e-3)
    && introReveal(f1, INTRO) === null && introReveal(f1, 7) === null && near(introReveal(f1, 2.5).local, 2.5),
  'holds, then leaves, then gone');

  t('the hold-back is the intro\'s length on the main clock, delay included');
  ok(near(holdTo(withIntro()), -INTRO) && near(holdTo(withIntro({ delay: 2 })), -(INTRO + 2)), `${holdTo(withIntro())}`);

  console.log('C. the hold at the front');

  t('an element starting with the narration is held back to the first frame; one starting later is not');
  const [heldStart] = elRange(withNarration, MAIN, undefined, -INTRO);
  const [laterStart] = elRange(later, MAIN, undefined, -INTRO);
  const [noHold] = elRange(withNarration, MAIN);
  ok(near(heldStart, -INTRO) && near(laterStart, 2) && near(noHold, 0),
    `held to ${heldStart}, later ${laterStart}, without a hold ${noHold}`);

  t('...through elementWindows too: a shot, an image, a background animation');
  const shot = newElement('animation', { role: 'storyboard', start: 0, end: 5 });
  const pic = newElement('animation', { role: 'image', start: 0, end: 5 });
  const bgAnim = newElement('animation', { role: 'background' });
  ok(near(elementWindows(shot, MAIN, [], [shot], undefined, -INTRO)[0][0], -INTRO)
    && near(elementWindows(pic, MAIN, [], [pic], undefined, -INTRO)[0][0], -INTRO)
    && near(elementWindows(bgAnim, MAIN, [], [bgAnim], undefined, -INTRO)[0][0], -INTRO)
    && near(elementWindows(shot, MAIN, [], [shot])[0][0], 0),
  'all three begin under the intro');

  t('drawFrame stamps it: the held element is painted under the card at the first frame, the later one is not');
  const first = frameOps(withIntro({ background: { kind: 'none' } }), 0.5);
  ok(has(first, '#111111') && !has(first, '#333333'), `with: ${has(first, '#111111')}, later: ${has(first, '#333333')}`);

  console.log('D. what is drawn');

  t('a flow with no intro draws exactly what it always drew');
  const before = newFlow();
  delete before.intro;                  // a chapter saved before intros existed
  before.elements = [withNarration];
  before.__totalSec = MAIN;
  const off = { ...before, intro: { ...newIntro(), enabled: false } };
  const same = [0, 2.5, 9.9].every((at) => frameOps(before, at).join('|') === frameOps(off, at).join('|'));
  ok(same && !frameOps(off, 0.1).some((o) => o.startsWith('fillRect:#0000aa')), 'op for op');

  t('the card is painted at the first frame, over the scene');
  const f0 = frameOps(withIntro(), 0);
  const cardAt = f0.findIndex((o) => o.startsWith('fillRect:#0000aa'));
  ok(card(f0) === 1 && cardAt > f0.indexOf('fillRect:#202020:1920x1080'), `card at ${cardAt}`);

  t('while the card holds there is no clip; while it leaves there is one; once gone there is no card');
  const holding = frameOps(withIntro(), 1);
  const cardHold = holding.findIndex((o) => o.startsWith('fillRect:#0000aa'));
  const holdOps = holding.slice(holding.lastIndexOf('save', cardHold));
  const leaving = frameOps(withIntro(), INTRO - 0.5);
  const cardLeave = leaving.findIndex((o) => o.startsWith('fillRect:#0000aa'));
  const gone = frameOps(withIntro(), INTRO + 0.1);
  ok(cardHold > 0 && !holdOps.includes('clip') && cardLeave > 0 && leaving.slice(0, cardLeave).includes('clip')
    && card(gone) === 0, `hold clip ${holdOps.includes('clip')}, leave clip ${leaving.slice(0, cardLeave).includes('clip')}, gone ${card(gone)}`);

  t('the main scene is shifted: a word measured at 1..2 s is painted at 1..2 s plus the intro');
  ok(!frameOps(withIntro({ background: { kind: 'none' } }), 1.5).includes('text:hello')
    && frameOps(withIntro(), INTRO + 1.5).includes('text:hello')
    && !frameOps(withIntro(), INTRO + 3.5).includes('text:hello'),
  'absent at 1.5, present at intro + 1.5, gone at intro + 3.5');

  t('...and with a delay, later still: the opening scene holds alone first');
  const delayed = withIntro({ delay: 2, background: { kind: 'none' } });
  const inHold = frameOps(delayed, INTRO + 1);
  ok(!inHold.includes('text:hello') && card(inHold) === 0 && has(inHold, '#111111')
    && frameOps(delayed, INTRO + 2 + 1.5).includes('text:hello'),
  'no card, no words, the held rect; the word at intro + delay + 1.5');

  t('the ending still lands after the narration\'s end - on the shifted clock');
  const both = withIntro({}, true);
  const endCard = (ops) => ops.filter((o) => o.startsWith('fillRect:#aa0000')).length;
  ok(near(both.__totalSec, INTRO + MAIN + 3) && endCard(frameOps(both, INTRO + MAIN - 0.5)) === 0
    && endCard(frameOps(both, INTRO + MAIN + 0.5)) === 1 && endCard(frameOps(both, INTRO + MAIN + 2.9)) === 1,
  `video ${both.__totalSec}; ending arrives at ${INTRO + MAIN}`);

  t('an intro element is timed on video time: start 2 = two seconds into the video');
  ok(!frameOps(withIntro(), 1.5).includes('text:A TITLE') && frameOps(withIntro(), 2.5).includes('text:A TITLE'),
    'absent at 1.5, present at 2.5');

  t('an intro element never paints in the scene, however late its start');
  ok(!frameOps(withIntro(), INTRO + 2).includes('text:A TITLE') && !frameOps(withIntro(), INTRO + 5).includes('ellipse'),
    'the title and the ellipse leave with the card');

  t('"to the end" for an intro element means the end of the card');
  ok(frameOps(withIntro(), INTRO - 0.1).includes('ellipse') && !frameOps(withIntro(), INTRO + 0.1).includes('ellipse'),
    'up at the last frame of the card, gone after');

  t('a `none` background paints no card, so the opening scene shows through');
  const seeThrough = frameOps(withIntro({ background: { kind: 'none' } }), 1);
  ok(card(seeThrough) === 0 && seeThrough.includes('ellipse') && has(seeThrough, '#111111'),
    'no card, the ellipse and the held rect both drawn');

  t('an image background paints the colour first and the picture over it, clipped to the frame');
  const pic2 = recCtx();
  drawFrame(pic2, withIntro({ background: { kind: 'image', asset: 'cover.png', colour: '#0000aa', fit: 'contain' } }),
    lines, 1, { 'cover.png': { width: 100, height: 100, tag: 'cover' } });
  const ci = pic2.ops.findIndex((o) => o.startsWith('fillRect:#0000aa'));
  const ii = pic2.ops.indexOf('image:cover');
  ok(ci >= 0 && ii > ci && pic2.ops.slice(ci, ii).includes('clip'), `colour at ${ci}, picture at ${ii}`);

  t('a GL transition falls back to a fade where there is no WebGL');
  const glf = withIntro({ transition: { ...defaultTransition('gl:ripple'), duration: 1 } });
  const glOps = frameOps(glf, INTRO - 0.5);
  ok(card(glOps) === 1 && !glOps.includes('clip'), 'painted, no clip (alpha fade instead)');

  t('a storyboard inside the intro is its own sequence on the intro\'s clock');
  const s1 = newElement('animation', { id: 's1', role: 'storyboard', scope: INTRO_SCOPE, start: 0, end: 2,
    asset: 'a.png', transition: { ...defaultTransition('wipe'), duration: 0.5 } });
  const s2 = newElement('animation', { id: 's2', role: 'storyboard', scope: INTRO_SCOPE, start: 2, end: null,
    asset: 'b.png' });
  const bitmaps = { 'a.png': { width: 8, height: 8, tag: 'a' }, 'b.png': { width: 8, height: 8, tag: 'b' } };
  const sbFlow = withIntro({ transition: null });
  sbFlow.elements = [s1, s2];
  const seqOps = (at) => { const c = recCtx(); drawFrame(c, sbFlow, lines, at, bitmaps); return c.ops; };
  const afterCard = (ops) => ops.slice(ops.findIndex((o) => o.startsWith('fillRect:#0000aa')));
  ok(afterCard(seqOps(1)).includes('image:a') && !afterCard(seqOps(1)).includes('image:b')
    && afterCard(seqOps(1.75)).includes('image:a') && afterCard(seqOps(1.75)).includes('image:b')
    && !afterCard(seqOps(3)).includes('image:a') && afterCard(seqOps(3)).includes('image:b')
    && !seqOps(INTRO + 1).some((o) => o.startsWith('image:')),
  '1: a; 1.75: a then b; 3: b; none in the scene');

  t('scope is the one test of what belongs to the intro');
  ok(isIntroElement(introEll) && !isIntroElement(withNarration) && !isIntroElement(null)
    && !isIntroElement(newElement('rect', { scope: 'ending' })), 'scope: intro');

  // The departure's fade reaches the card's pictures through the same alpha rule
  // as the ending, pinned in the ending suite's section H.

  console.log(failures ? `\n${failures} FAILED` : '\nall green');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
