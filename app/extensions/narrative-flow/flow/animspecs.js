// animspecs.js - the catalog of word animations. The maths is in engine.js
// (`wordState`); the properties panel builds itself from `params`.

const dur = (d = 0.35) => ({ name: 'duration', label: 'Duration (s)', type: 'number',
  default: d, min: 0.05, max: 3, step: 0.05 });
const dist = (d = 120) => ({ name: 'distance', label: 'Distance (px)', type: 'number',
  default: d, min: 0, max: 1200, step: 10 });
const dir = (d = 'left') => ({ name: 'direction', label: 'From', type: 'select',
  options: ['left', 'right', 'top', 'bottom'], default: d });

// How far before its spoken moment a word starts arriving. The default equals
// the duration, so the word is fully legible as it is said; less reads as late.
const lead = (d) => ({ name: 'lead', label: 'Lead / delay (s)', type: 'number',
  default: d, min: -1.5, max: 1.5, step: 0.02,
  help: 'How far ahead of the spoken word the animation starts. Set it equal to the duration and the word has fully arrived as it is spoken; a negative value delays the animation instead.' });

const delay = (d = 0) => ({ name: 'delay', label: 'Delay (s)', type: 'number',
  default: d, min: 0, max: 10, step: 0.1,
  help: 'How long the words hold after the line ends before they begin to leave.' });

export const ENTER_ANIMS = [
  { key: 'none', label: 'None', params: [] },

  { key: 'fade', label: 'Fade in', params: [dur(0.3), lead(0.3)] },

  { key: 'fall', label: 'Fall down', params: [
    dur(0.4), lead(0.4), dist(90),
    { name: 'bounce', label: 'Bounce', type: 'boolean', default: true },
    { name: 'fade', label: 'Also fade', type: 'boolean', default: true },
  ] },

  { key: 'rise', label: 'Rise up', params: [dur(0.4), lead(0.4), dist(70),
    { name: 'fade', label: 'Also fade', type: 'boolean', default: true }] },

  { key: 'slide', label: 'Slide in', params: [dur(0.35), lead(0.35), dist(140), dir('left'),
    { name: 'fade', label: 'Also fade', type: 'boolean', default: true }] },

  { key: 'wipe', label: 'Wipe', params: [dur(0.3), lead(0.3), dir('left'),
    { name: 'soft', label: 'Soft edge (px)', type: 'number', default: 24, min: 0, max: 200, step: 4 }] },

  { key: 'lightfade', label: 'Light fade', params: [
    dur(0.45), lead(0.45),
    { name: 'glow', label: 'Glow (px)', type: 'number', default: 26, min: 0, max: 120, step: 2 },
    { name: 'hot', label: 'Flash colour', type: 'colour', default: '#ffffff' },
  ] },

  { key: 'pop', label: 'Pop', params: [dur(0.3), lead(0.3),
    { name: 'overshoot', label: 'Overshoot', type: 'number', default: 1.18, min: 1, max: 2, step: 0.02 }] },

  { key: 'blur', label: 'Blur in', params: [dur(0.35), lead(0.35),
    { name: 'amount', label: 'Blur (px)', type: 'number', default: 14, min: 1, max: 60, step: 1 }] },
];

export const EXIT_ANIMS = [
  // Default: words hold until the line ends and leave together.
  { key: 'none', label: 'Hold until the line ends', params: [] },
  { key: 'fade', label: 'Fade out', params: [dur(0.3), delay()] },
  { key: 'fall', label: 'Fall away', params: [dur(0.35), dist(80), delay()] },
  { key: 'rise', label: 'Float up', params: [dur(0.35), dist(60), delay()] },
  { key: 'slide', label: 'Slide out', params: [dur(0.3), dist(140),
    { name: 'direction', label: 'To', type: 'select',
      options: ['left', 'right', 'top', 'bottom'], default: 'right' }, delay()] },
  { key: 'blur', label: 'Blur out', params: [dur(0.3),
    { name: 'amount', label: 'Blur (px)', type: 'number', default: 14, min: 1, max: 60, step: 1 },
    delay()] },
];

// The grain of the reveal: the unit the text arrives in, each unit arriving
// through the enter animation. `perWord` means words animate on their own
// moments; `unit` is null when nothing arrives.
export const REVEAL_MODES = [
  { key: 'letter', label: 'Letter by letter', unit: 'each letter', perWord: true,
    note: "Each word's letters land across its spoken span - the one that lines up with the voice best." },
  { key: 'word', label: 'Word by word', unit: 'each word', perWord: true,
    note: 'Words appear on their measured moments and stay until the line ends.' },
  { key: 'sentence', label: 'Sentence by sentence', unit: 'the sentence', perWord: false,
    note: 'The whole line arrives together as it begins.' },
  { key: 'none', label: 'None - the whole block at once', unit: null, perWord: false,
    note: 'The line is simply there for its span, with no arrival; the word timings are not used.' },
];

// Reveal keys from older saved flows.
export const REVEAL_LEGACY = { build: 'word', line: 'sentence', typewriter: 'letter' };

export function revealKey(key) {
  const k = REVEAL_LEGACY[key] || key;
  return REVEAL_MODES.some((m) => m.key === k) ? k : 'word';
}

export function enterSpec(key) { return ENTER_ANIMS.find((a) => a.key === key) || ENTER_ANIMS[0]; }
export function exitSpec(key) { return EXIT_ANIMS.find((a) => a.key === key) || EXIT_ANIMS[0]; }

export function withDefaults(cfg, spec) {
  const out = { type: spec.key };
  for (const p of spec.params) out[p.name] = p.default;
  if (cfg) for (const k of Object.keys(cfg)) if (k !== 'type') out[k] = cfg[k];
  return out;
}

// How the word being said is marked.
export const SPOKEN = [
  { key: 'none', label: 'None' },
  { key: 'colour', label: 'Colour the word' },
  { key: 'fill', label: 'Karaoke: fill as it is said' },
  { key: 'box', label: 'Box behind the word' },
];
