// ending.js - the card after the last line, on its own clock. Its elements
// (`scope: 'ending'`) are timed from the moment it begins arriving, at the
// narration's end plus `delay`. Main-scene elements ending with the narration
// are held (`holdFrom`) so the transition has a live scene to cover.

import { drawElements, fitRect } from './elements.js';
import { applyTransition, transitionDuration, transitionSpec, isGlTransition,
  fallbackAlpha, defaultTransition } from './transitions.js';
import { renderGlTransition } from './gltransition.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (p) => clamp(p, 0, 1);

export const ENDING_SCOPE = 'ending';
export const isEndingElement = (el) => !!el && el.scope === ENDING_SCOPE;

export const MIN_ENDING = 0.5;
export const MAX_ENDING = 120;
export const MAX_DELAY = 60;

export const ENDING_BACKGROUNDS = [
  { key: 'colour', label: 'Solid colour' },
  { key: 'image', label: 'Image from the asset panel' },
  { key: 'none', label: 'None - the final scene shows through' },
];

export function newEnding() {
  return {
    enabled: false,
    duration: 6,
    delay: 0,
    // Slower than a shot's cut: an ending is a moment to land on.
    transition: { ...defaultTransition('dissolve'), duration: 1 },
    background: { kind: 'colour', colour: '#000000', asset: null, fit: 'cover' },
  };
}

// Defaults merged per branch, so a card saved before a field existed opens.
export function withCardDefaults(e, base) {
  if (!e || typeof e !== 'object') return base;
  return {
    ...base,
    ...e,
    // `transition: null` is a cut; only a missing key gets the default.
    transition: 'transition' in e ? e.transition : base.transition,
    background: { ...base.background, ...(e.background || {}) },
  };
}
export const withEndingDefaults = (e) => withCardDefaults(e, newEnding());

// A card's asset belongs to one chapter's folder, so a saved design drops it.
export function stripCardFiles(e) {
  if (!e) return e;
  return { ...e, background: { ...(e.background || {}), asset: null } };
}
export const stripEndingFiles = stripCardFiles;

// Shared with intro.js, which has the same limits.
export const cardLength = (e) => {
  const d = Number(e.duration);
  return clamp(Number.isFinite(d) ? d : 0, MIN_ENDING, MAX_ENDING);
};
export const cardDelay = (e) => {
  const d = Number(e.delay);
  return clamp(Number.isFinite(d) ? d : 0, 0, MAX_DELAY);
};
const lengthOf = cardLength;
const delayOf = cardDelay;

// The hold before the ending plus its length; zero when there is none.
export function endingSec(flow) {
  const e = flow && flow.ending;
  if (!e || !e.enabled) return 0;
  return delayOf(e) + lengthOf(e);
}

/*
 * The ending's clock for a video of `totalSec`:
 *   hold   the narration's end, where the final scene is held from
 *   start  hold + delay, when the ending begins arriving (its elements' zero)
 *   at     when the reveal is complete
 *   d      the transition's length, capped to the ending's
 *   span   the ending's length
 * Null when there is no ending.
 */
export function endingClock(flow, totalSec) {
  const e = flow && flow.ending;
  if (!e || !e.enabled || !(totalSec > 0)) return null;
  const dur = lengthOf(e);
  const delay = delayOf(e);
  const start = Math.max(0, totalSec - dur);
  const d = Math.min(transitionDuration(e.transition), dur);
  return { hold: Math.max(0, start - delay), start, at: start + d, end: totalSec, d, span: dur };
}

// The `__holdFrom` drawFrame stamps for elRange, or undefined with no ending.
export function holdFrom(flow, totalSec) {
  const clk = endingClock(flow, totalSec);
  return clk ? clk.hold : undefined;
}

// Null before the ending starts arriving.
export function endingReveal(flow, totalSec, t) {
  const clk = endingClock(flow, totalSec);
  if (!clk || t < clk.start) return null;
  const p = clk.d > 0 ? clamp01((t - clk.start) / clk.d) : 1;
  return { clk, p, local: t - clk.start };
}

export function endingFlow(flow, clk) {
  return { elements: (flow && flow.elements) || [], __scope: ENDING_SCOPE, __totalSec: clk.span };
}

// The colour goes first, so an unloaded image still leaves a card.
export function paintCardBackground(ctx, bg, dims, assets) {
  const kind = (bg && bg.kind) || 'colour';
  if (kind === 'none') return;
  ctx.fillStyle = (bg && bg.colour) || '#000000';
  ctx.fillRect(0, 0, dims.w, dims.h);
  if (kind !== 'image') return;
  const img = bg.asset && assets && assets[bg.asset];
  if (!img || !img.width) return;
  const r = { x: 0, y: 0, w: dims.w, h: dims.h };
  const d = fitRect(bg.fit || 'cover', r, img.width, img.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, dims.w, dims.h);
  ctx.clip();
  ctx.drawImage(img, d.x, d.y, d.w, d.h);
  ctx.restore();
}

// Painted after the main scene, which is the transition's outgoing side.
export function drawEnding(ctx, flow, dims, t, assets) {
  const rv = endingReveal(flow, (flow && flow.__totalSec) || 0, t);
  if (!rv) return;
  const { clk, p, local } = rv;
  const sub = endingFlow(flow, clk);
  const paint = (c) => {
    paintCardBackground(c, flow.ending.background, dims, assets);
    drawElements(c, sub, dims, local, assets, 'under', []);
    drawElements(c, sub, dims, local, assets, 'over', []);
  };
  const cfg = flow.ending.transition;
  const frame = { x: 0, y: 0, w: dims.w, h: dims.h };
  ctx.save();
  if (p < 1 && isGlTransition(cfg)) {
    const done = renderGlTransition(ctx, transitionSpec(cfg.type).gl, cfg, p, frame, assets, paint);
    if (done) { ctx.restore(); return; }
    ctx.globalAlpha *= fallbackAlpha(p);
  } else if (p < 1) {
    applyTransition(ctx, cfg, frame, p);
  }
  paint(ctx);
  ctx.restore();
}
