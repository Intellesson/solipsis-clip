// Undo and redo.

import { renderAssets } from './asset-panel.js';
import { renderCharacters } from './characters.js';
import { draw } from './drawing.js';
import { renderElementList } from './element-list.js';
import { invalidateMix } from './mix.js';
import { buildSizeOptions } from './output.js';
import { renderProps } from './properties.js';
import { updateRangeUi } from './range.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { syncCanvasSize } from './stage.js';
import { els, state } from './state.js';
import { rebuildWords } from './words.js';

// ── saving ──────────────────────────────────────────────────────────────────

// Undo / redo: debounced whole-document snapshots, hooked into markDirty (which
// every mutation calls). The selection travels with each snapshot.
export const HISTORY_CAP = 60;          // undo steps kept
export const HISTORY_QUIET = 300;       // ms of no further edits before a step is cut

// Named `hist` because a module-scope `history` would shadow window.history.
// `base` is the document at the last quiet moment, what a burst's step returns
// to; callers mark dirty after mutating, so it cannot be taken in markDirty.
export const hist = { past: [], future: [], pending: null, timer: 0, restoring: false, base: null };

export const snapshot = () => ({
  flow: structuredClone(state.flow),
  selection: { ...state.selection },
});

export function updateHistoryUi() {
  // An edit still being grouped can be undone, and has ended what could be redone.
  els.undo.disabled = !hist.past.length && !hist.timer;
  els.redo.disabled = !hist.future.length || !!hist.timer;
}

// Cut the pending step now, so undo sees a burst still in flight.
export function flushHistory() {
  if (!hist.timer) return;
  clearTimeout(hist.timer);
  hist.timer = 0;
  hist.past.push(hist.pending);
  if (hist.past.length > HISTORY_CAP) hist.past.shift();
  hist.pending = null;
  hist.base = snapshot();
  // A new edit is a new branch: whatever had been undone is no longer reachable.
  hist.future.length = 0;
  updateHistoryUi();
}

export function pushHistory() {
  // The step kept is the state before the burst began.
  if (!hist.timer) hist.pending = hist.base || snapshot();
  clearTimeout(hist.timer);
  hist.timer = setTimeout(flushHistory, HISTORY_QUIET);
  updateHistoryUi();
}

// Put a snapshot back and rebuild every view of it, as applying a library flow does.
export function restoreSnapshot(snap) {
  hist.restoring = true;
  state.flow = structuredClone(snap.flow);
  state.selection = { ...snap.selection };
  state.showBox = state.selection.kind === 'default' || state.selection.kind === 'character';
  invalidateMix();
  buildSizeOptions();
  syncCanvasSize();
  els.includeMedia.checked = !!state.flow.includeMedia;
  rebuildWords();
  renderCharacters();
  renderAssets();
  renderElementList();
  renderProps();
  renderSheet();
  updateRangeUi();
  draw(state.playT);
  // Marked while still restoring, so the restore is not itself recorded.
  markDirty();
  hist.restoring = false;
  hist.base = snapshot();
  updateHistoryUi();
}

export function undo() {
  flushHistory();
  if (!hist.past.length) return;
  hist.future.push(snapshot());
  restoreSnapshot(hist.past.pop());
}

export function redo() {
  flushHistory();
  if (!hist.future.length) return;
  hist.past.push(snapshot());
  restoreSnapshot(hist.future.pop());
}

// Run once, by editor.js.
export function startHistory() {
  // A press is where an edit may begin, before anything has moved, so the base is
  // taken here (capture phase). Drags mutate on mousemove and mark dirty on
  // release, so a timer expiring mid-drag would otherwise leave a half-dragged base.
  document.addEventListener('mousedown', () => {
    if (hist.restoring || !state.flow) return;
    flushHistory();
    hist.base = snapshot();
  }, true);

  els.undo.addEventListener('click', undo);
  els.redo.addEventListener('click', redo);
}
