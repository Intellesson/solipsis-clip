// The turn under the playhead.

import { elementWindows, speakingSpans, TURN_OVERRIDABLE } from '../elements.js';
import { linesForRange, videoDur } from './clock.js';
import { elementById } from './elements.js';
import { fmtTime } from './helpers.js';
import { renderProps } from './properties.js';
import { $, state } from './state.js';

// The character-animation turn under the playhead, as the sheet shows it:
// { key, ws, we, entry } or null.
export function turnUnderPlayhead(el) {
  if (!el || el.role !== 'character') return null;
  const spans = speakingSpans(linesForRange());
  for (const w of elementWindows(el, videoDur(), spans, state.flow.elements)) {
    if (w.turn != null && state.playT >= w[0] - 1e-9 && state.playT <= w[1] + 1e-9) {
      const entry = (el.turns && el.turns[w.turn]) || null;
      return { key: w.turn, ws: w[0], we: w[1], entry };
    }
  }
  return null;
}

// Where a panel edit goes. In an independent turn a TURN_OVERRIDABLE field goes to
// the turn's entry, seeded with a copy of the element's value; identity and
// geometry always go to the element.
export function turnWriteTarget(el, k) {
  const head = String(k).split('.')[0];
  const turn = turnUnderPlayhead(el);
  if (!turn || !turn.entry || !TURN_OVERRIDABLE.includes(head)) return el;
  if (turn.entry[head] === undefined && el[head] !== undefined) turn.entry[head] = structuredClone(el[head]);
  return turn.entry;
}

export function turnNote(turn) {
  if (!turn) return 'The playhead is not in one of its turns';
  return `Turn at ${fmtTime(turn.ws)} - ${fmtTime(turn.we)}${turn.entry ? ' - edits here apply to this turn only' : ''}`;
}

// Crossing into or out of an independent turn changes what the panel edits.
export let turnShown = '';
export const setTurnShown = (v) => { turnShown = v; return v; };
export function syncTurnIndependent() {
  const indep = $('vf-an-indep');
  if (!indep || state.selection.kind !== 'element') return;
  const el = elementById(state.selection.id);
  const turn = turnUnderPlayhead(el);
  const editing = turn && turn.entry ? `${el.id}:${turn.key}` : `${el ? el.id : ''}:`;
  if (editing !== turnShown) { turnShown = editing; renderProps(); return; }
  indep.disabled = !turn;
  indep.checked = !!(turn && turn.entry);
  const note = $('vf-an-indep-note');
  if (note) note.textContent = turnNote(turn);
}
