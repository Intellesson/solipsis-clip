// Drawing the dope sheet.

import { host } from '../../host.js';
import { drawWave, MAX_WAVE_W, traceColour } from '../../waveform.js';
import { revealKey } from '../animspecs.js';
import { elementWindows, isStoryboard, roleSpec, speakingSpans, storyboardEntry } from '../elements.js';
import { styleFor } from '../engine.js';
import { transitionSpec } from '../transitions.js';
import { cardLabel } from './card-panel.js';
import {
  CARDS, endingElementsOf, introElementsOf, isCardKind, peersOf, scopeClass, sheetLead,
} from './cards.js';
import { barOf, linesForRange, sheetSec, timeBase, videoDur } from './clock.js';
import { renderElementList } from './element-list.js';
import { animationsOf, elementLabel, placedOf } from './elements.js';
import { esc, fmtTime } from './helpers.js';
import { select } from './properties.js';
import { positionPlayhead, updateRangeUi } from './range.js';
import { wireSheetEvents } from './sheet-events.js';
import { els, state } from './state.js';
import { MIN_BAR_PX } from './storyboard.js';
import { bgLabel, renderTimingSummary } from './timing.js';
import { isSelected } from './words.js';

// ── the dope sheet ──────────────────────────────────────────────────────────

export const METHOD_NOTE = {
  heard: 'Each word where it is heard in this take.',
  nuclei: 'Timing snapped to the syllables heard in this take.',
  proportional: 'Speech found, but its syllables were not separable - words split by syllable count.',
  estimate: 'No usable audio: word times guessed from punctuation and syllable count.',
};

export const LANES = [
  { key: 'intro', label: 'Intro', hint: 'Before the first line' },
  { key: 'background', label: 'Background', hint: 'Whole video' },
  { key: 'animations', label: 'Animations', hint: 'Timed by the narration' },
  { key: 'elements', label: 'Elements', hint: 'Images and shapes' },
  { key: 'text', label: 'Text', hint: 'Per line' },
  { key: 'voice', label: 'Voice', hint: 'From Compile' },
  { key: 'ending', label: 'Ending', hint: 'After the last line' },
];

// One track per animation on the Animations lane; the storyboard sequence shares
// one (its shots never overlap), and a `separate` shot gets its own.
export const AN_TITLE_H = 20;   // the lane's title row, above the tracks
export const TRACK_H = 40;      // one track
export const TRACK_BAR_H = 30;  // a bar on a track, centred in it
export const LANE_H = 62;       // every other lane, and the empty Animations lane

export function animationTracks(anims) {
  const tracks = [];
  let shots = null;
  for (const el of anims) {
    if (isStoryboard(el) && !el.separate) {
      if (!shots) { shots = { id: el.id, label: 'Storyboard', role: 'storyboard', els: [] }; tracks.push(shots); }
      shots.els.push(el);
    } else {
      tracks.push({ id: el.id, label: elementLabel(el), role: el.role || 'background', els: [el] });
    }
  }
  return tracks;
}
export const animationsLaneHeight = (tracks) => Math.max(LANE_H, AN_TITLE_H + tracks.length * TRACK_H);
export const trackTop = (ti) => AN_TITLE_H + ti * TRACK_H;
export const trackBarStyle = (ti) => `top:${trackTop(ti) + (TRACK_H - TRACK_BAR_H) / 2}px;height:${TRACK_BAR_H}px;`;

