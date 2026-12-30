// Selecting and nudging words.

import { sheetLead } from './cards.js';
import { draw } from './drawing.js';
import { clamp } from './helpers.js';
import { rebuildTimeline } from './loading.js';
import { select } from './properties.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { els, state } from './state.js';
import { renderTimingSummary } from './timing.js';

// Word selection: markers select like objects and drag as a group, within one
// line (a word cannot leave its take).
export const sel = { line: null, wis: new Set(), anchor: null };

export const isSelected = (li, wi) => sel.line === li && sel.wis.has(wi);

export function clearSelection(redraw = true) {
  if (!sel.wis.size) return;
  sel.line = null; sel.wis.clear(); sel.anchor = null;
  if (redraw) renderSheet();
}

export function selectWord(li, wi, e) {
  const range = e && e.shiftKey && sel.line === li && sel.anchor != null;
  const toggle = e && (e.ctrlKey || e.metaKey) && sel.line === li;
  if (sel.line !== li && !range) { sel.wis.clear(); sel.line = li; }
  if (range) {
    const lo = Math.min(sel.anchor, wi); const hi = Math.max(sel.anchor, wi);
    for (const wd of state.lines[li].words) {
      if (wd.wi >= lo && wd.wi <= hi) sel.wis.add(wd.wi);
    }
  } else if (toggle) {
    if (sel.wis.has(wi)) sel.wis.delete(wi); else sel.wis.add(wi);
    sel.anchor = wi;
  } else {
    sel.wis.clear(); sel.wis.add(wi); sel.anchor = wi;
  }
  state.selectedLine = li;
}

export function dragGroup(li, wi) {
  if (!isSelected(li, wi)) selectWord(li, wi, null);
  return [...sel.wis].sort((a, b) => a - b);
}

