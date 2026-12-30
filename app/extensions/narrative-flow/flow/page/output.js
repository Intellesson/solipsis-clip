// Size and frame rate.

import { CANVAS_SIZES } from '../canvassizes.js';
import { draw } from './drawing.js';
import { esc } from './helpers.js';
import { invalidateMix } from './mix.js';
import { updateRangeUi } from './range.js';
import { markDirty } from './saving.js';
import { syncCanvasSize } from './stage.js';
import { els, state } from './state.js';

// ── wiring ──────────────────────────────────────────────────────────────────

export function buildSizeOptions() {
  els.size.innerHTML = CANVAS_SIZES.map((s) =>
    `<option value="${s.key}"${s.key === state.flow.sizeKey ? ' selected' : ''}>${esc(s.label)}</option>`).join('');
  els.fps.value = String(state.flow.fps || 30);
}

// Run once, by editor.js.
export function startOutput() {
  els.size.addEventListener('change', () => {
    state.flow.sizeKey = els.size.value;
    markDirty(); syncCanvasSize(); draw(state.playT);
  });
  els.fps.addEventListener('change', () => {
    state.flow.fps = Number(els.fps.value) || 30;
    markDirty(); updateRangeUi();
  });
  els.includeMedia.addEventListener('change', () => {
    state.flow.includeMedia = els.includeMedia.checked;
    invalidateMix();
    markDirty();
  });
}
