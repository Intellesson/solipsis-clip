// The mouse on the dope sheet.

import { elementWindows, elRange, isStoryboard, speakingSpans } from '../elements.js';
import { MAX_ENDING, MIN_ENDING } from '../ending.js';
import { cardByKey, seqTotal, spanOf } from './cards.js';
import { introLead, linesForRange, videoDur } from './clock.js';
import { draw } from './drawing.js';
import { renderElementList } from './element-list.js';
import { elementById } from './elements.js';
import { clamp } from './helpers.js';
import { seek } from './playback.js';
import { renderProps, select } from './properties.js';
import { updateRangeUi } from './range.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { els, state } from './state.js';
import { reflowStoryboard, snapShotTime } from './storyboard.js';
import { isSelected, paintSelection, resetLine, resetWord, selectWord, startNudge } from './words.js';

export function wireSheetEvents() {
  // Presses on a line bar are handled by the one timeline-wide listener.
  els.lanes.querySelectorAll('.vf-reline').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      resetLine(state.lines[Number(btn.dataset.line)]);
    });
  });
  els.lanes.querySelectorAll('.vf-bar-bg').forEach((bar) => {
    bar.addEventListener('mousedown', () => select('background', null));
  });

  // Animation bars select but never drag: there is no authored time to move.
  els.lanes.querySelectorAll('.vf-bar-an').forEach((bar) => {
    bar.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      select('element', bar.dataset.el);
    });
  });

  els.lanes.querySelectorAll('.vf-bar-card').forEach((bar) => {
    const card = cardByKey(bar.dataset.card);
    bar.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (state.selection.kind !== card.key) select(card.key, null);
      const edge = e.target.dataset ? e.target.dataset.edge : null;
      const intro = card.key === 'intro';
      if (edge !== (intro ? 'l' : 'r')) return;
      // The free edge sets the length only; the delay belongs to the panel.
      const d0 = Number(card.get().duration) || MIN_ENDING;
      const x0 = e.clientX;
      const move = (ev) => {
        const d = (ev.clientX - x0) / state.pxPerSec * (intro ? -1 : 1);
        card.get().duration = Math.round(clamp(d0 + d, MIN_ENDING, MAX_ENDING) * 10) / 10;
        renderSheet();
        updateRangeUi();
        draw(state.playT);
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        seek(clamp(state.playT, -introLead(), videoDur()));
        markDirty();
        renderProps();
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  });

  // Element bars: the body moves the span, an end grip moves that end.
  els.lanes.querySelectorAll('.vf-bar-el:not(.vf-bar-card)').forEach((bar) => {
    bar.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const el = elementById(bar.dataset.el);
      if (!el) return;
      if (!(state.selection.kind === 'element' && state.selection.id === el.id)) {
        select('element', el.id);
        renderElementList();
      }
      const edge = e.target.dataset ? e.target.dataset.edge : null;
      const total = isStoryboard(el) ? seqTotal(el) : spanOf(el);
      // An authored bar writes only the end that moved (an open end stays open); a
      // hand-set turn writes el.turns[turn], starting from the window as shown.
      const turn = bar.dataset.turn != null ? bar.dataset.turn : null;
      let rs; let re;
      if (turn != null) {
        const win = elementWindows(el, videoDur(), speakingSpans(linesForRange()), state.flow.elements)
          .find((w) => String(w.turn) === turn);
        if (!win) return;
        [rs, re] = win;
      } else {
        [rs, re] = elRange(el, total);
      }
      const write = (s, e2) => {
        if (turn != null) {
          const cur = (el.turns && el.turns[turn]) || { start: rs, end: re };
          (el.turns = el.turns || {})[turn] = { start: s == null ? cur.start : s, end: e2 == null ? cur.end : e2 };
        } else {
          if (s != null) el.start = s;
          if (e2 != null) el.end = e2;
        }
      };
      const x0 = e.clientX;

      const seq = isStoryboard(el) && !el.separate;
      const snap = (t) => (seq ? snapShotTime(el, t) : t);

      const move = (ev) => {
        const d = (ev.clientX - x0) / state.pxPerSec;
        if (edge === 'l') write(clamp(snap(rs + d), 0, re - 0.1), null);
        else if (edge === 'r') write(null, clamp(snap(re + d), rs + 0.1, total));
        else {
          // Moving keeps the length; either end may snap to a neighbour.
          const len = re - rs;
          let s = clamp(rs + d, 0, Math.max(0, total - len));
          if (seq) {
            const bs = snap(s);
            const be = snap(s + len) - len;
            s = Math.abs(bs - s) <= Math.abs(be - s) ? bs : be;
            s = clamp(s, 0, Math.max(0, total - len));
          }
          write(s, s + len);
        }
        if (seq) reflowStoryboard(el.id);
        // renderSheet wires its own events (wiring again would bind twice).
        renderSheet();
        draw(state.playT);
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        markDirty();
        renderProps();
        // A drag may reorder the shots; the list follows on release.
        if (isStoryboard(el)) renderElementList();
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
  });
  // Listeners go on the marker, not the label cell: cells overlap (a label runs
  // to its same-row neighbour), so a cell listener grabs whichever painted last.
  els.lanes.querySelectorAll('.vf-wtick').forEach((tick) => {
    const cell = tick.parentElement;
    tick.addEventListener('mousedown', (e) => {
      const li = Number(cell.dataset.line);
      const wi = Number(cell.dataset.w);
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        e.preventDefault();
        selectWord(li, wi, e);
        paintSelection();
        return;
      }
      // Pressing an already selected marker keeps the selection, so the group drags.
      if (!isSelected(li, wi)) selectWord(li, wi, null);
      startNudge(e, cell);
    });
    tick.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      resetWord(state.lines[Number(cell.dataset.line)], Number(cell.dataset.w));
    });
  });
}
