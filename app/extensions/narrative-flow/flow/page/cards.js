// The intro and ending cards.

import { ENDING_BACKGROUNDS, ENDING_SCOPE, endingClock, endingSec, isEndingElement } from '../ending.js';
import { INTRO_BACKGROUNDS, INTRO_SCOPE, introClock, introSec, isIntroElement } from '../intro.js';
import { introLead, rangeDur, videoDur, vt } from './clock.js';
import { fmtTime } from './helpers.js';
import { seek, stop } from './playback.js';
import { els, state } from './state.js';

// Seconds of sheet the intro needs before chapter time 0.
export const sheetLead = () => Math.max(0, introLead() - state.flow.range.start);

// The intro and ending described once, in preview time, so the editor need not branch.
export const CARDS = {
  ending: {
    key: 'ending', scope: ENDING_SCOPE, label: 'Ending', is: isEndingElement,
    get: () => state.flow.ending,
    sec: () => endingSec(state.flow),
    clk: () => endingClock(state.flow, videoDur()),
    inNow: () => { const c = CARDS.ending.clk(); return !!c && state.playT >= c.start - 0.001; },
    // Move the playhead onto the finished card so a new addition is visible.
    show: () => { const c = CARDS.ending.clk(); if (c && state.playT < c.at - 0.001) { stop(); seek(c.at); } },
    backgrounds: ENDING_BACKGROUNDS,
    els: () => ({ sect: els.endingSect, on: els.endingOn, edit: els.endingEdit, list: els.endlist,
      image: els.endImage, story: els.endStory, text: els.endText, rect: els.endRect, ellipse: els.endEllipse }),
    elements: () => (state.flow.elements || []).filter(isEndingElement),
    text: {
      on: 'Play an ending after the last line',
      delay: 'How long the final scene holds after the last line before the ending arrives.',
      length: 'How long the ending is on screen, from the moment it begins arriving - the transition is part of it.',
      through: 'Arrives through',
      times: (c) => `${fmtTime(vt(c.start))} to ${fmtTime(vt(c.end))}${c.d > 0 ? `, on screen by ${fmtTime(vt(c.at))}` : ''}.`,
      from: (c) => `Times run from ${fmtTime(vt(c.start))}, when the ending begins arriving.`,
      hold: 'The final scene holds for',
      inThe: 'in the ending', empty: 'Nothing on the ending yet.', none: 'No ending.',
    },
  },
  intro: {
    key: 'intro', scope: INTRO_SCOPE, label: 'Intro', is: isIntroElement,
    get: () => state.flow.intro,
    sec: () => introSec(state.flow),
    // intro.js uses video time; shifted here onto the main clock (narration at 0).
    clk: () => {
      const c = introClock(state.flow);
      if (!c) return null;
      const lead = introLead();
      return { ...c, start: c.start - lead, leave: c.leave - lead, end: c.end - lead, hold: c.hold - lead };
    },
    // ...and on the intro until it has gone: while it leaves, it owns the comp.
    inNow: () => { const c = CARDS.intro.clk(); return !!c && state.playT < c.end - 0.001; },
    show: () => {
      const c = CARDS.intro.clk();
      if (c && (state.playT < c.start - 0.001 || state.playT > c.leave + 0.001)) { stop(); seek(c.start); }
    },
    backgrounds: INTRO_BACKGROUNDS,
    els: () => ({ sect: els.introSect, on: els.introOn, edit: els.introEdit, list: els.inlist,
      image: els.inImage, story: els.inStory, text: els.inText, rect: els.inRect, ellipse: els.inEllipse }),
    elements: () => (state.flow.elements || []).filter(isIntroElement),
    text: {
      on: 'Play an intro before the first line',
      delay: 'How long the opening scene holds after the intro has left, before the first line.',
      length: 'How long the intro is on screen, from the first frame - the transition that takes it off is part of it.',
      through: 'Leaves through',
      times: (c) => `${fmtTime(vt(c.start))} to ${fmtTime(vt(c.end))}${c.d > 0 ? `, leaving from ${fmtTime(vt(c.leave))}` : ''}.`,
      from: () => 'Times run from 0:00.0, the first frame of the video.',
      hold: 'The opening scene holds for',
      inThe: 'in the intro', empty: 'Nothing on the intro yet.', none: 'No intro.',
    },
  },
};
export const CARD_LIST = [CARDS.intro, CARDS.ending];
export const cardOf = (el) => (isEndingElement(el) ? CARDS.ending : isIntroElement(el) ? CARDS.intro : null);
export const cardByKey = (key) => (key === 'ending' || key === 'intro' ? CARDS[key] : null);
export const isCardKind = (kind) => !!cardByKey(kind);
export const cardNow = () => CARD_LIST.find((c) => c.inNow()) || null;
export const scopeClass = (el) => { const c = cardOf(el); return c ? ` vf-scope-${c.key}` : ''; };

export const endingClk = () => CARDS.ending.clk();
export const introClk = () => CARDS.intro.clk();
export const endingElementsOf = () => CARDS.ending.elements();
export const introElementsOf = () => CARDS.intro.elements();
// Hold stamps for the main scene, as drawFrame computes them.
export const holdAt = () => { const c = endingClk(); return c ? c.hold : undefined; };
export const holdToAt = () => (introLead() > 0 ? -introLead() : undefined);
// Elements on the same clock; a storyboard on a card is its own sequence.
export const peersOf = (el) => (state.flow.elements || [])
  .filter((e) => (e.scope || '') === ((el && el.scope) || ''));
// The length a sequence is laid out against: the narration, or the card's length.
export const seqTotal = (el) => (cardOf(el) ? spanOf(el) : rangeDur());

export function spanOf(el) {
  const c = cardOf(el);
  if (!c) return videoDur();
  const k = c.clk();
  return k ? k.span : 0.1;
}
export const showEnding = () => CARDS.ending.show();
