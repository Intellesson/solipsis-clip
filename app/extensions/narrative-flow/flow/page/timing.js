// How the words were timed.

import { els, state } from './state.js';
import { sel } from './words.js';

export function renderTimingSummary() {
  const n = { heard: 0, nuclei: 0, proportional: 0, estimate: 0 };
  for (const l of state.lines) n[l.method] = (n[l.method] || 0) + 1;
  const total = state.lines.length || 1;
  const pct = (k) => Math.round((n[k] / total) * 100);
  if (sel.wis.size > 1) {
    els.timing.textContent = `${sel.wis.size} words selected · drag or use ← →`;
    return;
  }
  els.timing.textContent = state.lines.length
    ? `Timing: ${n.heard ? `${n.heard} heard (${pct('heard')}%) · ` : ''}${n.nuclei} snapped (${pct('nuclei')}%) · `
      + `${n.proportional} even · ${n.estimate} guessed`
    : '';
  els.timing.title = [
    'heard - each word where it is heard in the voice',
    'snapped - boundaries placed on the syllables heard in the take',
    'even - speech measured, but its syllables were not separable, so the run was divided by syllable count',
    'guessed - no usable audio: punctuation and syllable count only',
  ].join('\n');
}

export function bgLabel() {
  const bg = state.flow.background || {};
  if (bg.kind === 'image') return bg.file ? `Image · ${bg.file.split('/').pop()}` : 'Image (none chosen)';
  if (bg.kind === 'none') return 'None';
  if (bg.kind === 'gradient') return 'Gradient';
  return `Solid ${bg.colour || ''}`;
}
