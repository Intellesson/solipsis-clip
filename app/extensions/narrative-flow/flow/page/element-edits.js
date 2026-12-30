// Adding and removing elements.

import { canvasDims } from '../canvassizes.js';
import { defaultAnimConfig, elementRect, isStoryboard, newElement } from '../elements.js';
import { defaultTransition } from '../transitions.js';
import { setCardEnabled } from './card-panel.js';
import { cardOf } from './cards.js';
import { busiestSpeaker } from './characters.js';
import { draw } from './drawing.js';
import { renderElementList } from './element-list.js';
import { selectedElement } from './elements.js';
import { select } from './properties.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { state } from './state.js';
import { reflowStoryboard } from './storyboard.js';

// ── the element list ────────────────────────────────────────────────────────

// A dropped picture: an image animation at most 40% of the frame wide.
export function placeImage(rec, x, y, scope) {
  const d = canvasDims(state.flow);
  const opts = { role: 'image', asset: rec.filename, x: Math.round(x), y: Math.round(y), layer: 0 };
  if (scope) opts.scope = scope;
  const el = newElement('animation', opts);
  if (rec.width && rec.height) {
    const k = Math.min(1, (d.w * 0.4) / rec.width);
    el.width = Math.round(rec.width * k);
    el.height = Math.round(rec.height * k);
  }
  return el;
}

// Every way of adding an element ends here; adding to a card switches it on.
export function addPlaced(el) {
  const card = cardOf(el);
  if (card && !card.get().enabled) setCardEnabled(card, true);
  state.flow.elements.push(el);
  markDirty();
  if (card) card.show();
  select('element', el.id);
  draw(state.playT);
  return el;
}

// After a scope change: reflow a shot, and switch on and show its card.
export function scopeChanged(el) {
  const card = cardOf(el);
  if (card && !card.get().enabled) setCardEnabled(card, true);
  if (isStoryboard(el) && !el.separate) reflowStoryboard(el.id);
  if (card) card.show();
}

export function addElement(kind, scope = '') {
  const d = canvasDims(state.flow);
  const opts = { x: Math.round(d.w / 2), y: Math.round(d.h / 2) };
  if (scope) opts.scope = scope;
  return addPlaced(newElement(kind, opts));
}

export function deleteSelectedElement() {
  const el = selectedElement();
  // A lock also guards against a stray keypress.
  if (el && !el.locked) removeElement(el.id);
}

export function removeElement(id) {
  state.flow.elements = state.flow.elements.filter((e) => e.id !== id);
  if (state.selection.kind === 'element' && state.selection.id === id) select('default', null);
  else { markDirty(); renderElementList(); renderSheet(); draw(state.playT); }
  markDirty();
}

// An animation container. The role fixes timing and band; the geometry is a start.
export function addAnimation(role, scope = '') {
  const d = canvasDims(state.flow);
  const opts = role === 'background'
    ? { role, x: Math.round(d.w / 2), y: Math.round(d.h / 2), width: d.w, height: d.h,
      fit: 'cover', layer: -10 }
    : role === 'image'
      ? { role, x: Math.round(d.w / 2), y: Math.round(d.h / 2),
        width: Math.round(d.w * 0.4), height: Math.round(d.h * 0.4), fit: 'contain', layer: 0 }
      : { role, x: Math.round(d.w * 0.22), y: Math.round(d.h * 0.62),
      width: Math.round(d.w * 0.3), height: Math.round(d.h * 0.55),
      // Behind the narration by default; layer 0 or above puts it in front.
      fit: 'contain', layer: -1,
      character: busiestSpeaker(),
      // Fades pad each turn so the picture is up before the character speaks.
      anims: { enter: [defaultAnimConfig('fade_in')], loop: [],
        exit: [defaultAnimConfig('fade_out')] } };
  if (scope) opts.scope = scope;
  return addPlaced(newElement('animation', opts));
}

// A shot is the frame: full size, centred, covering. A smaller shot would play
// every transition inside its own box.
export function fillFrame(el) {
  const d = canvasDims(state.flow);
  el.x = Math.round(d.w / 2); el.y = Math.round(d.h / 2);
  el.width = d.w; el.height = d.h;
  el.origin = 'c,m';
  el.rotation = 0;
  if (el.fit !== 'stretch') el.fit = 'cover';
  if (!el.transition) el.transition = defaultTransition('dissolve');
}

export function isFullFrame(el) {
  const d = canvasDims(state.flow);
  const r = elementRect(el);
  return Math.abs(r.x) < 1 && Math.abs(r.y) < 1 && Math.abs(r.w - d.w) < 1 && Math.abs(r.h - d.h) < 1;
}