// Rubber-band selection over one line's markers. A press that does not travel is
// a click, selecting the line.
export function startMarquee(e, li) {
  e.preventDefault();
  const additive = e.shiftKey || e.ctrlKey || e.metaKey;
  // Started on empty timeline: the line is whichever one the band ends up over.
  const lineAt = (yTop, yBot, lo, hi, at) => {
    if (li != null) return li;
    let best = null;
    let nearest = Infinity;
    for (const bar of els.lanes.querySelectorAll('.vf-bar-text')) {
      const top = bar.offsetTop + bar.parentElement.offsetTop;
      const bot = top + bar.offsetHeight;
      if (yBot < top || yTop > bot) continue;
      // Of the lines it crosses, the one nearest the pointer.
      const line = state.lines[Number(bar.dataset.line)];
      if (hi < line.start || lo > line.end) continue;
      const away = Math.max(line.start - at, at - line.end, 0);
      if (away < nearest) { nearest = away; best = line.index; }
    }
    return best;
  };
  const rect = () => els.sheetInner.getBoundingClientRect();
  const x0 = e.clientX - rect().left;
  const y0 = e.clientY - rect().top;

  const band = document.createElement('div');
  band.className = 'vf-marquee';
  els.sheetInner.appendChild(band);

  const before = new Set(additive ? sel.wis : []);
  const lineBefore = sel.line;
  let moved = false;

  const apply = (xa, xb, ya, yb) => {
    const lo = Math.min(xa, xb) / state.pxPerSec - sheetLead();
    const hi = Math.max(xa, xb) / state.pxPerSec - sheetLead();
    const target = lineAt(Math.min(ya, yb), Math.max(ya, yb), lo, hi, xb / state.pxPerSec - sheetLead());
    const line = target == null ? null : state.lines[target];
    if (!line) { sel.line = lineBefore; sel.wis = new Set(before); return; }
    sel.line = target;
    sel.wis = new Set(target === lineBefore ? before : []);
    for (const wd of line.words) {
      if (wd.start >= lo && wd.start <= hi) sel.wis.add(wd.wi);
    }
    if (sel.anchor == null || !sel.wis.has(sel.anchor)) {
      sel.anchor = [...sel.wis].sort((a, b) => a - b)[0];
    }
    state.selectedLine = target;
  };

  const move = (ev) => {
    const r = rect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    if (Math.abs(x - x0) > 3 || Math.abs(y - y0) > 3) moved = true;
    band.style.left = `${Math.min(x0, x)}px`;
    band.style.width = `${Math.abs(x - x0)}px`;
    band.style.top = `${Math.min(y0, y)}px`;
    band.style.height = `${Math.abs(y - y0)}px`;
    if (moved) { apply(x0, x, y0, y); paintSelection(); }
  };

  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    band.remove();
    if (!moved) {
      clearSelection(false);
      const line = li == null ? null : state.lines[li];
      if (line) {
        state.selectedLine = li;
        select(line.speaker ? 'character' : 'default', line.speaker || null);
      }
    }
    renderSheet();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

// Only the rings, during a band drag; renderSheet would rebuild every waveform.
export function paintSelection() {
  els.lanes.querySelectorAll('.vf-w').forEach((el) => {
    el.classList.toggle('picked',
      isSelected(Number(el.dataset.line), Number(el.dataset.w)));
  });
  renderTimingSummary();
}

// Drag the selection: one shared shift, clamped for the group as a whole.
export function startNudge(e, cell) {
  e.preventDefault();
  e.stopPropagation();
  const li = Number(cell.dataset.line);
  const wi = Number(cell.dataset.w);
  const line = state.lines[li];
  const group = dragGroup(li, wi);
  // Repaint only the rings: renderSheet would also replace the element being dragged.
  paintSelection();

  // A word may be dragged anywhere inside its own line (its own take).
  const items = group.map((w) => {
    const key = `${line.lineIndex}:${w}`;
    const base = Number(state.flow.nudges[key]) || 0;
    const raw = state.lines[li].words[w].start - base;   // the aligner's own answer
    return { w, key, base, lo: line.start - raw, hi: line.end - raw };
  });
  const minDelta = Math.max(...items.map((it) => it.lo - it.base));
  const maxDelta = Math.min(...items.map((it) => it.hi - it.base));

  const x0 = e.clientX;
  const move = (ev) => {
    const delta = clamp((ev.clientX - x0) / state.pxPerSec, minDelta, maxDelta);
    for (const it of items) {
      state.flow.nudges[it.key] = Math.round((it.base + delta) * 100) / 100;
    }
    rebuildWords();
    for (const it of items) {
      const el = els.lanes.querySelector(
        `.vf-w[data-line="${li}"][data-w="${it.w}"]`);
      if (!el) continue;
      const cx = (state.lines[li].words[it.w].start - line.start) * state.pxPerSec;
      el.style.left = `${(cx - el.offsetWidth / 2).toFixed(1)}px`;
      el.classList.toggle('nudged', !!state.flow.nudges[it.key]);
    }
    draw(state.playT);
  };
  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    for (const it of items) if (!state.flow.nudges[it.key]) delete state.flow.nudges[it.key];
    markDirty();
    renderSheet();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

// Resets re-run the alignment rather than subtracting offsets.
export function nudgeCount(line) {
  return line.words.filter((w) => w.nudge).length;
}

export function resetWord(line, wi) {
  delete state.flow.nudges[`${line.lineIndex}:${wi}`];
  afterNudgeChange();
}

export function resetLine(line) {
  for (const w of line.words) delete state.flow.nudges[`${line.lineIndex}:${w.wi}`];
  afterNudgeChange();
}

export function resetAllLines() {
  state.flow.nudges = {};
  afterNudgeChange();
}

export function afterNudgeChange() {
  markDirty();
  rebuildTimeline();     // re-aligns from the audio, then re-applies what is left
  renderSheet();
  draw(state.playT);
}

// Re-apply nudges without re-running the (much more expensive) alignment.
export function rebuildWords() {
  for (const l of state.lines) {
    for (const w of l.words) {
      const n = Number(state.flow.nudges[`${l.lineIndex}:${w.wi}`]) || 0;
      const shift = n - w.nudge;
      if (shift) { w.start += shift; w.end += shift; w.nudge = n; }
    }
  }
}
