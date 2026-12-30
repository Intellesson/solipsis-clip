#!/usr/bin/env node
/*
 * maths-elements.cjs - NarrativeFlow's elements (flow/elements.js)
 * and the storyboard transitions, painted by the same drawFrame the encoder calls.
 *
 *   node test/narrative-flow/maths-elements.cjs      exit 0 = green
 *
 * Spans and windows (null ends mean the whole video), the two bands split at
 * layer 0, fit maths, animation containers timed from the narration (merged
 * turns, padding that never makes one element live twice), delays, ticking and
 * scrolling loops, locks, storyboard order and reveals, culling, independent
 * turns, drop shadows, and transitions as enter and exit animations.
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

(async () => {
  const E = await import(pathToFileURL(
    path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow', 'elements.js')).href);
  const { newElement, elRange, elementRect, elementState, fitRect, originOffset,
    drawElements, ELEMENT_KINDS, ELEMENT_ANIMATIONS, animsBySlot, defaultAnimConfig,
    kindSpec, ORIGINS, speakingSpans, elementWindows, elementBand, isAnimation,
    stateInWindow, SPEAK_MERGE_GAP, roleSpec, ANIMATION_ROLES, pivotPoint, slotList, isStoryboard, storyboardShots,
    storyboardEntry, storyboardReveal } = E;
  const elementSpan = (el, total) => { const [s2, e2] = elRange(el, total); return { start: s2, end: e2 }; };

  const dims = { w: 1920, h: 1080 };
  const TOTAL = 20;

  console.log('A. the model');

  t('a new element has an id and pixel geometry');
  const el = newElement('rect');
  ok(!!el.id && el.width > 0 && el.height > 0, `${el.id} ${el.width}x${el.height}`);

  t('two elements never share an id');
  ok(newElement('rect').id !== newElement('rect').id, 'unique');

  t('every kind in the catalog can be created');
  const bad = ELEMENT_KINDS.filter((k) => newElement(k.key).kind !== k.key);
  ok(bad.length === 0, bad.length ? bad.map((k) => k.key).join(',') : ELEMENT_KINDS.map((k) => k.key).join(', '));

  t('an unknown kind falls back rather than throwing');
  ok(kindSpec('nope').key === ELEMENT_KINDS[0].key, kindSpec('nope').key);

  t('opts override the defaults');
  const o = newElement('image', { asset: 'media/a.png', x: 100 });
  ok(o.asset === 'media/a.png' && near(o.x, 100) && o.width > 0, 'merged');

  t('every element carries all three animation slots, whatever its kind');
  const missing = ELEMENT_KINDS.filter((k) => {
    const e2 = newElement(k.key);
    return !e2.anims || !('enter' in e2.anims) || !('loop' in e2.anims) || !('exit' in e2.anims);
  });
  ok(missing.length === 0, missing.length ? missing.map((k) => k.key).join(',') : 'enter/loop/exit on all');

  console.log('B. spans');

  t('null ends mean the whole video');
  const s1 = elementSpan(newElement('rect'), TOTAL);
  ok(near(s1.start, 0) && near(s1.end, TOTAL), `${s1.start} - ${s1.end}`);

  t('an explicit span is honoured');
  const s2 = elementSpan(newElement('rect', { start: 3, end: 8 }), TOTAL);
  ok(near(s2.start, 3) && near(s2.end, 8), `${s2.start} - ${s2.end}`);

  t('an end past the video is clamped to it');
  ok(near(elementSpan(newElement('rect', { start: 1, end: 999 }), TOTAL).end, TOTAL), `${TOTAL}`);

  t('a span can never invert, however it is typed');
  const s4 = elementSpan(newElement('rect', { start: 9, end: 2 }), TOTAL);
  ok(s4.end > s4.start, `${s4.start} - ${s4.end}`);

  t('a negative start is clamped to zero');
  ok(near(elementSpan(newElement('rect', { start: -5 }), TOTAL).start, 0), '0');

  t('an unknown video length leaves an open-ended element on, never a flash');
  // A caller that does not stamp the video's length must still get an
  // unbounded span for a "whole video" element, not a flicker.
  const noTotal = elementSpan(newElement('rect'), 0);
  ok(noTotal.end > 1e6, `${noTotal.end}`);

  t('...and an element that is on screen stays drawn without a length');
  const openEl = newElement('rect', { enter: { type: 'none' }, exit: { type: 'none' } });
  ok(elementState(openEl, 500, 0).visible === true, 'still on');

  console.log('C. when an element is on screen');

  const plain = newElement('rect', { start: 5, end: 10, enter: { type: 'none' }, exit: { type: 'none' } });

  t('invisible before its span');
  ok(elementState(plain, 4.9, TOTAL).visible === false, 'hidden');

  t('visible through its span');
  ok(elementState(plain, 5, TOTAL).visible && elementState(plain, 7.5, TOTAL).visible
    && elementState(plain, 10, TOTAL).visible, 'on');

  t('invisible after it');
  ok(elementState(plain, 10.1, TOTAL).visible === false, 'gone');

  t('an enter animation plays over the first `duration` seconds it is up');
  const fading = newElement('rect', { start: 5, end: 10,
    anims: { enter: defaultAnimConfig('fade_in'), loop: null, exit: null } });
  const early = elementState(fading, 5.2, TOTAL);
  ok(early.visible && early.opacity > 0.1 && early.opacity < 0.95,
    `opacity ${early.opacity.toFixed(2)}`);

  t('...and is fully up once that duration has passed');
  ok(near(elementState(fading, 6.5, TOTAL).opacity, 1, 0.02),
    elementState(fading, 6.5, TOTAL).opacity.toFixed(3));

  t('an exit animation plays over the last seconds, ending at the out-point');
  const leaving = newElement('rect', { start: 5, end: 10,
    anims: { enter: null, loop: null, exit: defaultAnimConfig('fade_out') } });
  const going = elementState(leaving, 9.6, TOTAL);
  ok(going.visible && going.opacity < 0.95 && going.opacity > 0.02,
    `opacity ${going.opacity.toFixed(2)}`);

  t('...and it is gone past the out-point');
  ok(elementState(leaving, 10.1, TOTAL).visible === false, 'gone');

  t('the element opacity multiplies the animation, never replaces it');
  const half = newElement('rect', { start: 0, end: 10, opacity: 0.5 });
  ok(near(elementState(half, 5, TOTAL).opacity, 0.5), `${elementState(half, 5, TOTAL).opacity}`);

  t('an unknown animation type is ignored rather than hiding the element');
  const odd = newElement('rect', { start: 0, end: 10,
    anims: { enter: { type: 'no_such_anim', duration: 0.5 }, loop: null, exit: null } });
  const mid = elementState(odd, 5, TOTAL);
  ok(mid.visible && mid.opacity > 0.9, `opacity ${mid.opacity.toFixed(2)}`);

  t('slide_in moves it and settles at zero');
  const sliding = newElement('rect', { start: 5, end: 10,
    anims: { enter: defaultAnimConfig('slide_in'), loop: null, exit: null } });
  const m0 = elementState(sliding, 5.05, TOTAL);
  const m1 = elementState(sliding, 6.5, TOTAL);
  ok(m0.dx < -10 && near(m1.dx, 0, 0.5), `${m0.dx.toFixed(1)} -> ${m1.dx.toFixed(1)}`);

  console.log('C2. the loop slot - the half an enter/exit-only port leaves out');

  t('every loop animation in the catalog is reachable');
  const loops = animsBySlot('loop').map((a) => a.type);
  ok(loops.length >= 8 && loops.includes('breathe') && loops.includes('slow_zoom_in'),
    loops.join(', '));

  t('breathe oscillates the scale about 1, and keeps oscillating');
  const br = newElement('rect', { start: 0, end: 10,
    anims: { enter: null, loop: defaultAnimConfig('breathe'), exit: null } });
  const scales = [0.25, 0.5, 0.75, 1, 8].map((tt) => elementState(br, tt, TOTAL).scale);
  ok(scales.some((v) => v > 1.001) && scales.some((v) => v < 0.999),
    scales.map((v) => v.toFixed(3)).join(', '));

  t('bob moves it up and down, still going late in the bar');
  const bob = newElement('rect', { start: 0, end: 10,
    anims: { enter: null, loop: defaultAnimConfig('bob'), exit: null } });
  const ys = [0.25, 0.75, 9.25].map((tt) => elementState(bob, tt, TOTAL).dy);
  ok(Math.max(...ys) > 1 && Math.min(...ys) < -1, ys.map((v) => v.toFixed(1)).join(', '));

  t('spin accumulates rotation rather than cycling back');
  const spin = newElement('rect', { start: 0, end: 10,
    anims: { enter: null, loop: defaultAnimConfig('spin'), exit: null } });
  ok(elementState(spin, 8, TOTAL).rot > elementState(spin, 2, TOTAL).rot,
    `${elementState(spin, 2, TOTAL).rot.toFixed(0)} -> ${elementState(spin, 8, TOTAL).rot.toFixed(0)}`);

  t('the Ken Burns zooms run once across the bar, not per cycle');
  // One eased ramp from 1 to `zoom` over the whole span, so the framing lands the
  // same however long the element is up.
  const kb = newElement('rect', { start: 0, end: 10,
    anims: { enter: null, loop: defaultAnimConfig('slow_zoom_in'), exit: null } });
  const z0 = elementState(kb, 0, TOTAL).scale;
  const z5 = elementState(kb, 5, TOTAL).scale;
  const z10 = elementState(kb, 10, TOTAL).scale;
  ok(near(z0, 1, 0.01) && z5 > z0 && z10 > z5 && near(z10, 1.15, 0.01),
    `${z0.toFixed(3)} -> ${z5.toFixed(3)} -> ${z10.toFixed(3)}`);

  t('a loop runs under an enter, so a logo can fade in while breathing');
  const both = newElement('rect', { start: 0, end: 10,
    anims: { enter: defaultAnimConfig('fade_in'), loop: defaultAnimConfig('breathe'), exit: null } });
  const b1 = elementState(both, 0.3, TOTAL);
  ok(b1.opacity < 0.99 && Math.abs(b1.scale - 1) > 1e-6,
    `opacity ${b1.opacity.toFixed(2)}, scale ${b1.scale.toFixed(4)}`);

  t('all three slots compose at once');
  const all3 = newElement('rect', { start: 0, end: 4, opacity: 1,
    anims: { enter: defaultAnimConfig('fade_in'), loop: defaultAnimConfig('bob'),
      exit: defaultAnimConfig('fade_out') } });
  const late = elementState(all3, 3.7, TOTAL);
  ok(late.visible && late.opacity < 0.95 && Math.abs(late.dy) > 0.001,
    `opacity ${late.opacity.toFixed(2)}, dy ${late.dy.toFixed(1)}`);

  console.log('D. geometry');

  t('origin l,t puts x,y at the top-left corner');
  const tl = newElement('rect', { x: 100, y: 200, width: 300, height: 150, origin: 'l,t' });
  const rtl = elementRect(tl);
  ok(near(rtl.x, 100) && near(rtl.y, 200), `${rtl.x},${rtl.y}`);

  t('origin c,m centres the element on x,y');
  const cm = newElement('rect', { x: 100, y: 200, width: 300, height: 150, origin: 'c,m' });
  const rcm = elementRect(cm);
  ok(near(rcm.x, -50) && near(rcm.y, 125) && near(rcm.w, 300), `${rcm.x},${rcm.y}`);

  t('origin r,b anchors the bottom-right corner');
  const rb = newElement('rect', { x: 100, y: 200, width: 300, height: 150, origin: 'r,b' });
  const rrb = elementRect(rb);
  ok(near(rrb.x, -200) && near(rrb.y, 50), `${rrb.x},${rrb.y}`);

  t('every origin in the catalog resolves to a finite offset');
  const badOrigin = ORIGINS.filter((o) => {
    const [ox, oy] = originOffset(newElement('rect', { origin: o.key }));
    return !Number.isFinite(ox) || !Number.isFinite(oy);
  });
  ok(badOrigin.length === 0, badOrigin.length ? badOrigin.map((o) => o.key).join(',') : `${ORIGINS.length} origins`);

  const r = { x: 0, y: 0, w: 400, h: 200 };

  t('contain fits the whole image inside the box');
  const c = fitRect('contain', r, 100, 100);   // square into a wide box
  ok(near(c.w, 200) && near(c.h, 200) && near(c.x, 100), `${c.w}x${c.h} at ${c.x}`);

  t('cover fills the box, overflowing instead of letterboxing');
  const cv = fitRect('cover', r, 100, 100);
  ok(near(cv.w, 400) && near(cv.h, 400) && cv.y < 0, `${cv.w}x${cv.h} at y ${cv.y}`);

  t('stretch takes the box exactly');
  const stx = fitRect('stretch', r, 100, 100);
  ok(near(stx.w, 400) && near(stx.h, 200), `${stx.w}x${stx.h}`);

  t('a missing image size cannot produce a NaN rect');
  const nan = fitRect('contain', r, 0, 0);
  ok(Number.isFinite(nan.w) && Number.isFinite(nan.h), `${nan.w}x${nan.h}`);

  console.log('E. bands - behind or in front of the narration');

  // A recording context, so the band split can be checked without a canvas.
  function recCtx() {
    const drawn = [];
    const clips = [];
    // Where the current path has reached, so a reveal's extent can be measured.
    let box = null;
    const at = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (!box) box = { x0: x, y0: y, x1: x, y1: y };
      else {
        box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y);
        box.x1 = Math.max(box.x1, x); box.y1 = Math.max(box.y1, y);
      }
    };
    const c = {
      drawn, clips, font: '', globalAlpha: 1, filter: '', fillStyle: '', strokeStyle: '',
      lineWidth: 1, textAlign: '', textBaseline: '', shadowColor: '', shadowBlur: 0,
      shadowOffsetY: 0,
      get pathBox() { return box; },
      save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
      clip() { clips.push(box); },
      beginPath() { box = null; }, closePath() {},
      moveTo(x, y) { at(x, y); }, lineTo(x, y) { at(x, y); }, arcTo() {},
      arc(x, y, r) { at(x - r, y - r); at(x + r, y + r); },
      rect(x, y, w, h) { at(x, y); at(x + w, y + h); },
      roundRect(x, y, w, h) { at(x, y); at(x + w, y + h); },
      ellipse(x, y, rx, ry) { drawn.push('ellipse'); at(x - rx, y - ry); at(x + rx, y + ry); },
      fill() { drawn.push('fill'); }, stroke() { drawn.push('stroke'); },
      fillRect() {}, clearRect() {},
      fillText(s) { drawn.push(`text:${s}`); },
      measureText(s) { return { width: String(s).length * 10 }; },
      drawImage() { drawn.push('image'); },
    };
    return c;
  }

  const flow = {
    __totalSec: TOTAL,
    elements: [
      newElement('rect', { layer: -1 }),
      newElement('ellipse', { layer: 2 }),
      newElement('text', { layer: 0, text: 'HELLO' }),
    ],
  };

  t('a negative layer draws in the under band only');
  const under = recCtx();
  drawElements(under, flow, dims, 5, {}, 'under', []);
  ok(under.drawn.includes('fill') && !under.drawn.includes('ellipse')
    && !under.drawn.some((d) => d.startsWith('text:')), under.drawn.join(','));

  t('zero and above draw in the over band only');
  const over = recCtx();
  drawElements(over, flow, dims, 5, {}, 'over', []);
  ok(over.drawn.includes('ellipse') && over.drawn.includes('text:HELLO'), over.drawn.join(','));

  t('every element lands in exactly one band - none drawn twice, none dropped');
  // Captions only, so each element produces one identifiable draw (a
  // shape logs a path and a fill).
  const named = { __totalSec: TOTAL, elements: ['back', 'mid', 'front'].map((n, i) =>
    newElement('text', { text: n, layer: i - 1, enter: { type: 'none' }, exit: { type: 'none' } })) };
  const u2 = recCtx(); const o2 = recCtx();
  drawElements(u2, named, dims, 5, {}, 'under', []);
  drawElements(o2, named, dims, 5, {}, 'over', []);
  const uNames = u2.drawn.filter((d) => d.startsWith('text:'));
  const oNames = o2.drawn.filter((d) => d.startsWith('text:'));
  ok(uNames.join(',') === 'text:back' && oNames.join(',') === 'text:mid,text:front',
    `under [${uNames.join(',')}] over [${oNames.join(',')}]`);

  t('an element outside its span is not drawn at all');
  const timed = { __totalSec: TOTAL, elements: [
    newElement('rect', { layer: 1, start: 12, end: 15, enter: { type: 'none' }, exit: { type: 'none' } })] };
  const off = recCtx();
  drawElements(off, timed, dims, 5, {}, 'over', []);
  ok(off.drawn.length === 0, off.drawn.join(','));

  t('an image element with no file drawn is a no-op, not a crash');
  const noFile = { __totalSec: TOTAL, elements: [newElement('image', { layer: 1 })] };
  const nf = recCtx();
  let threw = false;
  try { drawElements(nf, noFile, dims, 5, {}, 'over', []); } catch { threw = true; }
  ok(!threw && !nf.drawn.includes('image'), threw ? 'THREW' : 'skipped cleanly');

  t('a flow with no elements at all is fine');
  const empty = recCtx();
  let threw2 = false;
  try {
    drawElements(empty, { __totalSec: TOTAL }, dims, 5, {}, 'over', []);
    drawElements(empty, {}, dims, 5, {}, 'under', []);
  } catch { threw2 = true; }
  ok(!threw2 && empty.drawn.length === 0, threw2 ? 'THREW' : 'nothing drawn');

  t('layers draw back to front within a band');
  const order = { __totalSec: TOTAL, elements: [
    newElement('ellipse', { layer: 5, enter: { type: 'none' }, exit: { type: 'none' } }),
    newElement('rect', { layer: 1, enter: { type: 'none' }, exit: { type: 'none' } })] };
  const oc = recCtx();
  drawElements(oc, order, dims, 5, {}, 'over', []);
  ok(oc.drawn.indexOf('fill') < oc.drawn.indexOf('ellipse'),
    `${oc.drawn.join(',')} (lower layer first)`);


  // ── animations: containers the narration times ────────────────────────────

  const line = (speaker, start, end) => ({ speaker, start, end });

  t('consecutive lines by one speaker are one turn');
  const merged = speakingSpans([line('ann', 0, 2), line('ann', 2.3, 4), line('bob', 4.4, 6)]);
  ok(merged.length === 2 && merged[0].speaker === 'ann' && near(merged[0].end, 4)
    && merged[1].speaker === 'bob', JSON.stringify(merged));

  t('a real break between two of their lines ends the turn');
  const split = speakingSpans([line('ann', 0, 2), line('ann', 2 + SPEAK_MERGE_GAP + 0.5, 5)]);
  ok(split.length === 2, `${split.length} turns`);

  t('a gap exactly at the threshold still merges');
  const edge = speakingSpans([line('ann', 0, 2), line('ann', 2 + SPEAK_MERGE_GAP, 5)]);
  ok(edge.length === 1 && near(edge[0].end, 5), JSON.stringify(edge));

  t('unattributed lines group as their own speaker, not as everybody');
  const unattr = speakingSpans([line('', 0, 2), line('ann', 2.2, 4)]);
  ok(unattr.length === 2 && unattr[0].speaker === '', JSON.stringify(unattr));

  t('a background animation runs the whole video');
  const bgAnim = newElement('animation', { role: 'background', asset: 'bg.png' });
  const bgWins = elementWindows(bgAnim, TOTAL, []);
  ok(bgWins.length === 1 && near(bgWins[0][0], 0) && near(bgWins[0][1], TOTAL),
    JSON.stringify(bgWins));

  t('a background animation is behind the text whatever its layer says');
  const front = newElement('animation', { role: 'background', layer: 20 });
  ok(elementBand(front) === 'under', elementBand(front));

  t('an ordinary element still bands on its layer');
  ok(elementBand(newElement('rect', { layer: -1 })) === 'under'
    && elementBand(newElement('rect', { layer: 0 })) === 'over', 'layer 0 is the split');

  t('a character animation gets one window per turn');
  const spans = speakingSpans([line('ann', 1, 3), line('bob', 4, 6), line('ann', 8, 10)]);
  const chAnim = newElement('animation', { role: 'character', character: 'ann', asset: 'a.png' });
  const chWins = elementWindows(chAnim, TOTAL, spans);
  ok(chWins.length === 2, `${chWins.length} windows`);

  t("and it is exactly that character's turns");
  ok(near(chWins[0][0], 1) && near(chWins[0][1], 3)
    && near(chWins[1][0], 8) && near(chWins[1][1], 10), JSON.stringify(chWins));

  t('the enter runs before the first word, so the picture has landed on it');
  const led = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: { type: 'fade_in', duration: 0.5 }, loop: null, exit: null } });
  const ledWins = elementWindows(led, TOTAL, spans);
  ok(near(ledWins[0][0], 0.5) && near(ledWins[0][1], 3), JSON.stringify(ledWins[0]));

  t('the exit runs after the last word rather than over it');
  const tailed = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: null, loop: null, exit: { type: 'fade_out', duration: 0.4 } } });
  ok(near(elementWindows(tailed, TOTAL, spans)[0][1], 3.4),
    JSON.stringify(elementWindows(tailed, TOTAL, spans)[0]));

  t('padding never makes one animation overlap itself');
  // Two turns 2 s apart with a 3 s enter and exit: the windows must share the gap
  // rather than overlap.
  const tight = speakingSpans([line('ann', 1, 2), line('ann', 4, 5)]);
  const greedy = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: { type: 'fade_in', duration: 3 }, loop: null,
      exit: { type: 'fade_out', duration: 3 } } });
  const gw = elementWindows(greedy, TOTAL, tight);
  ok(gw.length === 2 && gw[0][1] <= gw[1][0] + 1e-9, JSON.stringify(gw));

  t('padding is clamped to the video, never before zero');
  const earlyTurn = speakingSpans([line('ann', 0.1, 2)]);
  const ew = elementWindows(greedy, TOTAL, earlyTurn);
  ok(ew[0][0] >= 0 && ew[0][1] <= TOTAL, JSON.stringify(ew));

  t('an animation bound to nobody never plays');
  const orphan = newElement('animation', { role: 'character', character: '', asset: 'a.png' });
  ok(elementWindows(orphan, TOTAL, spans).length === 0, 'no windows');

  t('a character who never speaks gets no windows');
  const absent = newElement('animation', { role: 'character', character: 'zed' });
  ok(elementWindows(absent, TOTAL, spans).length === 0, 'no windows');

  t('a character animation is drawn while they speak');
  const anFlow = { __totalSec: TOTAL, elements: [chAnim] };
  const bitmap = { 'a.png': { width: 100, height: 100 } };
  const during = recCtx();
  drawElements(during, anFlow, dims, 2, bitmap, 'over', spans);
  ok(during.drawn.includes('image'), during.drawn.join(',') || 'nothing');

  t('and not while somebody else does');
  const other = recCtx();
  drawElements(other, anFlow, dims, 5, bitmap, 'over', spans);
  ok(!other.drawn.includes('image'), other.drawn.join(',') || 'nothing');

  t('an animation is drawn at most once in a frame');
  // Two draws would stack two copies at different opacities.
  const once = recCtx();
  drawElements(once, anFlow, dims, 9, bitmap, 'over', spans);
  ok(once.drawn.filter((d) => d === 'image').length === 1, once.drawn.join(','));

  t('a background animation draws in the under band, not the over one');
  const bgFlow = { __totalSec: TOTAL, elements: [bgAnim] };
  const bgBitmap = { 'bg.png': { width: 100, height: 100 } };
  const bgUnder = recCtx(); const bgOver = recCtx();
  drawElements(bgUnder, bgFlow, dims, 5, bgBitmap, 'under', []);
  drawElements(bgOver, bgFlow, dims, 5, bgBitmap, 'over', []);
  ok(bgUnder.drawn.includes("image") && !bgOver.drawn.includes('image'),
    `under=${bgUnder.drawn.join(",")} over=${bgOver.drawn.join(",")}`);

  t('an empty container draws nothing rather than throwing');
  const hollow = { __totalSec: TOTAL,
    elements: [newElement('animation', { role: 'background' })] };
  const hc = recCtx();
  let threwA = false;
  try { drawElements(hc, hollow, dims, 5, {}, 'under', []); } catch { threwA = true; }
  ok(!threwA && !hc.drawn.includes('image'), threwA ? 'THREW' : 'skipped cleanly');

  t('no spans at all is fine - nothing is recorded yet');
  let threwB = false;
  try { drawElements(recCtx(), anFlow, dims, 2, bitmap, 'over', undefined); } catch { threwB = true; }
  ok(!threwB, threwB ? 'THREW' : 'handled');

  t('the animation roles are background, character, storyboard and image, and nothing else');
  ok(ANIMATION_ROLES.map((r) => r.key).join(',') === 'background,character,storyboard,image',
    ANIMATION_ROLES.map((r) => r.key).join(','));

  t('an image is an authored role: its bar is its window, and its layer decides its band');
  const pic = newElement('animation', { role: 'image', start: 2, end: 5, layer: 0 });
  const picWins = elementWindows(pic, TOTAL, [], [pic]);
  ok(roleSpec('image').authored === true && picWins.length === 1
    && near(picWins[0][0], 2) && near(picWins[0][1], 5)
    && elementBand(pic) === 'over' && elementBand({ ...pic, layer: -1 }) === 'under',
  `${JSON.stringify(picWins)} ${elementBand(pic)}`);

  t('an unknown role falls back rather than vanishing');
  ok(roleSpec('nonsense').key === 'background' && isAnimation({ kind: 'animation' }),
    'falls back to background');

  t('a derived window animates exactly like an authored bar');
  // A character animation fading in over its turn must match an element fading
  // in over a bar of the same length (both use stateInWindow).
  const wSpan = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: { type: 'fade_in', duration: 1 }, loop: null, exit: null } });
  const [ws0, we0] = elementWindows(wSpan, TOTAL, spans)[0];
  const derived = stateInWindow(wSpan, ws0 + 0.5, ws0, we0);
  const authored = elementState(newElement('image', { start: 0, end: we0 - ws0,
    anims: { enter: { type: 'fade_in', duration: 1 }, loop: null, exit: null } }), 0.5, TOTAL);
  ok(near(derived.opacity, authored.opacity, 1e-9),
    `${derived.opacity} vs ${authored.opacity}`);


  t('equal layers draw in array order, so the last one is on top');
  // Equal layers draw in array order; the editor's hit test relies on it.
  const tie = { __totalSec: TOTAL, elements: [
    newElement('rect', { layer: 0 }),
    newElement('ellipse', { layer: 0 })] };
  const tc = recCtx();
  drawElements(tc, tie, dims, 5, {}, 'over', []);
  ok(tc.drawn.indexOf('fill') < tc.drawn.indexOf('ellipse'),
    `${tc.drawn.join(',')} (rect first, ellipse on top)`);


  // ── delays ───────────────────────────────────────────────────────────────

  t('every animation in the catalog carries a delay');
  // Every element animation must offer a delay.
  const noDelayD2 = Object.entries(ELEMENT_ANIMATIONS)
    .filter(([, spec]) => !spec.params.some((prm) => prm.name === 'delay'))
    .map(([k]) => k);
  ok(noDelayD2.length === 0, noDelayD2.join(',') || 'all of them');

  t('and its default is zero, so nothing moves for an existing flow');
  ok(Object.values(ELEMENT_ANIMATIONS)
    .every((spec) => spec.params.find((prm) => prm.name === 'delay').default === 0), 'all zero');

  t('an enter delay holds the pre-animation pose, then plays');
  const lateIn = newElement("rect", { start: 0, end: 10,
    anims: { enter: { type: 'fade_in', duration: 0.8, delay: 1 }, loop: null, exit: null } });
  const atOpenD2 = elementState(lateIn, 0, TOTAL);
  const stillWaitingD2 = elementState(lateIn, 0.9, TOTAL);
  const arrivingD2 = elementState(lateIn, 1.4, TOTAL);
  const arrivedD2 = elementState(lateIn, 1.85, TOTAL);
  ok(near(atOpenD2.opacity, 0) && near(stillWaitingD2.opacity, 0)
    && arrivingD2.opacity > 0.1 && arrivingD2.opacity < 1 && near(arrivedD2.opacity, 1, 0.02),
  `${atOpenD2.opacity} / ${stillWaitingD2.opacity} / ${arrivingD2.opacity.toFixed(2)} / ${arrivedD2.opacity.toFixed(2)}`);

  t('a loop delay leaves the element at rest until it starts');
  const lateBobD2 = newElement('rect', { start: 0, end: 10,
    anims: { enter: null, loop: { type: 'bob', height: 20, speed: 1, delay: 2 }, exit: null } });
  ok(near(elementState(lateBobD2, 0.5, TOTAL).dy, 0) && near(elementState(lateBobD2, 2, TOTAL).dy, 0)
    && Math.abs(elementState(lateBobD2, 2.25, TOTAL).dy) > 1,
  `${elementState(lateBobD2, 0.5, TOTAL).dy} then ${elementState(lateBobD2, 2.25, TOTAL).dy.toFixed(1)}`);

  t('an exit delay keeps the element up longer instead of cutting it short');
  const lingerD2 = newElement('rect', { start: 0, end: 5,
    anims: { enter: null, loop: null, exit: { type: 'fade_out', duration: 1, delay: 2 } } });
  const [, lingerEndD2] = elRange(lingerD2, TOTAL);
  ok(near(lingerEndD2, 7), `${lingerEndD2}`);

  t('and it is a hold: still solid past the bar, then it fades');
  const heldD2 = elementState(lingerD2, 5.5, TOTAL);
  const goingD2 = elementState(lingerD2, 6.5, TOTAL);
  const goneD2 = elementState(lingerD2, 7.5, TOTAL);
  ok(near(heldD2.opacity, 1) && goingD2.opacity > 0 && goingD2.opacity < 1 && !goneD2.visible,
    `${heldD2.opacity} / ${goingD2.opacity.toFixed(2)} / ${goneD2.visible}`);

  t("a character animation's turn is padded by the delay too");
  // The padding includes the delay, or the fade would run over the next speaker.
  const spansDD2 = speakingSpans([line('ann', 1, 3), line('bob', 9, 11)]);
  const lingerCharD2 = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: null, loop: null, exit: { type: 'fade_out', duration: 1, delay: 2 } } });
  ok(near(elementWindows(lingerCharD2, TOTAL, spansDD2)[0][1], 6),
    JSON.stringify(elementWindows(lingerCharD2, TOTAL, spansDD2)[0]));

  t('a delayed enter still lands on the first word of the turn');
  const ledLateD2 = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: { type: 'fade_in', duration: 1, delay: 0.5 }, loop: null, exit: null } });
  const lwD2 = elementWindows(ledLateD2, TOTAL, spansDD2)[0];
  ok(near(lwD2[0], 1 - 1.5) || near(lwD2[0], 0), `${JSON.stringify(lwD2)} (clamped at 0)`);
  const midWaitD2 = elementState({ ...ledLateD2, start: 0, end: 10, kind: 'rect' }, 0.25, TOTAL);
  ok(near(midWaitD2.opacity, 0), `${midWaitD2.opacity} during the wait`);

  t('a delay never lets one animation overlap itself');
  const tightDD2 = speakingSpans([line('ann', 1, 2), line('ann', 4, 5)]);
  const greedyDD2 = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: { type: 'fade_in', duration: 1, delay: 2 }, loop: null,
      exit: { type: 'fade_out', duration: 1, delay: 2 } } });
  const gwDD2 = elementWindows(greedyDD2, TOTAL, tightDD2);
  ok(gwDD2.length === 2 && gwDD2[0][1] <= gwDD2[1][0] + 1e-9, JSON.stringify(gwDD2));


  // ── ticking rotation, and the pivot it turns about ───────────────────────

  t('the ticking rotation is a loop animation');
  ok(ELEMENT_ANIMATIONS.tick && ELEMENT_ANIMATIONS.tick.slot === 'loop'
    && animsBySlot('loop').some((a) => a.type === 'tick'),
  'in the loop slot and offered in the panel');

  const tickerTk = (over, extra) => newElement('rect', { start: 0, end: 60,
    anims: { enter: null, exit: null,
      loop: { type: 'tick', steps: 60, rate: 1, snap: over, reverse: false, ...extra } } });
  const rotAtTk = (el, tt) => elementState(el, tt, 60).rot;

  t('it holds between marks instead of gliding');
  // A tick holds still between marks, unlike a spin at the same average speed.
  const deadTk = tickerTk(0);
  ok(near(rotAtTk(deadTk, 0.3), rotAtTk(deadTk, 0.9)) && near(rotAtTk(deadTk, 0.3), 0),
    `${rotAtTk(deadTk, 0.3)} vs ${rotAtTk(deadTk, 0.9)}`);

  t('and snaps a whole mark at the boundary');
  ok(near(rotAtTk(deadTk, 1.1), 6) && near(rotAtTk(deadTk, 2.5), 12),
    `${rotAtTk(deadTk, 1.1)} then ${rotAtTk(deadTk, 2.5)}`);

  t('sixty marks at one a second is a full turn a minute');
  ok(near(rotAtTk(deadTk, 59.9), 354) && near(rotAtTk(deadTk, 30.5), 180),
    `${rotAtTk(deadTk, 59.9)} at 59.9s`);

  t('marks per turn actually changes the step');
  const twelveTk = newElement('rect', { start: 0, end: 60,
    anims: { enter: null, exit: null,
      loop: { type: 'tick', steps: 12, rate: 1, snap: 0 } } });
  ok(near(elementState(twelveTk, 1.5, 60).rot, 30), `${elementState(twelveTk, 1.5, 60).rot}`);

  t('anticlockwise goes the other way');
  const backTk = tickerTk(0, { reverse: true });
  ok(near(rotAtTk(backTk, 2.5), -12), `${rotAtTk(backTk, 2.5)}`);

  t('the overshoot is largest just after the jump and gone before the next');
  const springyTk = tickerTk(0.5);
  const justAfterTk = Math.abs(rotAtTk(springyTk, 1.01) - 6);
  const settledTk = Math.abs(rotAtTk(springyTk, 1.6) - 6);
  ok(justAfterTk > 1 && near(settledTk, 0, 1e-9), `${justAfterTk.toFixed(2)} then ${settledTk}`);

  t('and zero overshoot is a dead mechanical step');
  let wobbledTk = false;
  for (let tt = 1; tt < 2; tt += 0.01) if (!near(rotAtTk(deadTk, tt), 6, 1e-9)) wobbledTk = true;
  ok(!wobbledTk, wobbledTk ? 'wobbledTk' : 'flat across the whole tick');

  t('a new element pivots on its origin, not on some default of its own');
  const centredTk = newElement('rect', { x: 500, y: 400, width: 200, height: 100, origin: 'c,m' });
  ok(near(pivotPoint(centredTk)[0], 500) && near(pivotPoint(centredTk)[1], 400),
    pivotPoint(centredTk).join(','));

  t('...whichever origin that is');
  const corneredTk = newElement('rect', { x: 500, y: 400, width: 200, height: 100, origin: 'r,b' });
  ok(near(pivotPoint(corneredTk)[0], 500) && near(pivotPoint(corneredTk)[1], 400),
    pivotPoint(corneredTk).join(','));

  t('a custom pivot is a fraction of the element box');
  const handElTk = newElement('rect', { x: 0, y: 0, width: 200, height: 100, origin: 'l,t',
    pivot: { x: 0.5, y: 0.9 } });
  ok(near(pivotPoint(handElTk)[0], 100) && near(pivotPoint(handElTk)[1], 90),
    pivotPoint(handElTk).join(','));

  t('and it may sit outside the box, which is the clock-hand case');
  const swungTk = newElement('rect', { x: 0, y: 0, width: 200, height: 100, origin: 'l,t',
    pivot: { x: 0.5, y: 1.8 } });
  ok(near(pivotPoint(swungTk)[1], 180), `${pivotPoint(swungTk)[1]}`);

  t('a malformed pivot falls back to the origin rather than drawing at NaN');
  const badTk = newElement('rect', { x: 500, y: 400, width: 200, height: 100, origin: 'c,m',
    pivot: { x: 'nonsense' } });
  ok(near(pivotPoint(badTk)[0], 500) && near(pivotPoint(badTk)[1], 400), pivotPoint(badTk).join(','));


  // ── scrolling, and stacking several animations in one slot ───────────────

  const scroller = (over) => newElement('image', { asset: 'a.png', start: 0, end: 60,
    x: 0, y: 0, width: 400, height: 200, origin: 'l,t',
    anims: { enter: [], exit: [], loop: [{ type: 'scroll', ...over }] } });
  const bmp = { 'a.png': { width: 400, height: 200 } };

  t('scroll is a loop animation, and does not move the element itself');
  const scrLeft = scroller({ direction: 'left', speed: 60 });
  const scrSt = elementState(scrLeft, 2, 60);
  ok(ELEMENT_ANIMATIONS.scroll.slot === 'loop'
    && near(scrSt.dx, 0) && near(scrSt.dy, 0) && scrSt.scroll,
  `dx ${scrSt.dx}, scroll ${JSON.stringify(scrSt.scroll)}`);

  t('...it moves the content, at the speed asked for');
  ok(scrSt.scroll.axis === 'x' && near(scrSt.scroll.dist, 120),
    `${scrSt.scroll.axis} ${scrSt.scroll.dist}`);

  t('the opposite direction is the opposite sign, not a special case');
  const scrRight = elementState(scroller({ direction: 'right', speed: 60 }), 2, 60);
  ok(near(scrRight.scroll.dist, -120), `${scrRight.scroll.dist}`);

  t('up and down scroll the other axis');
  const scrUp = elementState(scroller({ direction: 'up', speed: 30 }), 2, 60);
  const scrDown = elementState(scroller({ direction: 'down', speed: 30 }), 2, 60);
  ok(scrUp.scroll.axis === 'y' && near(scrUp.scroll.dist, 60)
    && near(scrDown.scroll.dist, -60), `${scrUp.scroll.dist} / ${scrDown.scroll.dist}`);

  t('it wraps: with no gap the box is never empty');
  // The box stays covered as the content wraps: two copies while the seam is on
  // screen, one when a copy sits exactly over the box.
  const wrapFlow = { __totalSec: 60, elements: [scrLeft] };
  let thinnest = 99;
  for (let tt = 0; tt < 20; tt += 0.37) {
    const c = recCtx();
    drawElements(c, wrapFlow, dims, tt, bmp, 'over', []);
    thinnest = Math.min(thinnest, c.drawn.filter((x) => x === 'image').length);
  }
  ok(thinnest >= 1, `fewest copies in any frame: ${thinnest}`);

  t('and it really does draw a second copy while the seam crosses');
  // 400 wide at 60 px/s: at 3.33 s the seam is dead centre.
  const seam = recCtx();
  drawElements(seam, wrapFlow, dims, 400 / 60 / 2, bmp, 'over', []);
  ok(seam.drawn.filter((x) => x === 'image').length === 2,
    `${seam.drawn.filter((x) => x === 'image').length} copies mid-seam`);

  t('a letterboxed picture tiles by the picture, not by its box');
  // A `contain` picture fills a narrow slice of a wide box, so copies step by the
  // picture plus the gap: five touching copies fit across this strip.
  const wideStrip = { __totalSec: 60, elements: [newElement('image', {
    asset: 'sq.png', start: 0, end: 60, x: 0, y: 0, width: 1000, height: 200,
    origin: 'l,t', fit: 'contain',
    anims: { enter: [], exit: [], loop: [{ type: 'scroll', direction: 'left', speed: 60, gap: 0 }] },
  })] };
  const sq = { 'sq.png': { width: 200, height: 200 } };
  const strip = recCtx();
  drawElements(strip, wideStrip, dims, 1.7, sq, 'over', []);
  ok(strip.drawn.filter((x) => x === 'image').length >= 5,
    `${strip.drawn.filter((x) => x === 'image').length} copies across the strip`);

  t('and a picture far smaller than its box cannot lock the frame up');
  // A square image in a 6000x8 strip is 8 px wide; the copy cap keeps the frame
  // from hanging.
  const speck = { __totalSec: 60, elements: [newElement('image', {
    asset: 'px.png', start: 0, end: 60, x: 0, y: 0, width: 6000, height: 8,
    origin: 'l,t', fit: 'contain',
    anims: { enter: [], exit: [], loop: [{ type: 'scroll', direction: 'left', speed: 10 }] },
  })] };
  const tiny = recCtx();
  drawElements(tiny, speck, dims, 3, { 'px.png': { width: 1, height: 1 } }, 'over', []);
  const drew = tiny.drawn.filter((x) => x === 'image').length;
  ok(drew > 0 && drew <= 512, `${drew} copies, capped`);

  t('a gap between copies leaves real empty stretches');
  // The gap defaults to zero. A copy wholly inside a gap is skipped, not drawn
  // and clipped.
  const spaced = { __totalSec: 60,
    elements: [scroller({ direction: 'left', speed: 60, gap: 800 })] };
  let sawEmpty = false;
  let sawFull = false;
  for (let tt = 0; tt < 40; tt += 0.31) {
    const c = recCtx();
    drawElements(c, spaced, dims, tt, bmp, 'over', []);
    const n = c.drawn.filter((x) => x === 'image').length;
    if (n === 0) sawEmpty = true;
    if (n >= 1) sawFull = true;
  }
  ok(sawEmpty && sawFull && ELEMENT_ANIMATIONS.scroll.params
    .find((prm) => prm.name === 'gap').default === 0,
  `empty stretches ${sawEmpty}, objects ${sawFull}, default 0`);

  t('and it never stops, however long the video runs');
  const late2 = recCtx();
  drawElements(late2, wrapFlow, dims, 59.5, bmp, 'over', []);
  ok(late2.drawn.filter((x) => x === 'image').length >= 2,
    `${late2.drawn.filter((x) => x === 'image').length} copies at 59.5s`);

  t('a slot can hold several animations at once');
  // Spinning and drifting together must both show in one state.
  const stacked = newElement('rect', { start: 0, end: 60,
    anims: { enter: [], exit: [],
      loop: [{ type: 'spin', speed: 0.5 }, { type: 'drift', dx: 20, dy: 0 }] } });
  const bothSt = elementState(stacked, 2, 60);
  ok(Math.abs(bothSt.rot) > 1 && near(bothSt.dx, 40),
    `rot ${bothSt.rot.toFixed(1)}, dx ${bothSt.dx}`);

  t('...and each keeps its own delay, not a shared one');
  const staggered = newElement('rect', { start: 0, end: 60,
    anims: { enter: [], exit: [],
      loop: [{ type: 'bob', height: 20, speed: 1, delay: 0 },
        { type: 'drift', dx: 100, dy: 0, delay: 5 }] } });
  ok(near(elementState(staggered, 2, 60).dx, 0)
    && near(elementState(staggered, 7, 60).dx, 200),
  `${elementState(staggered, 2, 60).dx} then ${elementState(staggered, 7, 60).dx}`);

  t('two enters compose rather than the last one winning');
  const twoIn = newElement('rect', { start: 0, end: 60, exit: [],
    anims: { exit: [], loop: [],
      enter: [{ type: 'fade_in', duration: 1 }, { type: 'slide_in', direction: 'left', distance: 100, duration: 1, fade: false }] } });
  const inSt = elementState(twoIn, 0.5, 60);
  ok(inSt.opacity > 0 && inSt.opacity < 1 && inSt.dx < 0,
    `opacity ${inSt.opacity.toFixed(2)}, dx ${inSt.dx.toFixed(1)}`);

  t("a slot's reservation is its longest member, so nothing is cut off");
  // A slot's reservation is its longest member.
  const mixed = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: [], loop: [],
      exit: [{ type: 'fade_out', duration: 1 }, { type: 'slide_out', duration: 3 }] } });
  const mixWin = elementWindows(mixed, TOTAL, speakingSpans([line('ann', 1, 3)]))[0];
  ok(near(mixWin[1], 6), JSON.stringify(mixWin));

  t('a flow saved in the old single-config shape still animates');
  // No migration runs on open, so a single-object slot must still read.
  const legacy = newElement('rect', { start: 0, end: 60,
    anims: { enter: null, exit: null, loop: { type: 'drift', dx: 10, dy: 0 } } });
  ok(near(elementState(legacy, 3, 60).dx, 30), `${elementState(legacy, 3, 60).dx}`);

  t('an empty slot is not an animation');
  const bare = newElement('rect', { start: 0, end: 60 });
  ok(slotList(bare.anims, 'loop').length === 0
    && slotList({ loop: [{ type: '' }, null] }, 'loop').length === 0, 'nothing counted');


  t('a new element is unlocked');
  ok(newElement('rect').locked === false, 'locked false');

  t('and a locked element still draws - the lock is about the pointer only');
  // A locked element still draws; only hit tests ignore it.
  const lockedFlow = { __totalSec: TOTAL, elements: [
    newElement('image', { asset: 'a.png', locked: true, start: 0, end: 60 })] };
  const lc = recCtx();
  drawElements(lc, lockedFlow, dims, 5, { 'a.png': { width: 10, height: 10 } }, 'over', []);
  ok(lc.drawn.includes('image'), lc.drawn.join(',') || 'nothing drawn');


  // ── the storyboard, and the transitions between its shots ────────────────

  const T = await import(pathToFileURL(
    path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow', 'transitions.js')).href);
  const { TRANSITIONS, applyTransition, transitionDuration, defaultTransition } = T;

  const shot = (id, start, end, trans) => newElement('animation', {
    id, role: 'storyboard', asset: 'a.png', start, end,
    x: 0, y: 0, width: 1920, height: 1080, origin: 'l,t', fit: 'cover',
    anims: { enter: [], loop: [], exit: [] },
    transition: trans === undefined ? null : trans,
  });

  t('storyboard is an authored role - its bar is its window');
  const solo = shot('s1', 4, 9);
  ok(near(elementWindows(solo, TOTAL, [], [solo])[0][0], 4)
    && near(elementWindows(solo, TOTAL, [], [solo])[0][1], 9),
  JSON.stringify(elementWindows(solo, TOTAL, [], [solo])));

  t('shots order by start time, not by position in the array');
  // Shots order by start time, so dragging one past its neighbour re-orders the
  // sequence.
  const late3 = shot('late', 10, 14);
  const early3 = shot('early', 0, 4);
  ok(storyboardShots([late3, early3]).map((x) => x.id).join(',') === 'early,late',
    storyboardShots([late3, early3]).map((x) => x.id).join(','));

  t('the first shot has nothing arriving over it');
  const a1 = shot('a1', 0, 4, defaultTransition('dissolve'));
  const a2 = shot('a2', 4, 8);
  ok(storyboardEntry(a1, [a1, a2]) === null, 'no entry on the first');

  t("and the second arrives through the first shot's transition");
  const ent = storyboardEntry(a2, [a1, a2]);
  ok(ent && ent.cfg.type === 'dissolve' && near(ent.d, 0.6) && near(ent.at, 4),
    JSON.stringify(ent));

  t('so its window opens early enough to be revealed into');
  // The incoming shot's window opens early enough to be revealed into.
  const w2 = elementWindows(a2, TOTAL, [], [a1, a2])[0];
  ok(near(w2[0], 3.4) && near(w2[1], 8), JSON.stringify(w2));

  t('the reveal runs 0 to 1 across the run-up, then stops');
  const r0 = storyboardReveal(a2, [a1, a2], 3.4);
  const rMid = storyboardReveal(a2, [a1, a2], 3.7);
  const rDone = storyboardReveal(a2, [a1, a2], 4.5);
  ok(near(r0.p, 0) && rMid.p > 0.4 && rMid.p < 0.6 && rDone === null,
    `${r0.p} / ${rMid.p.toFixed(2)} / ${rDone}`);

  t('a Cut needs no run-up at all');
  const c1 = shot('c1', 0, 4, defaultTransition('none'));
  const c2 = shot('c2', 4, 8);
  ok(storyboardEntry(c2, [c1, c2]) === null
    && near(elementWindows(c2, TOTAL, [], [c1, c2])[0][0], 4), 'starts on its bar');

  t('every transition but the cut carries a duration');
  const noDur = TRANSITIONS.filter((x) => x.key !== 'none'
    && !x.params.some((prm) => prm.name === 'duration')).map((x) => x.key);
  ok(noDur.length === 0 && transitionDuration(null) === 0
    && transitionDuration({ type: 'none' }) === 0, noDur.join(',') || 'all of them');

  const frame = { x: 0, y: 0, w: 1920, h: 1080 };

  t('at p = 1 every reveal is the whole frame');
  // At p=1 no clip is installed at all, so no fleck of the outgoing shot survives.
  const stillClipping = TRANSITIONS.filter((x) =>
    applyTransition(recCtx(), defaultTransition(x.key), frame, 1)).map((x) => x.key);
  ok(stillClipping.length === 0, stillClipping.join(',') || 'none clip at p=1');

  t('and just before p = 1 each reveal has reached past every edge');
  // Just before p=1 each reveal's path must reach past every edge of the frame.
  const shortOf = [];
  for (const x of TRANSITIONS) {
    // GL transitions are shaders, covered by test-gltransitions.js.
    if (x.key === 'none' || x.key === 'dissolve' || x.key === 'slide' || x.gl) continue;
    const c = recCtx();
    applyTransition(c, defaultTransition(x.key), frame, 0.995);
    const b = c.clips[c.clips.length - 1];
    if (!b || b.x0 > frame.x + 0.5 || b.y0 > frame.y + 0.5
      || b.x1 < frame.x + frame.w - 0.5 || b.y1 < frame.y + frame.h - 0.5) {
      shortOf.push(`${x.key}:${b ? `${b.x0.toFixed(0)},${b.y0.toFixed(0)},${b.x1.toFixed(0)},${b.y1.toFixed(0)}` : 'no clip'}`);
    }
  }
  ok(shortOf.length === 0, shortOf.join(' ') || 'all reach the corners');

  t('a reveal at p = 0 shows nothing of the incoming shot');
  const zero = recCtx();
  applyTransition(zero, defaultTransition('iris'), frame, 0);
  const zb = zero.clips[zero.clips.length - 1];
  ok(zb && (zb.x1 - zb.x0) < 1, zb ? `${(zb.x1 - zb.x0).toFixed(2)} wide` : 'no clip');

  t('spatter and sketch are deterministic - the same seed, the same shapes');
  // Spatter and sketch are seeded, so the preview and the file match.
  const shape = (key, sd) => {
    const c = recCtx();
    applyTransition(c, { ...defaultTransition(key), seed: sd }, frame, 0.4);
    const b = c.clips[c.clips.length - 1];
    return b ? `${b.x0.toFixed(3)},${b.y0.toFixed(3)},${b.x1.toFixed(3)},${b.y1.toFixed(3)}` : '';
  };
  ok(shape('spatter', 7) === shape('spatter', 7)
    && shape('sketch', 7) === shape('sketch', 7), 'repeatable');

  t('...and the seed actually changes them');
  ok(shape('spatter', 7) !== shape('spatter', 8), `${shape('spatter', 7)} vs ${shape('spatter', 8)}`);

  t('the sketch angle rotates the reveal rather than being ignored');
  // The clip is rotated by hand in canvas space; rotating the context and
  // restoring it would discard the clip.
  const flat = recCtx(); const tilted = recCtx();
  applyTransition(flat, { ...defaultTransition('sketch'), angle: 0 }, frame, 0.5);
  applyTransition(tilted, { ...defaultTransition('sketch'), angle: -35 }, frame, 0.5);
  const fb = flat.clips[0]; const tb = tilted.clips[0];
  ok(fb && tb && Math.abs(fb.y0 - tb.y0) > 1, `${fb && fb.y0.toFixed(0)} vs ${tb && tb.y0.toFixed(0)}`);

  t('a shot mid-transition is drawn through a clip, not just drawn');
  const boardFlow = { __totalSec: TOTAL, elements: [a1, a2] };
  const sb_mid = recCtx();
  drawElements(sb_mid, boardFlow, dims, 3.7, { 'a.png': { width: 100, height: 100 } }, 'under', []);
  ok(sb_mid.drawn.filter((x) => x === 'image').length === 2,
    `${sb_mid.drawn.filter((x) => x === 'image').length} shots on screen mid-transition`);

  t('and once it has arrived the outgoing shot is gone');
  const after = recCtx();
  drawElements(after, boardFlow, dims, 5, { 'a.png': { width: 100, height: 100 } }, 'under', []);
  ok(after.drawn.filter((x) => x === 'image').length === 1,
    `${after.drawn.filter((x) => x === 'image').length} shot after the hand-over`);

  t('a storyboard shot sits behind the narration by default');
  ok(elementBand(shot('d1', 0, 2)) === 'under', elementBand(shot('d1', 0, 2)));


  t('a separate shot is out of the transition chain in both directions');
  // A separate shot must not take the hand-over between the shots under it.
  const chain1 = shot('k1', 0, 4, defaultTransition('wipe'));
  const floaty = shot('k2', 2, 6, defaultTransition('iris'));
  floaty.separate = true;
  const chain2 = shot('k3', 4, 8);
  const sepAll = [chain1, floaty, chain2];
  ok(storyboardEntry(floaty, sepAll) === null
    && storyboardEntry(chain2, sepAll).cfg.type === 'wipe',
  `floating ${storyboardEntry(floaty, sepAll)}, next ${storyboardEntry(chain2, sepAll).cfg.type}`);

  t('and a new shot is not separate');
  ok(newElement('animation', { role: 'storyboard' }).separate === false, 'in the sequence');


  t('the incoming shot draws on top, whatever order the shots were added in');
  // Shots draw in sequence order, not array order, so an incoming shot is
  // painted over the outgoing one.
  const outgoing = shot('y1', 0, 4, defaultTransition('wipe'));
  const incoming = shot('y2', 4, 8);
  outgoing.asset = 'out.png';
  incoming.asset = 'in.png';
  const bitmaps = {
    'out.png': { width: 10, height: 10, tag: 'out' },
    'in.png': { width: 10, height: 10, tag: 'in' },
  };
  const painted = [];
  const spy = recCtx();
  spy.drawImage = (im) => painted.push(im.tag);
  // The incoming shot sits earlier in the array.
  drawElements(spy, { __totalSec: TOTAL, elements: [incoming, outgoing] }, dims, 3.7,
    bitmaps, 'under', []);
  ok(painted.join(',') === 'out,in', painted.join(',') || 'nothing drawn');

  t('and array order still decides for everything that is not a shot');
  // Only storyboard shots get the sequence rule; the hit test relies on array
  // order for the rest.
  const twoRects = { __totalSec: TOTAL, elements: [
    newElement('ellipse', { layer: 0, start: 0, end: 60 }),
    newElement('rect', { layer: 0, start: 0, end: 60 })] };
  const rc = recCtx();
  drawElements(rc, twoRects, dims, 5, {}, 'over', []);
  ok(rc.drawn.indexOf('ellipse') < rc.drawn.lastIndexOf('fill'),
    `${rc.drawn.join(',')} (ellipse first, rect on top)`);


  t('an element parked wholly off the canvas is not drawn at all');
  // An element wholly off the frame is culled.
  const offside = { __totalSec: TOTAL, elements: [newElement('image', {
    asset: 'a.png', start: 0, end: 60, x: -4000, y: 0, width: 300, height: 300,
    origin: 'l,t', anims: { enter: [], loop: [], exit: [] } })] };
  const offc = recCtx();
  drawElements(offc, offside, dims, 5, { 'a.png': { width: 10, height: 10 } }, 'over', []);
  ok(!offc.drawn.includes('image'), offc.drawn.join(',') || 'culled');

  t('...but one a drift is carrying onto the canvas still is');
  // The cull measures the animated footprint, or a slide-in would start late.
  const arriving = { __totalSec: TOTAL, elements: [newElement('image', {
    asset: 'a.png', start: 0, end: 60, x: -400, y: 0, width: 300, height: 300,
    origin: 'l,t',
    anims: { enter: [], exit: [], loop: [{ type: 'drift', dx: 100, dy: 0 }] } })] };
  const arrc = recCtx();
  drawElements(arrc, arriving, dims, 3, { 'a.png': { width: 10, height: 10 } }, 'over', []);
  ok(arrc.drawn.includes('image'), arrc.drawn.join(',') || 'wrongly culled');

  t('and a spinning element is culled on its swept circle, not its box');
  // A tall element rotating about its centre sweeps past its own corners.
  const spun = { __totalSec: TOTAL, elements: [newElement('image', {
    asset: 'a.png', start: 0, end: 60, x: -60, y: 500, width: 40, height: 1200,
    origin: 'c,m', rotation: 90, anims: { enter: [], loop: [], exit: [] } })] };
  const spc = recCtx();
  drawElements(spc, spun, dims, 5, { 'a.png': { width: 10, height: 10 } }, 'over', []);
  ok(spc.drawn.includes('image'), spc.drawn.join(',') || 'wrongly culled');

  console.log('I. independent - a character animation whose turn bars are set by hand');
  const { turnKey } = E;
  // Lines carry their sentence index, as the page's do.
  const iLines = [
    { speaker: 'ann', start: 1, end: 3, lineIndex: 40 }, { speaker: 'bob', start: 4, end: 6, lineIndex: 41 },
    { speaker: 'ann', start: 8, end: 10, lineIndex: 42 }, { speaker: 'ann', start: 10.5, end: 12, lineIndex: 43 },
  ];
  const iSpans = speakingSpans(iLines);

  t('a turn is named by its first line, so a merged turn keeps the first index');
  ok(iSpans.length === 3 && iSpans[0].first === 40 && iSpans[1].first === 41 && iSpans[2].first === 42
    && turnKey(iSpans[2], 2) === '42' && turnKey({ speaker: 'x', start: 0, end: 1 }, 5) === '5',
  JSON.stringify(iSpans.map((s) => s.first)));

  const annIn = (extra) => newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: [{ type: 'fade_in', duration: 1 }], loop: [], exit: [{ type: 'fade_out', duration: 1 }] }, ...extra });
  const iDerived = elementWindows(annIn({}), TOTAL, iSpans);

  t('every derived window carries its turn key');
  ok(iDerived.length === 2 && iDerived[0].turn === '40' && iDerived[1].turn === '42', JSON.stringify(iDerived.map((w) => w.turn)));

   t('an element with no hand-set turn is exactly the derived one - no flag anywhere');
  const iPlain = elementWindows(annIn({ turns: {} }), TOTAL, iSpans);
  ok(iPlain.every((w, i) => near(w[0], iDerived[i][0]) && near(w[1], iDerived[i][1])), JSON.stringify(iPlain));

  t('one hand-set turn is taken as given and the other turn stays derived - the entry is the tick');
  const hand = elementWindows(annIn({ turns: { 40: { start: 0.2, end: 5.5 } } }), TOTAL, iSpans);
  ok(hand.length === 2 && near(hand[0][0], 0.2) && near(hand[0][1], 5.5) && hand[0].turn === '40'
    && near(hand[1][0], iDerived[1][0]) && near(hand[1][1], iDerived[1][1]), JSON.stringify(hand));

  t('a hand-set window is clamped to the video, never inverted into nothing');
  const wild = elementWindows(annIn({ turns: { 42: { start: -3, end: 99 } } }), TOTAL, iSpans);
  ok(near(wild[1][0], 0) && near(wild[1][1], TOTAL), JSON.stringify(wild[1]));

  t('a malformed entry falls back to the derived window');
  const junk = elementWindows(annIn({ turns: { 40: { start: 'x' } } }), TOTAL, iSpans);
  ok(near(junk[0][0], iDerived[0][0]) && near(junk[0][1], iDerived[0][1]), JSON.stringify(junk[0]));

  t('the painter draws inside the hand-set window and not outside it');
  // Turn 40 derives [0, 4]; hand-set to [0.2, 5.5] it is up at 5 s, not at 6 s.
  const handEl = annIn({ turns: { 40: { start: 0.2, end: 5.5 } }, asset: 'a.png' });
  const hFlow2 = { __totalSec: TOTAL, elements: [handEl] };
  const at5 = recCtx(); const at6 = recCtx();
  drawElements(at5, hFlow2, dims, 5, { 'a.png': { width: 10, height: 10 } }, elementBand(handEl), iSpans);
  drawElements(at6, hFlow2, dims, 6, { 'a.png': { width: 10, height: 10 } }, elementBand(handEl), iSpans);
  ok(at5.drawn.includes('image') && !at6.drawn.includes('image'), `${at5.drawn.join(',')} / ${at6.drawn.join(',') || 'nothing'}`);

  console.log('I2. an independent turn owns its attributes too');
  const { turnView, TURN_OVERRIDABLE } = E;
  const fadeOutEl = annIn({ asset: 'a.png', turns: { 40: { start: 0.2, end: 5.5, anims: { enter: [], loop: [], exit: [] } } } });

  t('turnView lays the turn\'s own fields over the element and leaves identity alone');
  const v40 = turnView(fadeOutEl, '40');
  ok(v40 !== fadeOutEl && v40.anims.exit.length === 0 && v40.character === 'ann' && v40.asset === 'a.png'
    && turnView(fadeOutEl, '42') === fadeOutEl && TURN_OVERRIDABLE.includes('anims') && !TURN_OVERRIDABLE.includes('character'),
  JSON.stringify(v40.anims));

  t('a turn entry with only a time carries no view');
  const timeOnly = elementWindows(annIn({ turns: { 40: { start: 0.2, end: 5.5 } } }), TOTAL, iSpans);
  ok(timeOnly[0].view === undefined && timeOnly[0].turn === '40', 'no view');

  t('the window of a turn with its own attributes carries the view; the other turn does not');
  const withView = elementWindows(fadeOutEl, TOTAL, iSpans);
  ok(withView[0].view && withView[0].view.anims.exit.length === 0 && withView[1].view === undefined, JSON.stringify(withView.map((w) => !!w.view)));

  t('the painter draws the turn without its exit while the element still fades out on its other turn');
  // Turn 40 (hand-set, no exit) is opaque at 5.4 s; turn 42 (derived) keeps the
  // element's fade_out and is dimmed near its end.
  const alphaAt = (tt) => { const c = recCtx(); drawElements(c, { __totalSec: TOTAL, elements: [fadeOutEl] }, dims, tt, { 'a.png': { width: 10, height: 10 } }, elementBand(fadeOutEl), iSpans); return c.drawn.includes('image') ? c.globalAlpha : null; };
  const w42 = withView[1];
  const aOwn = alphaAt(5.4); const aOther = alphaAt(w42[1] - 0.1);
  ok(aOwn != null && near(aOwn, 1) && aOther != null && aOther < 0.5, `own turn ${aOwn}, other turn ${aOther}`);

  console.log('D2. drop shadow on an element');
  const { shadowSettings, DEFAULT_SHADOW } = E;

  t('no shadow field, or one switched off, paints nothing extra');
  ok(shadowSettings(newElement('image', { asset: 'a.png' })) === null
    && shadowSettings(newElement('image', { asset: 'a.png', shadow: { on: false, blur: 30 } })) === null, 'null both');

  t('a shadow ticked on and never touched paints the panel defaults');
  const shBare = shadowSettings(newElement('image', { asset: 'a.png', shadow: { on: true } }));
  ok(shBare && shBare.blur === DEFAULT_SHADOW.blur && shBare.dx === DEFAULT_SHADOW.dx && shBare.dy === DEFAULT_SHADOW.dy
    && shBare.color === 'rgba(0, 0, 0, 0.6)', JSON.stringify(shBare));

  t('its colour and opacity become one rgba, and a nothing-shadow (no blur, no offset) is dropped');
  const tinted = shadowSettings(newElement('image', { asset: 'a.png', shadow: { on: true, blur: 10, dx: 0, dy: 0, colour: '#ff0000', opacity: 0.25 } }));
  const nothing = shadowSettings(newElement('image', { asset: 'a.png', shadow: { on: true, blur: 0, dx: 0, dy: 0 } }));
  ok(tinted && tinted.color === 'rgba(255, 0, 0, 0.25)' && tinted.blur === 10 && nothing === null, `${tinted && tinted.color} / ${nothing}`);

  // Notes the shadow state when the picture is drawn.
  const shadowCtx = () => {
    const c = recCtx();
    c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0;
    c.drawImage = function drawImage() { c.drawn.push(`image:blur${this.shadowBlur}:dx${this.shadowOffsetX}`); };
    return c;
  };
  const bitmapA = { 'a.png': { width: 10, height: 10 } };

  t('the painter draws the picture with the shadow state set, and clears it afterwards');
  const shEl = newElement('image', { asset: 'a.png', start: 0, end: 10, shadow: { on: true, blur: 20, dx: 5, dy: 5 },
    anims: { enter: [], loop: [], exit: [] } });
  const sc1 = shadowCtx();
  drawElements(sc1, { __totalSec: TOTAL, elements: [shEl] }, dims, 5, bitmapA, 'over', []);
  ok(sc1.drawn.includes('image:blur20:dx5'), sc1.drawn.join(','));

  t('an element without one is drawn with no shadow at all');
  const sc0 = shadowCtx();
  drawElements(sc0, { __totalSec: TOTAL, elements: [newElement('image', { asset: 'a.png', start: 0, end: 10, anims: { enter: [], loop: [], exit: [] } })] }, dims, 5, bitmapA, 'over', []);
  ok(sc0.drawn.includes('image:blur0:dx0'), sc0.drawn.join(','));

  t('a contained picture with a shadow is not clipped to its box (the shadow may fall outside); a cover picture still is');
  const clipsFor = (fit) => {
    const c = shadowCtx();
    drawElements(c, { __totalSec: TOTAL, elements: [newElement('image', { asset: 'a.png', start: 0, end: 10, fit,
      shadow: { on: true, blur: 20 }, anims: { enter: [], loop: [], exit: [] } })] }, dims, 5, bitmapA, 'over', []);
    return c.clips.length;
  };
  const plainClips = (() => {
    const c = shadowCtx();
    drawElements(c, { __totalSec: TOTAL, elements: [newElement('image', { asset: 'a.png', start: 0, end: 10, fit: 'contain',
      anims: { enter: [], loop: [], exit: [] } })] }, dims, 5, bitmapA, 'over', []);
    return c.clips.length;
  })();
  ok(clipsFor('contain') === plainClips - 1 && clipsFor('cover') === plainClips,
    `contain ${clipsFor('contain')}, cover ${clipsFor('cover')}, no shadow ${plainClips}`);

  console.log('S. every storyboard transition is an enter and an exit animation for any element');
  const { transitionOfAnim, REVEAL_PREFIX, LEAVE_PREFIX } = E;

  t('every transition but the cut has a reveal: enter entry and a leave: exit entry');
  const trKeys = TRANSITIONS.map((x) => x.key).filter((k) => k !== 'none');
  const trLacking = trKeys.filter((k) => {
    const en = ELEMENT_ANIMATIONS[`${REVEAL_PREFIX}${k}`]; const ex = ELEMENT_ANIMATIONS[`${LEAVE_PREFIX}${k}`];
    return !(en && en.slot === 'enter' && en.transition === k && ex && ex.slot === 'exit' && ex.transition === k);
  });
  ok(trKeys.length > 20 && !trLacking.length && !ELEMENT_ANIMATIONS[`${REVEAL_PREFIX}none`],
    trLacking.length ? `missing: ${trLacking.join(',')}` : `${trKeys.length} transitions in both slots`);

  t('each carries the transition\'s own duration and the shared delay');
  ok(trKeys.every((k) => ['reveal:', 'leave:'].every((pre) => {
    const ps = ELEMENT_ANIMATIONS[`${pre}${k}`].params.map((p) => p.name);
    return ps.includes('duration') && ps.includes('delay');
  })), 'duration + delay on all');

  t('the dropdown data keeps them apart from the plain moves by group');
  const enterChoices = animsBySlot('enter');
  ok(enterChoices.find((c) => c.type === 'fade_in').group === ''
    && enterChoices.find((c) => c.type === 'reveal:spatter').group === 'drawn'
    && enterChoices.find((c) => c.type === 'reveal:wipe').group === 'basic'
    && animsBySlot('loop').every((c) => !c.group), 'fade_in ungrouped, spatter drawn, wipe basic');

  t('transitionOfAnim hands the painter the transition config, without the animation\'s own fields');
  const spatCfg = transitionOfAnim(defaultAnimConfig('reveal:spatter'));
  ok(spatCfg && spatCfg.type === 'spatter' && spatCfg.blobs === 26 && spatCfg.seed === 7
    && near(spatCfg.duration, 0.9) && !('delay' in spatCfg)
    && transitionOfAnim(defaultAnimConfig('fade_in')) === null && transitionOfAnim(null) === null,
  JSON.stringify(spatCfg));

  t('an image entering through a wipe carries the reveal at the right progress, and only while it plays');
  const wipeIn = newElement('image', { asset: 'a.png', start: 0, end: 10,
    anims: { enter: [{ ...defaultAnimConfig('reveal:wipe'), duration: 1, direction: 'top' }], loop: [], exit: [] } });
  const wHalf = stateInWindow(wipeIn, 0.5, 0, 10);
  const wDone = stateInWindow(wipeIn, 1.5, 0, 10);
  ok(wHalf.reveal && wHalf.reveal.cfg.type === 'wipe' && wHalf.reveal.cfg.direction === 'top'
    && near(wHalf.reveal.p, 0.5) && near(wHalf.opacity, 1) && wDone.reveal === null,
  `${JSON.stringify(wHalf.reveal)} / ${wDone.reveal}`);

  t('its delay holds the reveal at zero, then it runs');
  const heldIn = newElement('image', { asset: 'a.png', start: 0, end: 10,
    anims: { enter: [{ ...defaultAnimConfig('reveal:iris'), duration: 1, delay: 0.5 }], loop: [], exit: [] } });
  ok(near(stateInWindow(heldIn, 0.25, 0, 10).reveal.p, 0)
    && near(stateInWindow(heldIn, 0.75, 0, 10).reveal.p, 0.25), 'held, then 0.25 at 0.75 s');

  t('an exit plays the transition backwards: the reveal falls from 1 to 0 over the last second');
  const irisOut = newElement('image', { asset: 'a.png', start: 0, end: 10,
    anims: { enter: [], loop: [], exit: [{ ...defaultAnimConfig('leave:iris'), duration: 1 }] } });
  const xEarly = stateInWindow(irisOut, 8.5, 0, 10);
  const x25 = stateInWindow(irisOut, 9.25, 0, 10);
  const x75 = stateInWindow(irisOut, 9.75, 0, 10);
  ok(xEarly.reveal === null && x25.reveal && near(x25.reveal.p, 0.75) && near(x75.reveal.p, 0.25)
    && x25.reveal.cfg.type === 'iris', `${xEarly.reveal} / ${x25.reveal && x25.reveal.p} / ${x75.reveal && x75.reveal.p}`);

  t('a character animation entering through a sketch gets the same run-up a fade of that length would');
  const sketchChar = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: [{ ...defaultAnimConfig('reveal:sketch'), duration: 1.5 }], loop: [], exit: [] } });
  const fadeChar = newElement('animation', { role: 'character', character: 'ann',
    anims: { enter: [{ ...defaultAnimConfig('fade_in'), duration: 1.5 }], loop: [], exit: [] } });
  const wS = elementWindows(sketchChar, TOTAL, spans); const wF = elementWindows(fadeChar, TOTAL, spans);
  ok(wS.length === wF.length && wS.every(([a, b], i) => near(a, wF[i][0]) && near(b, wF[i][1])),
    `${JSON.stringify(wS)} vs ${JSON.stringify(wF)}`);

  // A picture's paint clips to its fit box, so a reveal shows as one more clip
  // than the same draw without the slot animation.
  const clipsAt = (elements, tt, band) => {
    const c = recCtx();
    drawElements(c, { __totalSec: TOTAL, elements }, dims, tt, { 'a.png': { width: 10, height: 10 } }, band, []);
    return { clips: c.clips.length, image: c.drawn.includes('image') };
  };
  const stripped = (el) => ({ ...el, anims: { enter: [], loop: [], exit: [] } });

  t('the painter installs the clip for a slot reveal on a plain image, and none once it is done');
  const sIn = clipsAt([wipeIn], 0.5, 'over'); const sBase = clipsAt([stripped(wipeIn)], 0.5, 'over');
  const sAfter = clipsAt([wipeIn], 5, 'over'); const sAfterBase = clipsAt([stripped(wipeIn)], 5, 'over');
  ok(sIn.image && sIn.clips === sBase.clips + 1 && sAfter.clips === sAfterBase.clips,
    `${sIn.clips} vs ${sBase.clips} during, ${sAfter.clips} vs ${sAfterBase.clips} after`);

  t('and for a slot exit, over the last second');
  const sOut = clipsAt([irisOut], 9.5, 'over'); const sOutBase = clipsAt([stripped(irisOut)], 9.5, 'over');
  ok(sOut.image && sOut.clips === sOutBase.clips + 1, `${sOut.clips} vs ${sOutBase.clips}`);

  t("a shot's hand-over outranks its own enter-slot transition while it plays; afterwards the slot stands");
  // a1 dissolves into a2 (an alpha, no clip) while a2 also wipes in over 1 s.
  // The dissolve shows during the hand-over; then the wipe runs its last 0.4 s.
  const h1 = shot('h1', 0, 4, defaultTransition('dissolve'));
  const h2 = shot('h2', 4, 8);
  h2.anims.enter = [{ ...defaultAnimConfig('reveal:wipe'), duration: 1 }];
  const hFlow = { __totalSec: TOTAL, elements: [h1, h2] };
  const hBand = elementBand(h2);
  const h2Plain = shot('h2', 4, 8);
  const inHand = clipsAt(hFlow.elements, 3.7, hBand); const inHandBase = clipsAt([h1, h2Plain], 3.7, hBand);
  const afterHand = clipsAt(hFlow.elements, 4.2, hBand); const afterHandBase = clipsAt([h1, h2Plain], 4.2, hBand);
  ok(inHand.clips === inHandBase.clips && afterHand.clips === afterHandBase.clips + 1,
    `${inHand.clips} vs ${inHandBase.clips} during the hand-over, ${afterHand.clips} vs ${afterHandBase.clips} after`);

  console.log(failures ? `\n${failures} FAILURE(S)` : '\nall tests passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