// One animation's bars on track `ti`. Authored bars (shots, images) and
// independent turns are the draggable `vf-bar-el` kind shared with the Elements
// lane; derived windows are flat. A shot's incoming transition is a run-up.
export function animationBars(el, ti, spans, px, range) {
  let html = '';
  const sel2 = state.selection.kind === 'element' && state.selection.id === el.id ? ' sel' : '';
  const pos = trackBarStyle(ti);
  if (roleSpec(el.role).authored) {
    const [rs, re] = barOf(el);
    const x = (range.start + rs) * px;
    const w = Math.max(MIN_BAR_PX, (re - rs) * px);
    const inc = isStoryboard(el) ? storyboardEntry(el, peersOf(el)) : null;
    html += `<div class="vf-bar-el ${isStoryboard(el) ? 'vf-bar-shot' : 'vf-bar-image'}${sel2}" data-el="${esc(el.id)}"
        style="${pos}left:${x.toFixed(1)}px;width:${w.toFixed(1)}px">
        <span class="vf-bar-el-grip" data-edge="l"></span>
        <span class="vf-bar-el-label">${esc(elementLabel(el))}</span>
        <span class="vf-bar-el-grip" data-edge="r"></span>
      </div>`;
    if (inc) {
      const tw = Math.max(2, inc.d * px);
      html += `<div class="vf-bar-trans" style="${pos}left:${(x - tw).toFixed(1)}px;`
        + `width:${tw.toFixed(1)}px" title="${esc(transitionSpec(inc.cfg.type).label)}"></div>`;
    }
    return html;
  }
  for (const win of elementWindows(el, videoDur(), spans, state.flow.elements)) {
    const [ws, we] = win;
    const x = (range.start + ws) * px;
    if (el.role === 'character' && win.turn != null && el.turns && el.turns[win.turn]) {
      const w = Math.max(MIN_BAR_PX, (Math.min(we, videoDur()) - ws) * px);
      html += `<div class="vf-bar-el vf-bar-hand${sel2}" data-el="${esc(el.id)}" data-turn="${esc(win.turn)}"
          title="${esc(elementLabel(el))} - set by hand"
          style="${pos}left:${x.toFixed(1)}px;width:${w.toFixed(1)}px">
          <span class="vf-bar-el-grip" data-edge="l"></span>
          <span class="vf-bar-el-label">${esc(elementLabel(el))}</span>
          <span class="vf-bar-el-grip" data-edge="r"></span>
        </div>`;
      continue;
    }
    const w = Math.max(6, (Math.min(we, videoDur()) - ws) * px);
    html += `<div class="vf-bar-an vf-role-${esc(el.role || 'background')}${sel2}"
        data-el="${esc(el.id)}" title="${esc(elementLabel(el))}"
        style="${pos}left:${x.toFixed(1)}px;width:${w.toFixed(1)}px">
        <span class="vf-bar-el-label">${esc(elementLabel(el))}</span>
      </div>`;
  }
  return html;
}

// A card's lane: the bar, its transition hatched where it plays, the hold as a
// thin line. Only the free edge drags (the delay is typed in the panel).
export function cardLane(card, px) {
  const range = state.flow.range;
  const intro = card.key === 'intro';
  let html = `<div class="vf-lane vf-lane-card vf-lane-${card.key}" data-lane="${card.key}">`;
  const clk = card.clk();
  if (clk) {
    const sel = state.selection.kind === card.key ? ' sel' : '';
    const x = (range.start + clk.start) * px;
    const w = Math.max(8, (clk.end - clk.start) * px);
    html += `<div class="vf-bar-el vf-bar-card vf-bar-${card.key}${sel}" data-card="${card.key}"
        style="left:${x.toFixed(1)}px;width:${w.toFixed(1)}px">
        ${intro ? '<span class="vf-bar-el-grip" data-edge="l"></span>' : ''}
        <span class="vf-bar-el-label">${esc(cardLabel(card))}</span>
        ${intro ? '' : '<span class="vf-bar-el-grip" data-edge="r"></span>'}
      </div>`;
    if (clk.d > 0) {
      const tw = Math.max(2, clk.d * px);
      const tx = intro ? x + w - tw : x;
      html += `<div class="vf-bar-trans vf-trans-card vf-trans-${card.key}" style="left:${tx.toFixed(1)}px;`
        + `width:${tw.toFixed(1)}px" title="${esc(transitionSpec(card.get().transition.type).label)}"></div>`;
    }
    const [h0, h1] = intro ? [clk.end, clk.hold] : [clk.hold, clk.start];
    if (h1 > h0 + 1e-6) {
      html += `<div class="vf-bar-hold vf-hold-${card.key}" style="left:${((range.start + h0) * px).toFixed(1)}px;`
        + `width:${((h1 - h0) * px).toFixed(1)}px" title="${esc(card.text.hold)} ${esc(fmtTime(h1 - h0))}"></div>`;
    }
  } else {
    html += `<span class="vf-lane-empty muted">${esc(card.text.none)}</span>`;
  }
  return `${html}</div>`;
}

