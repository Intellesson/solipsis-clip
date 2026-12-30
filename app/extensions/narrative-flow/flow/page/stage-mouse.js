// The mouse on the picture.

import { boxEdgeAt, boxMouseDown, EDGE_CURSOR, editedBox, textBlockAt } from './boxes.js';
import { cardNow } from './cards.js';
import { renderElementList } from './element-list.js';
import { select } from './properties.js';
import {
  elementAt, elementHandleAt, pivotHandleAt, startElementDrag, startPivotDrag,
} from './stage-elements.js';
import { canvasPoint } from './stage.js';
import { els, state } from './state.js';
import { clearSelection } from './words.js';

export function grabElement(e, el) {
  if (!(state.selection.kind === 'element' && state.selection.id === el.id)) {
    select('element', el.id);
    renderElementList();
  }
  startElementDrag(e, el, null);
}

// Clicking the grey around the comp clears the selection.
export function deselectAll() {
  clearSelection();
  if (state.selection.kind !== 'none') select('none', null);
}

// Run once, by editor.js.
export function startStageMouse() {
  els.canvas.addEventListener('mousemove', (e) => {
    if (els.stage.classList.contains('vf-resizing')
      || els.stage.classList.contains('vf-moving')) return;
    const p = canvasPoint(e);
    const handle = elementHandleAt(p);
    if (handle) {
      els.canvas.style.cursor = (handle.corner === 'nw' || handle.corner === 'se') ? 'nwse-resize' : 'nesw-resize';
      return;
    }
    const edge = state.showBox ? boxEdgeAt(p) : null;
    if (edge) { els.canvas.style.cursor = EDGE_CURSOR[edge] || 'ew-resize'; return; }
    // With the guide down, the words themselves are the target.
    if (!state.showBox) {
      const tb = elementAt(p, 'over') ? null : textBlockAt(state.playT);
      const r = tb && tb.rect;
      const on = r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
      // Explicit 'default': the stylesheet puts `move` on the whole canvas.
      els.canvas.style.cursor = on ? 'pointer' : 'default';
      return;
    }
    const { px } = editedBox();
    const inBox = p.x >= px.x && p.x <= px.x + px.w && p.y >= px.y && p.y <= px.y + px.h;
    els.canvas.style.cursor = inBox ? 'move' : 'default';
  });

  // A press on the comp goes to whatever is on top at that point: the selected
  // element's handles, the over band, the narration, the under band, then nothing.
  els.canvas.addEventListener('mousedown', (e) => {
    const p = canvasPoint(e);

    // Handles of the selected element win outright: small targets on its outline.
    if (e.button === 0) {
      const handle = elementHandleAt(p);
      if (handle) { startElementDrag(e, handle.el, handle.corner); return; }
      const pv = pivotHandleAt(p);
      if (pv) { startPivotDrag(e, pv); return; }

      const over = elementAt(p, 'over');
      if (over) { grabElement(e, over); return; }
    }

    // No narration on a card (the intro, the ending), so no text box to press there.
    if (!cardNow() && boxMouseDown(e, p)) return;

    if (e.button === 0) {
      const under = elementAt(p, 'under');
      if (under) { grabElement(e, under); return; }
      const card = cardNow();
      if (card) select(card.key, null);
      else deselectAll();
    }
  });

  els.stage.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target === els.canvas) return;
    deselectAll();
  });
}
