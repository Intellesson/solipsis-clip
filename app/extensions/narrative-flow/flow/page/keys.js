// Keyboard shortcuts.

import { introLead } from './clock.js';
import { draw } from './drawing.js';
import { deleteSelectedElement } from './element-edits.js';
import { clamp } from './helpers.js';
import { redo, undo } from './history.js';
import { seek, stop, togglePlay } from './playback.js';
import { setZoom } from './range.js';
import { markDirty, save } from './saving.js';
import { renderSheet } from './sheet.js';
import { state } from './state.js';
import { clearSelection, rebuildWords, sel } from './words.js';

// Run once, by editor.js.
export function startKeys() {
  document.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    // Nothing done here reaches the timeline behind.
    if (e.key.length === 1 || e.key === 'Delete' || e.key === 'Backspace') e.preventDefault();

    // Arrow keys shift the selected words by 10 ms (50 ms with Shift).
    if (sel.wis.size && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const line = state.lines[sel.line];
      if (!line) return;
      const step = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.05 : 0.01);
      const items = [...sel.wis].map((w) => {
        const key = `${line.lineIndex}:${w}`;
        const base = Number(state.flow.nudges[key]) || 0;
        const raw = line.words.find((x) => x.wi === w).start - base;
        return { key, base, lo: line.start - raw, hi: line.end - raw };
      });
      const d = clamp(step,
        Math.max(...items.map((it) => it.lo - it.base)),
        Math.min(...items.map((it) => it.hi - it.base)));
      for (const it of items) {
        const v = Math.round((it.base + d) * 100) / 100;
        if (v) state.flow.nudges[it.key] = v; else delete state.flow.nudges[it.key];
      }
      markDirty(); rebuildWords(); renderSheet(); draw(state.playT);
      return;
    }
    if (e.key === 'Escape' && sel.wis.size) { clearSelection(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selection.kind === 'element') {
      e.preventDefault();
      deleteSelectedElement();
      return;
    }
    if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); togglePlay(); }
    else if (e.key === 'Home') { stop(); seek(-introLead()); }
    else if (e.key === '+' || e.key === '=') setZoom(state.pxPerSec * 1.4);
    else if (e.key === '-') setZoom(state.pxPerSec / 1.4);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    // Redo is Ctrl+Shift+Z or Ctrl+Y.
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  });
}
