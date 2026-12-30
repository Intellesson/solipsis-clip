// The range being made, and its clock.

import { inRange } from '../../chapter.js';
import { elementWindows, elRange, speakingSpans } from '../elements.js';
import { endingSec } from '../ending.js';
import { introSec } from '../intro.js';
import { cardOf, holdAt, holdToAt, spanOf } from './cards.js';
import { state } from './state.js';

// Lines shifted so the trimmed range starts at zero - what the engine draws.
export const linesForRange = () => inRange(state.lines, state.flow.range);
export const rangeDur = () => Math.max(0.1, state.flow.range.end - state.flow.range.start);

// rangeDur() is the narration (the storyboard's bound); videoDur() adds the
// ending (what painter and encoder get); sheetSec() is what the sheet shows.
// Card elements run on their card's clock; only spanOf/timeBase/windowsOf know.
// Preview time is the main clock with the intro at negative times; the painter
// gets video time (intro at 0), and vt() converts for display.
export const introLead = () => introSec(state.flow);
export const videoDur = () => rangeDur() + endingSec(state.flow);    // where the main clock ends
export const totalDur = () => introLead() + videoDur();                // the whole video: the encoder's length
export const vt = (t) => t + introLead();                              // preview time -> video time, for display
export const sheetSec = () => Math.max(state.totalSec, state.flow.range.end + endingSec(state.flow));
export function timeBase(el) {
  const c = cardOf(el);
  if (!c) return 0;
  const k = c.clk();
  return k ? k.start : 0;
}
// An element's windows in preview time; pass `spans` to compute them once.
export function windowsOf(el, spans) {
  const c = cardOf(el);
  if (c) {
    const k = c.clk();
    if (!k) return [];
    return elementWindows(el, k.span, [], c.elements()).map(([a, b]) => [a + k.start, b + k.start]);
  }
  return elementWindows(el, videoDur(), spans || speakingSpans(linesForRange()), state.flow.elements,
    holdAt(), holdToAt());
}
// An element's bar as the painter honours it, holds included.
export const barOf = (el) => (cardOf(el) ? elRange(el, spanOf(el)) : elRange(el, spanOf(el), holdAt(), holdToAt()));
export const upNow = (el, spans) => windowsOf(el, spans)
  .some(([a, b]) => state.playT >= a - 0.001 && state.playT <= b + 0.001);
