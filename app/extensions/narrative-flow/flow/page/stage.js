// Fitting the picture to the page.

import { canvasDims, sizeByKey } from '../canvassizes.js';
import { draw } from './drawing.js';
import { els, state } from './state.js';

// ── drawing + transport ─────────────────────────────────────────────────────

// The canvas's display size in px, measured against its pane (CSS aspect-ratio
// does not reshape it when only the width/height attributes change).
export function fitCanvasToStage() {
  if (!state.flow) return;
  const d = canvasDims(state.flow);
  const cs = getComputedStyle(els.stage);
  const availW = Math.max(60, els.stage.clientWidth
    - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  const availH = Math.max(60, els.stage.clientHeight
    - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
  const s = Math.min(availW / d.w, availH / d.h);
  els.canvas.style.width = `${Math.round(d.w * s)}px`;
  els.canvas.style.height = `${Math.round(d.h * s)}px`;
}

export function syncCanvasSize() {
  const d = canvasDims(state.flow);
  // Setting either attribute clears the backing store; every caller redraws.
  els.canvas.width = d.w;
  els.canvas.height = d.h;
  fitCanvasToStage();
  const preset = sizeByKey(state.flow.sizeKey);
  els.sizeNote.textContent = preset ? `${preset.w} x ${preset.h} - ${preset.note}` : '';
}

// Comp zoom, so things outside the frame can be reached. A transform, not a
// bigger backing store; the frame stays centred, `pad` is the margin on each side
// as a fraction of the frame, and the padded world scales by `k`.
export const MIN_VIEW = 0.2;
export const viewPad = () => (1 / Math.max(MIN_VIEW, state.viewZoom || 1) - 1) / 2;
export const viewK = () => 1 / (1 + 2 * viewPad());

// World units per screen pixel; handle sizes go through it so zooming out cannot shrink them.
export function worldPerScreenPx() {
  const r = els.canvas.getBoundingClientRect();
  const d = canvasDims(state.flow);
  return (d.w / Math.max(1, r.width)) / viewK();
}

export function setViewZoom(z) {
  const next = Math.max(MIN_VIEW, Math.min(1, Math.round(z * 100) / 100));
  if (next === state.viewZoom) return;
  state.viewZoom = next;
  // Not markDirty: the zoom is a view setting, not part of the document.
  syncZoomUi();
  draw(state.playT);
}

export function syncZoomUi() {
  els.zoomPct.textContent = `${Math.round((state.viewZoom || 1) * 100)}%`;
  els.zoomInC.disabled = (state.viewZoom || 1) >= 1;
  els.zoomOutC.disabled = (state.viewZoom || 1) <= MIN_VIEW;
}

export function canvasPoint(e) {
  const r = els.canvas.getBoundingClientRect();
  const d = canvasDims(state.flow);
  const pad = viewPad();
  const k = viewK();
  const cx = ((e.clientX - r.left) / r.width) * d.w;
  const cy = ((e.clientY - r.top) / r.height) * d.h;
  return { x: cx / k - pad * d.w, y: cy / k - pad * d.h, d };
}
