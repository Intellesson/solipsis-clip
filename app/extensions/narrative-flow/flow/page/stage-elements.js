// Elements on the picture: finding, dragging and turning them.

import {
  elementBand, elementRect, isStoryboard, originOffset, pivotPoint, speakingSpans,
} from '../elements.js';
import { isEndingElement } from '../ending.js';
import { cardNow, cardOf } from './cards.js';
import { linesForRange, upNow } from './clock.js';
import { draw } from './drawing.js';
import { selectedElement } from './elements.js';
import { clamp } from './helpers.js';
import { renderProps } from './properties.js';
import { markDirty } from './saving.js';
import { canvasPoint, worldPerScreenPx } from './stage.js';
import { els, state } from './state.js';

export const EL_HANDLE = 9;        // corner handle half-size, in screen px
export const MIN_EL = 20;          // smallest element side, in canvas px

export function screenScale() { return worldPerScreenPx(); }

// Elements on screen now, front-most first, using the same windows as the painter.
export function hittableElements() {
  const spans = speakingSpans(linesForRange());
  const card = cardNow();
  return state.flow.elements
    .map((el, i) => ({ el, i }))
    .filter(({ el }) => !el.locked)
    .filter(({ el }) => !card || card.is(el))
    .filter(({ el }) => upNow(el, spans))
    // Front-most first, mirroring the painter: cards, layer, later shots, then later
    // array entries (equal layers draw in array order).
    .sort((a, b) => ((cardOf(b.el) ? 1 : 0) - (cardOf(a.el) ? 1 : 0))
      || ((b.el.layer || 0) - (a.el.layer || 0))
      || (isStoryboard(a.el) && isStoryboard(b.el)
        ? (b.el.start || 0) - (a.el.start || 0) : 0)
      || (b.i - a.i))
    .map(({ el }) => el);
}

// The selected element, if its handles may be grabbed: unlocked, and on the clock
// the playhead is on (or a card's pivot ring would catch presses meant for the scene).
export function handleTarget() {
  const el = selectedElement();
  if (!el || el.locked) return null;
  if (cardNow() !== cardOf(el)) return null;
  return el;
}

export function elementHandleAt(p) {
  const el = handleTarget();
  if (!el) return null;
  const r = elementRect(el);
  const tol = EL_HANDLE * screenScale(p);
  const corners = [['nw', r.x, r.y], ['ne', r.x + r.w, r.y],
    ['sw', r.x, r.y + r.h], ['se', r.x + r.w, r.y + r.h]];
  for (const [key, hx, hy] of corners) {
    if (Math.abs(p.x - hx) <= tol && Math.abs(p.y - hy) <= tol) return { el, corner: key };
  }
  return null;
}

// The selected element's pivot marker, which may lie outside its box.
export function pivotHandleAt(p) {
  const el = handleTarget();
  if (!el) return null;
  const [px, py] = pivotPoint(el);
  const tol = EL_HANDLE * screenScale(p);
  return (Math.abs(p.x - px) <= tol && Math.abs(p.y - py) <= tol) ? el : null;
}

export function startPivotDrag(e, el) {
  e.preventDefault();
  els.stage.classList.add('vf-moving');
  const move = (ev) => {
    const q = canvasPoint(ev);
    const r = elementRect(el);
    // May sit outside the box: a hand swinging from below its artwork is normal.
    el.pivot = {
      x: clamp((q.x - r.x) / Math.max(1, r.w), -2, 3),
      y: clamp((q.y - r.y) / Math.max(1, r.h), -2, 3),
    };
    draw(state.playT);
  };
  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    els.stage.classList.remove('vf-moving');
    markDirty();
    renderProps();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

// Front-most element under the pointer, optionally within one band (the narration
// sits between the bands). A drop omits the band.
export function elementAt(p, band) {
  for (const el of hittableElements()) {
    // A card element is over the whole scene whatever its layer says.
    if (band && !isEndingElement(el) && elementBand(el) !== band) continue;
    const r = elementRect(el);
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return el;
  }
  return null;
}

export function startElementDrag(e, el, corner) {
  e.preventDefault();
  // Geometry is canvas px with an origin anchor (elementRect applies it).
  const b0 = { x: el.x, y: el.y, width: el.width, height: el.height };
  const r0 = elementRect(el);
  const p0 = canvasPoint(e);
  els.stage.classList.add(corner ? 'vf-resizing' : 'vf-moving');
  if (corner) {
    els.stage.dataset.rz = (corner === 'nw' || corner === 'se') ? 'nwse-resize' : 'nesw-resize';
  }

  const move = (ev) => {
    const q = canvasPoint(ev);
    const dx = q.x - p0.x;
    const dy = q.y - p0.y;
    if (!corner) {
      el.x = Math.round(b0.x + dx);
      el.y = Math.round(b0.y + dy);
    } else {
      // The opposite corner is the anchor.
      const west = corner === 'nw' || corner === 'sw';
      const north = corner === 'nw' || corner === 'ne';
      const right = r0.x + r0.w;
      const bottom = r0.y + r0.h;
      const left = west ? Math.min(r0.x + dx, right - MIN_EL) : r0.x;
      const top = north ? Math.min(r0.y + dy, bottom - MIN_EL) : r0.y;
      const w = west ? right - left : Math.max(MIN_EL, r0.w + dx);
      const h = north ? bottom - top : Math.max(MIN_EL, r0.h + dy);
      el.width = Math.round(w);
      el.height = Math.round(h);
      // Stored x/y are the origin point, so re-derive them from the new top-left.
      const [ox, oy] = originOffset(el);
      el.x = Math.round(left + ox);
      el.y = Math.round(top + oy);
    }
    draw(state.playT);
  };
  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    els.stage.classList.remove('vf-moving', 'vf-resizing');
    delete els.stage.dataset.rz;
    markDirty();
    renderProps();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}
