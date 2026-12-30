// intro.js - the card before the first line, the mirror of ending.js. It is
// up from the first frame and leaves through its transition played backwards
// (1 - p). It runs on video time; drawFrame paints the main scene `introSec`
// later, holding elements that start with the narration back (`__holdTo`).

import { drawElements } from './elements.js';
import { applyTransition, transitionDuration, transitionSpec, isGlTransition,
  fallbackAlpha, defaultTransition } from './transitions.js';
import { renderGlTransition } from './gltransition.js';
import { paintCardBackground, withCardDefaults, stripCardFiles, cardLength, cardDelay,
  ENDING_BACKGROUNDS, MIN_ENDING, MAX_ENDING, MAX_DELAY } from './ending.js';

const clamp01 = (p) => (p < 0 ? 0 : p > 1 ? 1 : p);

export const INTRO_SCOPE = 'intro';
export const isIntroElement = (el) => !!el && el.scope === INTRO_SCOPE;

export const MIN_INTRO = MIN_ENDING;
export const MAX_INTRO = MAX_ENDING;
export const MAX_INTRO_DELAY = MAX_DELAY;

export const INTRO_BACKGROUNDS = ENDING_BACKGROUNDS.map((b) => (b.key === 'none'
  ? { ...b, label: 'None - the opening scene shows through' } : b));

export function newIntro() {
  return {
    enabled: false,
    duration: 6,
    // The opening scene shows alone this long before the first line.
    delay: 0,
    transition: { ...defaultTransition('dissolve'), duration: 1 },
    background: { kind: 'colour', colour: '#000000', asset: null, fit: 'cover' },
  };
}

export const withIntroDefaults = (i) => withCardDefaults(i, newIntro());
export const stripIntroFiles = stripCardFiles;

// How far the intro pushes the narration back: its length plus the delay.
// Every conversion between the main clock and video time uses this.
export function introSec(flow) {
  const i = flow && flow.intro;
  if (!i || !i.enabled) return 0;
  return cardLength(i) + cardDelay(i);
}

/*
 * The intro's clock, in video time:
 *   leave  when the card begins leaving (end - d)
 *   end    when it has gone
 *   hold   end + delay, when the narration begins
 * Null when there is no intro.
 */
export function introClock(flow) {
  const i = flow && flow.intro;
  if (!i || !i.enabled) return null;
  const dur = cardLength(i);
  const delay = cardDelay(i);
  const d = Math.min(transitionDuration(i.transition), dur);
  return { start: 0, leave: dur - d, end: dur, hold: dur + delay, d, span: dur };
}

// `__holdTo` for drawFrame: the video's start on the main clock, or undefined.
export function holdTo(flow) {
  const s = introSec(flow);
  return s > 0 ? -s : undefined;
}

// `p` is the departure's progress: 0 while the card holds, 1 once gone.
export function introReveal(flow, t) {
  const clk = introClock(flow);
  if (!clk || t >= clk.end) return null;
  const p = clk.d > 0 ? clamp01((t - clk.leave) / clk.d) : 0;
  return { clk, p, local: t };
}

export function introFlow(flow, clk) {
  return { elements: (flow && flow.elements) || [], __scope: INTRO_SCOPE, __totalSec: clk.span };
}

// Painted last, after the scene and the ending.
export function drawIntro(ctx, flow, dims, t, assets) {
  const rv = introReveal(flow, t);
  if (!rv) return;
  const { p, local } = rv;
  const sub = introFlow(flow, rv.clk);
  const paint = (c) => {
    paintCardBackground(c, flow.intro.background, dims, assets);
    drawElements(c, sub, dims, local, assets, 'under', []);
    drawElements(c, sub, dims, local, assets, 'over', []);
  };
  const cfg = flow.intro.transition;
  const frame = { x: 0, y: 0, w: dims.w, h: dims.h };
  // Backwards: the card is the transition's "to" side.
  const q = 1 - p;
  ctx.save();
  if (p > 0 && isGlTransition(cfg)) {
    const done = renderGlTransition(ctx, transitionSpec(cfg.type).gl, cfg, q, frame, assets, paint);
    if (done) { ctx.restore(); return; }
    ctx.globalAlpha *= fallbackAlpha(q);
  } else if (p > 0) {
    applyTransition(ctx, cfg, frame, q);
  }
  paint(ctx);
  ctx.restore();
}
