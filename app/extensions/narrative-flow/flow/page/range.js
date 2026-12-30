// The range brackets, playhead and zoom.

import { canvasDims } from '../canvassizes.js';
import { endingSec } from '../ending.js';
import { sheetLead } from './cards.js';
import { introLead, rangeDur, sheetSec, totalDur } from './clock.js';
import { rangeChanged } from './controls.js';
import { clamp, fmtTime } from './helpers.js';
import { renderProps } from './properties.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { els, state } from './state.js';

export function positionPlayhead(absT) {
  els.playhead.style.left = `${((sheetLead() + absT) * state.pxPerSec).toFixed(1)}px`;
}

export function updateRangeUi() {
  const px = state.pxPerSec;
  const { start, end } = state.flow.range;
  // Absolutely positioned, so the intro's padding is added by hand.
  const lead = sheetLead();
  els.maskL.style.width = `${((lead + start) * px).toFixed(1)}px`;
  els.maskR.style.left = `${((lead + end) * px).toFixed(1)}px`;
  els.maskR.style.width = `${Math.max(0, (state.totalSec - end) * px).toFixed(1)}px`;
  els.bracketL.style.left = `${((lead + start) * px).toFixed(1)}px`;
  els.bracketR.style.left = `${((lead + end) * px).toFixed(1)}px`;
  els.rangeStart.value = fmtTime(start);
  els.rangeEnd.value = fmtTime(end);
  const n = state.lines.filter((l) => l.end > start && l.start < end).length;
  const head = introLead();
  const tail = endingSec(state.flow);
  els.rangeNote.textContent = (head ? `${fmtTime(head)} intro + ` : '')
    + `${fmtTime(rangeDur())} · ${n} line${n === 1 ? '' : 's'}`
    + (tail ? ` · + ${fmtTime(tail)} ending` : '');
  const frames = Math.round(totalDur() * (state.flow.fps || 30));
  const d = canvasDims(state.flow);
  els.est.textContent = `${frames} frames · ${d.w}x${d.h}`;
}

export function dragBracket(which) {
  return (e) => {
    e.preventDefault();
    const rect = els.sheetInner.getBoundingClientRect();
    const move = (ev) => {
      const t = clamp((ev.clientX - rect.left) / state.pxPerSec - sheetLead(), 0, state.totalSec);
      if (which === 'l') state.flow.range.start = Math.min(t, state.flow.range.end - 0.2);
      else state.flow.range.end = Math.max(t, state.flow.range.start + 0.2);
      rangeChanged();
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      markDirty();
      renderProps();
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };
}

// Zoom holding the playhead's screen position (centring it if off screen).
export function setZoom(px, opts = {}) {
  const from = state.pxPerSec;
  const to = clamp(px, 4, 400);
  if (to === from && !opts.force) return;

  const scroll = els.sheetScroll;
  const anchorT = opts.anchorT == null
    ? state.playT + state.flow.range.start
    : opts.anchorT;
  const view = scroll.clientWidth || 0;
  const screenX = (sheetLead() + anchorT) * from - scroll.scrollLeft;
  const onScreen = screenX >= 0 && screenX <= view;

  state.pxPerSec = to;
  renderSheet();

  // Flush layout, or scrollLeft clamps against the old width.
  void els.sheetInner.offsetWidth;

  const want = onScreen ? (sheetLead() + anchorT) * to - screenX : (sheetLead() + anchorT) * to - view / 2;
  scroll.scrollLeft = Math.max(0, want);
  positionPlayhead(state.playT + state.flow.range.start);
}

export function fitZoom() {
  const w = els.sheetScroll.clientWidth || 900;
  state.pxPerSec = clamp((w - 40) / Math.max(1, sheetSec() + sheetLead()), 4, 400);
  renderSheet();
  els.sheetScroll.scrollLeft = 0;
}