export function renderSheet() {
  const px = state.pxPerSec;
  // The room before chapter time 0 for an intro is padding on the inner box, so
  // only absolutely positioned items and pointer maths add sheetLead().
  const leadPx = sheetLead() * px;
  const width = Math.max(200, sheetSec() * px);
  els.sheetInner.style.paddingLeft = `${leadPx.toFixed(1)}px`;
  els.sheetInner.style.width = `${(width + leadPx).toFixed(1)}px`;

  const anims = animationsOf();
  const tracks = animationTracks(anims);
  const anH = animationsLaneHeight(tracks);
  els.laneHeads.innerHTML = LANES.map((l) => {
    if (l.key !== 'animations') {
      return `<div class="vf-lane-head" data-lane="${l.key}">
       <strong>${esc(l.label)}</strong><span class="muted">${esc(l.hint)}</span>
     </div>`;
    }
    const selId = state.selection.kind === 'element' ? state.selection.id : null;
    return `<div class="vf-lane-head vf-lane-head-an" data-lane="animations" style="height:${anH}px">
       <div class="vf-track-title" style="height:${AN_TITLE_H}px" title="${esc(l.hint)}"><strong>${esc(l.label)}</strong></div>
       ${tracks.map((tr) => `<div class="vf-track-name vf-role-${esc(tr.role)}${tr.els.some((e) => e.id === selId) ? ' sel' : ''}"
            data-el="${esc(tr.id)}" style="height:${TRACK_H}px" title="${esc(tr.label)}">${esc(tr.label)}</div>`).join('')}
     </div>`;
  }).join('');
  els.laneHeads.querySelectorAll('.vf-lane-head').forEach((h) => {
    h.addEventListener('click', () => {
      if (h.dataset.lane === 'background') select('background', null);
      else if (h.dataset.lane === 'text') select('default', null);
      else if (isCardKind(h.dataset.lane)) select(h.dataset.lane, null);
    });
  });
  els.laneHeads.querySelectorAll('.vf-track-name').forEach((n) => {
    n.addEventListener('click', (e) => { e.stopPropagation(); select('element', n.dataset.el); renderElementList(); });
  });

  // Ruler: a labelled tick about every 80 px, on a round number of seconds.
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * px >= 80) || 300;
  let ruler = '';
  for (let t = 0; t <= sheetSec(); t += step) {
    ruler += `<span class="vf-tick" style="left:${(t * px).toFixed(1)}px">${fmtTime(t)}</span>`;
  }
  els.ruler.innerHTML = ruler;

  let html = '';
  html += cardLane(CARDS.intro, px);
  html += `<div class="vf-lane vf-lane-bg" data-lane="background">
    <div class="vf-bar-bg${state.selection.kind === 'background' ? ' sel' : ''}"
         style="left:${(-leadPx).toFixed(1)}px;width:${(width + leadPx).toFixed(1)}px">${esc(bgLabel())}</div></div>`;

  const range = state.flow.range;

  // Animations: derived bars, one per character turn.
  html += `<div class="vf-lane vf-lane-an" data-lane="animations" style="height:${anH}px">`;
  const spans = speakingSpans(linesForRange());
  tracks.forEach((tr, ti) => {
    html += `<div class="vf-track-row" style="top:${trackTop(ti)}px;height:${TRACK_H}px"></div>`;
    for (const el of tr.els) html += animationBars(el, ti, spans, px, range);
  });
  if (!anims.length) {
    html += '<span class="vf-lane-empty muted">No animations yet.</span>';
  }
  html += '</div>';

  html += '<div class="vf-lane vf-lane-el" data-lane="elements">';
  // The cards' elements share the lane, placed on their cards' clocks.
  const placed = [...placedOf(), ...introElementsOf(), ...endingElementsOf()];
  for (const el of placed) {
    const [rs, re] = barOf(el);
    const x = (range.start + timeBase(el) + rs) * px;
    const w = Math.max(8, (re - rs) * px);
    const sel2 = state.selection.kind === 'element' && state.selection.id === el.id ? ' sel' : '';
    const scope = scopeClass(el);
    html += `<div class="vf-bar-el${scope}${sel2}" data-el="${esc(el.id)}"
        style="left:${x.toFixed(1)}px;width:${w.toFixed(1)}px">
        <span class="vf-bar-el-grip" data-edge="l"></span>
        <span class="vf-bar-el-label">${esc(elementLabel(el))}</span>
        <span class="vf-bar-el-grip" data-edge="r"></span>
      </div>`;
  }
  if (!placed.length) {
    html += '<span class="vf-lane-empty muted">No elements yet.</span>';
  }
  html += '</div>';

  // Text: per word, a cell holding the word and its marker, as wide as the gap to
  // its same-row neighbours. Narrower than MIN_WORD_PX, no label.
  const MIN_WORD_PX = 12;
  html += '<div class="vf-lane vf-lane-text" data-lane="text">';
  for (const l of state.lines) {
    const x = l.start * px;
    const w = Math.max(6, (l.end - l.start) * px);
    const sel = state.selectedLine === l.index ? ' sel' : '';
    const guessed = l.measured ? '' : ' guessed';
    const meth = ` m-${l.method}`;
    const note = METHOD_NOTE[l.method] || '';
    html += `<div class="vf-bar-text${sel}${guessed}${meth}" data-line="${l.index}"`
      + ` style="left:${x.toFixed(1)}px;width:${w.toFixed(1)}px"`
      + ` title="${esc(l.text)} - ${esc(note)}">`;

    // Labels alternate between two rows; markers stay on one. Ramps show the enter
    // lead and the exit tail, so the sheet agrees with the comp.
    const st = styleFor(state.flow, l.speaker);
    const leadSec = Math.max(0, (st.enter && st.enter.lead) || 0);
    const exitSec = st.exit && st.exit.type !== 'none'
      ? Math.max(0.05, st.exit.duration || 0.3) : 0;
    // Whole-sentence and no-animation reveals ignore word timing: text and a mode
    // badge instead of markers.
    const mode = revealKey(st.reveal);
    if (mode === 'none' || mode === 'sentence') {
      html += `<span class="vf-bar-label">${esc(l.text)}</span>`;
      html += `<span class="vf-bar-mode">${mode === 'none' ? 'no animation' : 'whole sentence'}</span>`;
      if (mode === 'sentence' && leadSec * px >= 1.5) {
        html += `<b class="vf-lead r0" style="left:${(-leadSec * px).toFixed(1)}px;width:${(leadSec * px).toFixed(1)}px"></b>`;
      }
      if (exitSec > 0) {
        html += `<b class="vf-exit" style="left:${w.toFixed(1)}px;`
          + `width:${(exitSec * px).toFixed(1)}px"></b>`;
      }
      html += '</div>';
      continue;
    }
    const at = (i) => (l.words[i].start - l.start) * px;
    const cells = l.words.map((wd, i) => {
      const x = at(i);
      // Centred on the marker, as wide as the smaller gap to a same-row neighbour.
      const prevGap = i - 2 >= 0 ? x - at(i - 2) : x * 2;
      const nextGap = i + 2 < l.words.length ? at(i + 2) - x : (w - x) * 2;
      const width = Math.max(4, Math.min(prevGap, nextGap));
      return { wd, x, row: i % 2, width };
    });
    // The sentence label appears only when no word has room.
    const anyRoom = cells.some((c) => c.width >= MIN_WORD_PX);
    if (!anyRoom) html += `<span class="vf-bar-label">${esc(l.text)}</span>`;

    const nudged = l.words.filter((wd) => wd.nudge).length;
    if (nudged) {
      html += `<button class="vf-reline" data-line="${l.index}"`
        + ` title="Clear ${nudged} hand correction${nudged === 1 ? '' : 's'}`
        + ` and re-align this line from the audio">↺ ${nudged}</button>`;
    }

    // Ramps first, so they sit behind the markers and the text.
    if (leadSec > 0) {
      for (const c of cells) {
        const lw = leadSec * px;
        if (lw < 1.5) break;                 // too zoomed out to mean anything
        html += `<b class="vf-lead r${c.row}"`
          + ` style="left:${(c.x - lw).toFixed(1)}px;width:${lw.toFixed(1)}px"></b>`;
      }
    }
    if (exitSec > 0) {
      html += `<b class="vf-exit" style="left:${w.toFixed(1)}px;`
        + `width:${(exitSec * px).toFixed(1)}px"></b>`;
    }

    for (const c of cells) {
      const { wd } = c;
      const nudged = wd.nudge
        ? ` (nudged ${wd.nudge >= 0 ? '+' : ''}${wd.nudge.toFixed(2)}s)` : '';
      html += `<i class="vf-w r${c.row}${wd.nudge ? ' nudged' : ''}`
        + `${isSelected(l.index, wd.wi) ? ' picked' : ''}"`
        + ` data-line="${l.index}" data-w="${wd.wi}"`
        + ` style="left:${(c.x - c.width / 2).toFixed(1)}px;width:${c.width.toFixed(1)}px"`
        + ` title="${esc(wd.word)} · ${fmtTime(wd.start)}${nudged}">`
        + (c.width >= MIN_WORD_PX
          ? `<span class="vf-w-text">${esc(wd.word)}</span>` : '')
        + '<b class="vf-wtick"></b></i>';
    }
    html += '</div>';
  }
  html += '</div>';

  // Voice: the compile segments as waveforms, the reference for the word ticks.
  html += '<div class="vf-lane vf-lane-voice" data-lane="voice">';
  for (const l of host.pack.lines) {
    for (const seg of l.segs) {
      const w = Math.max(2, seg.dur * px);
      // A line with no take has no wave; its length is a reading-speed estimate.
      html += `<div class="vf-bar-voice${l.silent ? ' vf-voice-est' : ''}"`
        + (l.silent ? ' title="No audio yet - timed by reading speed"' : ` data-from="${seg.start}" data-dur="${seg.dur}"`)
        + ` style="left:${(seg.start * px).toFixed(1)}px;width:${w.toFixed(1)}px">`
        + (l.silent ? '<span class="vf-voice-note">no audio</span>' : '') + '</div>';
    }
  }
  html += '</div>';

  html += cardLane(CARDS.ending, px);

  els.lanes.innerHTML = html;
  positionPlayhead(state.playT + state.flow.range.start);
  renderTimingSummary();
  drawVoiceWaves();
  wireSheetEvents();
  updateRangeUi();
}

// Waveforms in the voice bars; MAX_WAVE_W caps one canvas at high zoom.
export function drawVoiceWaves() {
  if (!state.voice) return;
  els.lanes.querySelectorAll('.vf-bar-voice[data-from]').forEach((bar) => {
    const w = Math.round(bar.getBoundingClientRect().width);
    if (w < 4) return;                       // too narrow to show anything
    const h = Math.round(bar.getBoundingClientRect().height);
    const canvas = document.createElement('canvas');
    canvas.className = 'vf-voice-wave';
    canvas.width = Math.min(MAX_WAVE_W, w);
    canvas.height = Math.max(8, h);
    bar.appendChild(canvas);
    drawWave(canvas, state.voice.getChannelData(0), state.voice.sampleRate, {
      off: Number(bar.dataset.from), dur: Number(bar.dataset.dur), colour: traceColour(false),
    });
  });
}
