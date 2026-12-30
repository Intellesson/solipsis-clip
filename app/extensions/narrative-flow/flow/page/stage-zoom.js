// Zooming the picture.

import { setViewZoom } from './stage.js';
import { els, state } from './state.js';

// ── comp zoom: buttons, wheel, and a scoped Ctrl +/- ────────────────────────

export const ZOOM_STEP = 1.25;

// Ctrl +/-/0 zoom the comp only with the pointer over it (uiscale.js owns them
// elsewhere); capture phase, since uiscale's listener is installed first.
export let pointerOnStage = false;
export const setPointerOnStage = (v) => { pointerOnStage = v; return v; };

// Run once, by editor.js.
export function startStageZoom() {
  els.zoomOutC.addEventListener('click', () => setViewZoom((state.viewZoom || 1) / ZOOM_STEP));
  els.zoomInC.addEventListener('click', () => setViewZoom((state.viewZoom || 1) * ZOOM_STEP));
  els.zoomPct.addEventListener('click', () => setViewZoom(1));

  els.stage.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setViewZoom((state.viewZoom || 1) * (e.deltaY > 0 ? 1 / ZOOM_STEP : ZOOM_STEP));
  }, { passive: false });
  els.stage.addEventListener('mouseenter', () => { pointerOnStage = true; });
  els.stage.addEventListener('mouseleave', () => { pointerOnStage = false; });

  document.addEventListener('keydown', (e) => {
    if (!pointerOnStage || (!e.ctrlKey && !e.metaKey) || e.altKey) return;
    const k = e.key;
    if (k !== '=' && k !== '+' && k !== '-' && k !== '_' && k !== '0') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (k === '0') setViewZoom(1);
    else if (k === '-' || k === '_') setViewZoom((state.viewZoom || 1) / ZOOM_STEP);
    else setViewZoom((state.viewZoom || 1) * ZOOM_STEP);
  }, true);
}
