// A chapter as Narrative Studio sends it, and what its design makes of it.
// Times are seconds from the start of the chapter's sound.
//
// project.ext['narrative-flow']: { stamp, book, title, totalSec, characters: [{ id, name }],
//   lines: [{ index, speaker, text, start, end, measured, method, segs: [{ start, dur }], silent,
//     words: [{ word, start, end, italic?, bold? }] }],
//   design, files: { file name in the design: media id }, sounds: [{ id, media, voice, name }] }

import { newFlow } from './flow/engine.js';
import { withEndingDefaults, endingSec } from './flow/ending.js';
import { withIntroDefaults, introSec } from './flow/intro.js';

export const KEY = 'narrative-flow';
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A design with everything it may lack, and its range within the chapter.
export function wholeDesign(design, totalSec) {
  const base = newFlow(), d = structuredClone(obj(design)), f = { ...base, ...d };
  f.defaultStyle = { ...base.defaultStyle, ...obj(d.defaultStyle) };
  f.background = { ...base.background, ...obj(d.background) };
  for (const k of ['characters', 'nudges', 'lineBoxes']) f[k] = obj(d[k]);
  for (const k of ['elements', 'assets']) f[k] = arr(d[k]);
  f.ending = withEndingDefaults(f.ending);
  f.intro = withIntroDefaults(f.intro);
  const start = clamp(Number(obj(f.range).start) || 0, 0, totalSec);
  f.range = { start, end: clamp(f.range?.end == null ? totalSec : Number(f.range.end), start + 0.2, Math.max(totalSec, start + 0.2)) };
  return f;
}
// A range to the chapter's end is kept as open, so a chapter that grows isn't cut short.
export const tidyDesign = (f, totalSec) => (f.range.end >= totalSec - 1e-6 ? { ...f, range: { ...f.range, end: null } } : f);

// The lines with their words moved as the design says.
export function linesOf(pack, nudges = {}) {
  return arr(pack.lines).map((l, index) => ({
    index, lineIndex: l.index, speaker: l.speaker || '', text: l.text, start: l.start, end: l.end, measured: !!l.measured, method: l.method || 'estimate',
    words: arr(l.words).map((w, wi) => { const nudge = Number(nudges[`${l.index}:${wi}`]) || 0; return { ...w, wi, nudge, start: w.start + nudge, end: w.end + nudge }; }),
  }));
}
// Lines shifted so the range starts at zero, as the engine draws them.
export const inRange = (lines, { start, end }) => lines.filter((l) => l.end > start && l.start < end)
  .map((l) => ({ ...l, start: l.start - start, end: l.end - start, words: l.words.map((w) => ({ ...w, start: w.start - start, end: w.end - start })) }));

export function lengthsOf(f) {
  const lead = introSec(f), length = Math.max(0.1, f.range.end - f.range.start);
  return { lead, start: f.range.start, length, total: lead + length + endingSec(f) };
}
// The pictures a design names.
export const filesOf = (f) => [...new Set([f.background?.file, ...arr(f.assets).map((a) => a.filename)].filter((x) => typeof x === 'string' && x))];
