// The page's buttons.

import { host } from '../../host.js';
import { dsAlert } from '../../modal.js';
import { sheetLead } from './cards.js';
import { introLead, sheetSec, videoDur } from './clock.js';
import { clamp, parseTime } from './helpers.js';
import { invalidateMix } from './mix.js';
import { play, seek, stop, togglePlay } from './playback.js';
import { dragBracket, fitZoom, setZoom, updateRangeUi } from './range.js';
import { give, markDirty, save } from './saving.js';
import { renderSheet } from './sheet.js';
import { fitCanvasToStage } from './stage.js';
import { els, state } from './state.js';
import { clearSelection, startMarquee } from './words.js';

export const rewind = () => { stop(); seek(-introLead()); };  // the first frame, intro included
// Everything a range change refreshes (the ending's bar sits at the range end).
export function rangeChanged() {
  invalidateMix();
  updateRangeUi();
  renderSheet();
  seek(Math.min(state.playT, videoDur()));
}

// Scrub by dragging. Playback pauses meanwhile; the rect is re-measured per move
// because the sheet can scroll under a drag.
export function beginScrub(e) {
  e.preventDefault();
  const wasPlaying = state.playing;
  if (wasPlaying) stop();
  els.sheet.classList.add('scrubbing');

  const to = (clientX) => {
    const rect = els.sheetInner.getBoundingClientRect();
    const abs = clamp((clientX - rect.left) / state.pxPerSec - sheetLead(), -sheetLead(), sheetSec());
    seek(abs - state.flow.range.start);
  };
  const move = (ev) => to(ev.clientX);
  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    els.sheet.classList.remove('scrubbing');
    if (wasPlaying) play();
  };
  to(e.clientX);
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}

// Run once, by editor.js.
export function startControls() {
  els.play.addEventListener('click', togglePlay);
  els.play2.addEventListener('click', togglePlay);
  els.rewind.addEventListener('click', rewind);
  els.rewind2.addEventListener('click', rewind);
  els.save.addEventListener('click', save);
  els.done.addEventListener('click', () => { stop(); give(); host.close(); });
  els.zoomIn.addEventListener('click', () => setZoom(state.pxPerSec * 1.4));
  els.zoomOut.addEventListener('click', () => setZoom(state.pxPerSec / 1.4));
  els.zoomFit.addEventListener('click', fitZoom);
  els.bracketL.addEventListener('mousedown', dragBracket('l'));
  els.bracketR.addEventListener('mousedown', dragBracket('r'));

  els.rangeAll.addEventListener('click', () => {
    state.flow.range = { start: 0, end: state.totalSec };
    markDirty(); rangeChanged();
  });
  els.rangeSel.addEventListener('click', () => {
    const l = state.lines[state.selectedLine];
    if (!l) { dsAlert('Click a line on the Text lane first.', { title: 'No line selected' }); return; }
    state.flow.range = { start: Math.max(0, l.start - 0.2), end: Math.min(state.totalSec, l.end + 0.2) };
    markDirty(); rangeChanged(); seek(0);
  });
  for (const [el, which] of [[els.rangeStart, 'start'], [els.rangeEnd, 'end']]) {
    el.addEventListener('change', () => {
      const v = parseTime(el.value);
      if (v == null) { updateRangeUi(); return; }
      if (which === 'start') state.flow.range.start = clamp(v, 0, state.flow.range.end - 0.2);
      else state.flow.range.end = clamp(v, state.flow.range.start + 0.2, state.totalSec);
      markDirty(); rangeChanged();
    });
  }

  // Ctrl/Cmd + wheel zooms about the pointer; a plain wheel scrolls.
  els.sheetScroll.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const rect = els.sheetInner.getBoundingClientRect();
    const anchorT = (e.clientX - rect.left) / state.pxPerSec - sheetLead();
    setZoom(state.pxPerSec * (e.deltaY < 0 ? 1.15 : 1 / 1.15), { anchorT });
  }, { passive: false });

  // A press in the timeline takes focus (capture phase), so Space plays instead of
  // opening the last-used dropdown in the properties panel.
  els.sheet.addEventListener('mousedown', () => {
    const active = document.activeElement;
    if (active && active !== els.sheet && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(active.tagName)) {
      active.blur();
    }
    els.sheet.focus({ preventScroll: true });
  }, true);

  // Ruler and playhead scrub, the timeline body rubber-band selects, a marker drags
  // its word (or selection), a bracket trims the range.
  els.sheetScroll.addEventListener('mousedown', (e) => {
    // Self-handled; the playhead starts its own scrub and the press bubbles here.
    if (e.target.closest('.vf-wtick, .vf-reline, .vf-bracket, .vf-playhead')) return;
    // The room before chapter time 0 (padding, the intro's part) scrubs too.
    if (e.target.closest('.vf-ruler') || e.target === els.sheetInner) { clearSelection(); beginScrub(e); return; }
    const bar = e.target.closest('.vf-bar-text');
    startMarquee(e, bar ? Number(bar.dataset.line) : null);
  });
  els.playhead.addEventListener('mousedown', beginScrub);

  els.seam.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const y0 = e.clientY;
    const h0 = els.sheet.getBoundingClientRect().height;
    const move = (ev) => {
      els.sheet.style.height = `${clamp(h0 - (ev.clientY - y0), 120, window.innerHeight - 260)}px`;
      fitCanvasToStage();
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
  window.addEventListener('resize', () => {
    if (!state.totalSec) return;
    updateRangeUi();
    fitCanvasToStage();
  });
}
