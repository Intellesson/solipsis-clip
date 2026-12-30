/*
 * elements.js - free-placed elements on the comp.
 *   kind      text | image | animation | rect | ellipse
 *   x, y      canvas pixels of the point `origin` ("c,m" etc) names
 *   layer     draw order; below zero is behind the narration
 *   start,end seconds; end null means "to the end"
 *   anims     { enter, loop, exit }; loop runs the whole time the element is up
 *   mask      { shape: ''|'rect'|'circle'|'polygon'|'diagonal', radius, sides, edge, slant }
 * No video elements: they would need an mp4 demuxer and make drawFrame async.
 */

import { TRANSITIONS, applyTransition, transitionDuration, transitionSpec, isGlTransition, fallbackAlpha } from './transitions.js';
import { renderGlTransition, hexToRgb } from './gltransition.js';


const speed = (def) => ({ name: 'speed', label: 'Speed', type: 'number', default: def || 1, min: 0.1, step: 0.1 });
const dur = (def) => ({ name: 'duration', label: 'Duration (s)', type: 'number', default: def, min: 0.1, step: 0.1 });

export const ELEMENT_ANIMATIONS = {
  fade_in: { slot: 'enter', label: 'Fade in', params: [dur(0.8)] },
  slide_in: { slot: 'enter', label: 'Slide in', params: [
    { name: 'direction', label: 'From', type: 'select', options: ['left', 'right', 'top', 'bottom'], default: 'left' },
    { name: 'distance', label: 'Distance (px)', type: 'number', default: 400, min: 10, step: 10 },
    { name: 'fade', label: 'Also fade', type: 'boolean', default: true },
    dur(0.8),
  ] },
  pop_in: { slot: 'enter', label: 'Pop in', params: [
    { name: 'overshoot', label: 'Overshoot', type: 'number', default: 1.15, min: 1, max: 2, step: 0.05 },
    dur(0.6),
  ] },
  drop_bounce: { slot: 'enter', label: 'Drop + bounce', params: [
    { name: 'height', label: 'Drop height (px)', type: 'number', default: 500, min: 10, step: 10 },
    { name: 'bounces', label: 'Bounces', type: 'number', default: 3, min: 1, max: 6, step: 1 },
    dur(1.2),
  ] },

  breathe: { slot: 'loop', label: 'Breathe', params: [
    { name: 'amount', label: 'Amount', type: 'number', default: 0.04, min: 0.01, max: 0.5, step: 0.01 },
    speed(1),
  ] },
  bob: { slot: 'loop', label: 'Bob up/down', params: [
    { name: 'height', label: 'Height (px)', type: 'number', default: 20, min: 1, step: 1 },
    speed(1),
  ] },
  sway: { slot: 'loop', label: 'Sway', params: [
    { name: 'angle', label: 'Angle (deg)', type: 'number', default: 5, min: 1, max: 45, step: 1 },
    speed(1),
  ] },
  pulse: { slot: 'loop', label: 'Pulse opacity', params: [
    { name: 'low', label: 'Low opacity', type: 'number', default: 0.6, min: 0, max: 1, step: 0.05 },
    speed(1),
  ] },
  spin: { slot: 'loop', label: 'Spin', params: [speed(0.3)] },
  // Holds still for a tick, snaps to the next mark, overshoots and settles.
  tick: { slot: 'loop', label: 'Ticking rotation', params: [
    { name: 'steps', label: 'Marks per turn', type: 'number', default: 60, min: 2, max: 360, step: 1 },
    { name: 'rate', label: 'Ticks per second', type: 'number', default: 1, min: 0.05, max: 20, step: 0.05 },
    { name: 'snap', label: 'Overshoot', type: 'number', default: 0.3, min: 0, max: 1, step: 0.05,
      help: 'How far past the mark it swings before settling. Zero is a dead mechanical step.' },
    { name: 'reverse', label: 'Anticlockwise', type: 'boolean', default: false },
  ] },
  // Wraps: the content is redrawn one tile (the box) along so the box never
  // empties; `mirror` flips alternate copies so non-tiling art has no seam.
  scroll: { slot: 'loop', label: 'Scroll (wraps around)', params: [
    { name: 'direction', label: 'Towards', type: 'select',
      options: ['left', 'right', 'up', 'down'], default: 'left' },
    { name: 'speed', label: 'Speed (px/s)', type: 'number', default: 60, min: 1, max: 3000, step: 5 },
    { name: 'gap', label: 'Gap between copies (px)', type: 'number', default: 0, min: 0, max: 4000, step: 10,
      help: 'Empty space between one copy and the next. Zero is a continuous strip; a gap turns it into a procession of separate objects.' },
    { name: 'mirror', label: 'Mirror alternate copies', type: 'boolean', default: false,
      help: 'Flips every other copy, so a picture that does not tile cleanly still has no seam.' },
  ] },
  drift: { slot: 'loop', label: 'Drift', params: [
    { name: 'dx', label: 'Drift X (px/s)', type: 'number', default: 30, step: 5 },
    { name: 'dy', label: 'Drift Y (px/s)', type: 'number', default: 0, step: 5 },
  ] },
  // Ken Burns: runs once across the whole bar, not cycling.
  slow_zoom_in: { slot: 'loop', label: 'Slow zoom in', params: [
    { name: 'zoom', label: 'Zoom to', type: 'number', default: 1.15, min: 1, max: 3, step: 0.05 },
  ] },
  slow_zoom_out: { slot: 'loop', label: 'Slow zoom out', params: [
    { name: 'zoom', label: 'Zoom from', type: 'number', default: 1.15, min: 1, max: 3, step: 0.05 },
  ] },

  fade_out: { slot: 'exit', label: 'Fade out', params: [dur(0.8)] },
  slide_out: { slot: 'exit', label: 'Slide out', params: [
    { name: 'direction', label: 'To', type: 'select', options: ['left', 'right', 'top', 'bottom'], default: 'right' },
    { name: 'distance', label: 'Distance (px)', type: 'number', default: 400, min: 10, step: 10 },
    { name: 'fade', label: 'Also fade', type: 'boolean', default: true },
    dur(0.8),
  ] },
  pop_out: { slot: 'exit', label: 'Pop out', params: [dur(0.5)] },
};

// Every animation gets a delay, added in a loop so none can miss it. An exit
// delay is implemented by extending the element's window (elRange, slotDur).
const delayParam = () => ({ name: 'delay', label: 'Delay (s)', type: 'number',
  default: 0, min: 0, max: 20, step: 0.1,
  help: 'How long to wait at the point this animation would otherwise begin.' });

// Every transition is also an enter (`reveal:<key>`) and an exit
// (`leave:<key>`, played backwards), generated so new ones appear automatically.
export const REVEAL_PREFIX = 'reveal:';
export const LEAVE_PREFIX = 'leave:';
for (const tr of TRANSITIONS) {
  if (tr.key === 'none') continue;   // a cut is what having no animation already is
  const params = () => tr.params.map((p) => ({ ...p }));
  ELEMENT_ANIMATIONS[`${REVEAL_PREFIX}${tr.key}`] = { slot: 'enter', label: tr.label,
    group: tr.group || 'basic', transition: tr.key, note: tr.note, params: params() };
  ELEMENT_ANIMATIONS[`${LEAVE_PREFIX}${tr.key}`] = { slot: 'exit', label: tr.label,
    group: tr.group || 'basic', transition: tr.key, note: tr.note, params: params() };
}

for (const spec of Object.values(ELEMENT_ANIMATIONS)) spec.params.push(delayParam());

export function specFor(type) { return ELEMENT_ANIMATIONS[type] || null; }

export function transitionOfAnim(a) {
  const spec = a && ELEMENT_ANIMATIONS[a.type];
  if (!spec || !spec.transition) return null;
  const { type, delay, ...rest } = a;
  return { ...rest, type: spec.transition };
}

// A slot holds a list; old flows stored a single object, read the same way.
export function slotList(anims, slot) {
  const v = anims && anims[slot];
  if (!v) return [];
  if (Array.isArray(v)) return v.filter((a) => a && a.type);
  return v.type ? [v] : [];
}

export function animsBySlot(slot) {
  return Object.entries(ELEMENT_ANIMATIONS)
    .filter(([, s]) => s.slot === slot)
    .map(([type, s]) => ({ type, label: s.label, group: s.group || '', note: s.note || '' }));
}

export function defaultAnimConfig(type) {
  const spec = ELEMENT_ANIMATIONS[type];
  if (!spec) return null;
  const cfg = { type };
  for (const p of spec.params) cfg[p.name] = p.default;
  return cfg;
}

export const ELEMENT_KINDS = [
  { key: 'image', label: 'Image', asset: true },
  { key: 'animation', label: 'Animation', asset: true },
  { key: 'text', label: 'Text' },
  { key: 'rect', label: 'Rectangle' },
  { key: 'ellipse', label: 'Ellipse' },
];

/*
 * Animation roles: background (behind the text, whole video), character (on
 * during that character's turns), storyboard (hand-cut shots handing over
 * through transitions) and image (placed and timed by hand). elementBand()
 * decides front or behind.
 */
export const ANIMATION_ROLES = [
  { key: 'background', label: 'Background',
    note: 'Plays behind the narration text, for the whole video.' },
  { key: 'character', label: 'Character',
    note: 'Plays whenever this character is speaking, and leaves when they stop.' },
  { key: 'storyboard', label: 'Storyboard',
    authored: true,
    note: 'A shot in a hand-cut picture track. You place it on the dope sheet, and it hands over to the next shot with a transition.' },
  { key: 'image', label: 'Image',
    authored: true,
    note: 'A picture placed and timed by you: drag its bar on the sheet, put it anywhere, animate it however you like.' },
];

export const isStoryboard = (el) => isAnimation(el) && el.role === 'storyboard';

export function storyboardShots(all) {
  return (all || []).filter(isStoryboard)
    .slice()
    .sort((a, b) => (a.start || 0) - (b.start || 0) || String(a.id).localeCompare(String(b.id)));
}

// The transition arriving on this shot: stored on the outgoing shot, played
// over the `duration` seconds ending at this shot's start.
export function storyboardEntry(el, all) {
  // A `separate` shot is a free overlay, outside the chain in both directions.
  if (!isStoryboard(el) || el.separate) return null;
  const shots = storyboardShots(all).filter((x) => !x.separate);
  const i = shots.indexOf(el);
  if (i <= 0) return null;
  const cfg = shots[i - 1].transition;
  const d = transitionDuration(cfg);
  return d ? { cfg, d, at: Math.max(0, el.start || 0) } : null;
}

export function storyboardReveal(el, all, t) {
  const inc = storyboardEntry(el, all);
  if (!inc || t >= inc.at) return null;
  const from = inc.at - inc.d;
  return { cfg: inc.cfg, p: clamp01((t - from) / inc.d) };
}

export function roleSpec(key) {
  return ANIMATION_ROLES.find((r) => r.key === key) || ANIMATION_ROLES[0];
}

export const isAnimation = (el) => el && el.kind === 'animation';

export const FIT_MODES = [
  { key: 'contain', label: 'Fit inside' },
  { key: 'cover', label: 'Fill the box' },
  { key: 'stretch', label: 'Stretch' },
];

export const MASK_SHAPES = [
  { key: '', label: 'None' },
  { key: 'rect', label: 'Rounded rectangle' },
  { key: 'circle', label: 'Circle' },
  { key: 'polygon', label: 'Polygon' },
  { key: 'diagonal', label: 'Diagonal' },
];

// Diagonal: the edge that is cut on a slant.
export const MASK_EDGES = [
  { key: 'right', label: 'Right' },
  { key: 'left', label: 'Left' },
  { key: 'top', label: 'Top' },
  { key: 'bottom', label: 'Bottom' },
];

export const ORIGINS = [
  { key: 'l,t', label: 'Top left' }, { key: 'c,t', label: 'Top centre' }, { key: 'r,t', label: 'Top right' },
  { key: 'l,m', label: 'Middle left' }, { key: 'c,m', label: 'Centre' }, { key: 'r,m', label: 'Middle right' },
  { key: 'l,b', label: 'Bottom left' }, { key: 'c,b', label: 'Bottom centre' }, { key: 'r,b', label: 'Bottom right' },
];

export function kindSpec(key) {
  return ELEMENT_KINDS.find((k) => k.key === key) || ELEMENT_KINDS[0];
}

let seq = 0;
export function newElement(kind = 'rect', opts = {}) {
  seq += 1;
  const el = {
    id: `el-${Date.now().toString(36)}-${seq}`,
    kind,
    name: '',
    asset: null,               // image/animation: a file in this chapter's folder
    role: kind === 'animation' ? 'background' : null,   // animation only
    character: '',             // animation, role 'character': whose turn drives it
    text: kind === 'text' ? 'Text' : '',
    x: 960, y: 540, width: 600, height: 400,
    origin: 'c,m',
    // Storyboard only: how the next shot arrives over this one.
    transition: null,
    // Storyboard only: opt out of push/snap and the transition chain.
    separate: false,
    // null pivots on the origin; else {x,y} as a fraction of the box.
    pivot: null,
    // Skipped by hit tests on the comp, but still drawn and animated.
    locked: false,
    layer: 0,
    opacity: 1,
    rotation: 0,
    fit: 'contain',
    start: 0,
    end: null,                 // null = to the end
    fill: '#d62839',
    stroke: { colour: '#000000', width: 0 },
    style: { fontSize: 80, color: '#ffffff', weight: 700, align: 'center',
      font: 'Josefin Sans', shadow: true },
    anims: { enter: [], loop: [], exit: [] },
    mask: { shape: '', radius: 40, sides: 6, edge: 'right', slant: 25 },
    ...opts,
  };
  // Storyboard shots default to behind the narration, but stay editable.
  if (el.kind === 'animation' && el.role === 'storyboard' && opts.layer == null) el.layer = -5;
  return el;
}


// origin "h,v" - h: l|c|r, v: t|m|b.
export function originOffset(el) {
  const [h, v] = (el.origin || 'l,t').split(',');
  const ox = h === 'c' ? el.width / 2 : h === 'r' ? el.width : 0;
  const oy = v === 'm' ? el.height / 2 : v === 'b' ? el.height : 0;
  return [ox, oy];
}

// The transform pivot in canvas pixels: `pivot` if set, else the origin.
export function pivotPoint(el) {
  const r = elementRect(el);
  const pv = el && el.pivot;
  if (pv && Number.isFinite(pv.x) && Number.isFinite(pv.y)) {
    return [r.x + pv.x * r.w, r.y + pv.y * r.h];
  }
  const [ox, oy] = originOffset(el);
  return [r.x + ox, r.y + oy];
}

export function elementRect(el) {
  const [ox, oy] = originOffset(el);
  return { x: el.x - ox, y: el.y - oy, w: el.width, h: el.height };
}

// An element's [start, end]. A missing `totalSec` means unbounded. With an
// ending (`holdFrom`), an element ending with the narration is held to the
// video's end so the ending arrives over the scene.
export function elRange(el, totalSec, holdFrom, holdTo) {
  const span = totalSec > 0 ? totalSec : Infinity;
  // `holdTo` mirrors that for the intro: an element starting with the narration
  // is held back to the first frame, which on this clock is before 0.
  const heldBack = holdTo != null && (el.start || 0) <= 1e-6;
  const start = heldBack ? holdTo : Math.max(0, el.start || 0);
  const held = el.end != null && holdFrom != null && el.end >= holdFrom - 1e-6;
  // The exit delay extends the window; the exit runs over its last `duration`.
  const authored = (el.end == null || held) ? span : el.end + slotDelay(el, 'exit');
  let end = Math.min(authored, span);
  if (end < start + 0.05) end = start + 0.05;
  return [start, end];
}

// Who is speaking when. Consecutive lines by one speaker within
// SPEAK_MERGE_GAP merge into one turn, or a character animation would strobe.
export const SPEAK_MERGE_GAP = 1.2;

export function speakingSpans(lines) {
  const out = [];
  (lines || []).forEach((l, i) => {
    const speaker = l.speaker || '';
    const last = out.length ? out[out.length - 1] : null;
    // The epsilon absorbs float noise at the threshold.
    if (last && last.speaker === speaker && l.start - last.end <= SPEAK_MERGE_GAP + 1e-6) {
      last.end = Math.max(last.end, l.end);
    } else {
      // `first` names the turn by its first line's permanent index, so a
      // hand-set window (`el.turns`) survives re-takes and nudges.
      out.push({ speaker, start: l.start, end: l.end, first: l.lineIndex != null ? l.lineIndex : i });
    }
  });
  return out;
}

// The time a slot reserves: its longest member's duration plus delay.
const slotDur = (el, slot) => slotList(el.anims, slot).reduce((m, a) =>
  Math.max(m, Math.max(0.05, a.duration || 0.8) + Math.max(0, a.delay || 0)), 0);

const slotDelay = (el, slot) => slotList(el.anims, slot).reduce((m, a) =>
  Math.max(m, Math.max(0, a.delay || 0)), 0);

/*
 * A character animation's windows: each turn padded by the enter duration in
 * front and the exit duration behind. Where turns are closer than that, the
 * gap is shared in proportion so windows never overlap. A turn with an
 * `el.turns[key]` entry uses its hand-set window as given.
 */
export const turnKey = (span, i) => String(span && span.first != null ? span.first : i);

// An independent turn may override these fields; `turnView` is the element as
// that turn sees it. Identity and geometry stay on the element.
export const TURN_OVERRIDABLE = ['anims', 'asset', 'fit', 'shadow', 'stroke', 'opacity', 'mask'];

export function turnView(el, key) {
  const entry = el && el.turns && el.turns[key];
  if (!entry) return el;
  let view = null;
  for (const k of TURN_OVERRIDABLE) {
    if (entry[k] !== undefined) { view = view || { ...el }; view[k] = entry[k]; }
  }
  return view || el;
}

function characterWindows(el, spans, totalSec) {
  const id = el.character || '';
  if (!id) return [];
  const lead = slotDur(el, 'enter');
  const tail = slotDur(el, 'exit');
  const want = lead + tail;
  const span = totalSec > 0 ? totalSec : Infinity;
  const mine = (spans || []).filter((s) => s.speaker === id);
  const hand = el.turns || null;
  const out = [];
  for (let i = 0; i < mine.length; i += 1) {
    const key = turnKey(mine[i], i);
    const own = hand && hand[key];
    let start; let end;
    if (own && Number.isFinite(own.start) && Number.isFinite(own.end)) {
      start = own.start;
      end = own.end;
    } else {
      const prev = mine[i - 1];
      const next = mine[i + 1];
      start = mine[i].start - lead;
      end = mine[i].end + tail;
      if (prev && want > 0) {
        const gap = mine[i].start - prev.end;
        if (want > gap) start = mine[i].start - (gap * lead) / want;
      }
      if (next && want > 0) {
        const gap = next.start - mine[i].end;
        if (want > gap) end = mine[i].end + (gap * tail) / want;
      }
    }
    start = Math.max(0, start);
    end = Math.min(end, span);
    if (end > start + 0.02) {
      const w = [start, end];
      w.turn = key;
      const view = turnView(el, key);
      if (view !== el) w.view = view;
      out.push(w);
    }
  }
  return out;
}

export function elementWindows(el, totalSec, spans, all, holdFrom, holdTo) {
  if (!isAnimation(el)) return [elRange(el, totalSec, holdFrom, holdTo)];
  if (el.role === 'character') return characterWindows(el, spans, totalSec);
  const floor = holdTo != null ? holdTo : 0;
  if (el.role === 'storyboard') {
    // Authored, plus the run-up its incoming transition needs.
    const [s0, e0] = elRange(el, totalSec, holdFrom, holdTo);
    const inc = storyboardEntry(el, all);
    return [[Math.max(floor, s0 - (inc ? inc.d : 0)), e0]];
  }
  if (el.role === 'image') return [elRange(el, totalSec, holdFrom, holdTo)];
  return [[floor, totalSec > 0 ? totalSec : Infinity]];
}

// A background animation is always behind the text, whatever its layer says.
export function elementBand(el) {
  if (isAnimation(el) && el.role === 'background') return 'under';
  return (el.layer || 0) < 0 ? 'under' : 'over';
}


const clamp01 = (p) => (p < 0 ? 0 : p > 1 ? 1 : p);
const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
const easeInCubic = (p) => p * p * p;
const easeInOutCubic = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

function bounceDrop(p, bounces) {
  if (p >= 1) return 0;
  const n = Math.max(1, bounces || 3);
  return Math.abs(Math.cos(p * Math.PI * n)) * (1 - p);
}

function applyEnter(out, a, p) {
  switch (a.type) {
    case 'fade_in':
      out.opacity *= easeOutCubic(p);
      break;
    case 'slide_in': {
      const dist = (a.distance || 400) * (1 - easeOutCubic(p));
      if (a.direction === 'left') out.dx -= dist;
      else if (a.direction === 'right') out.dx += dist;
      else if (a.direction === 'top') out.dy -= dist;
      else out.dy += dist;
      if (a.fade) out.opacity *= easeOutCubic(p);
      break;
    }
    case 'pop_in': {
      const over = a.overshoot || 1.15;
      const s = p < 0.7 ? easeOutCubic(p / 0.7) * over
        : over + (1 - over) * easeOutCubic((p - 0.7) / 0.3);
      out.scale *= Math.max(0, s);
      out.opacity *= Math.min(1, p * 4);
      break;
    }
    case 'drop_bounce':
      out.dy -= (a.height || 500) * bounceDrop(p, a.bounces || 3);
      break;
    default: {
      const cfg = transitionOfAnim(a);
      if (cfg) out.reveal = { cfg, p };
      break;
    }
  }
}

function applyExit(out, a, p) {
  switch (a.type) {
    case 'fade_out':
      out.opacity *= 1 - easeInCubic(p);
      break;
    case 'slide_out': {
      const dist = (a.distance || 400) * easeInCubic(p);
      if (a.direction === 'left') out.dx -= dist;
      else if (a.direction === 'right') out.dx += dist;
      else if (a.direction === 'top') out.dy -= dist;
      else out.dy += dist;
      if (a.fade) out.opacity *= 1 - easeInCubic(p);
      break;
    }
    case 'pop_out':
      out.scale *= Math.max(0, 1 - easeInCubic(p));
      out.opacity *= 1 - easeInCubic(p);
      break;
    default: {
      const cfg = transitionOfAnim(a);
      if (cfg) out.reveal = { cfg, p: 1 - p };
      break;
    }
  }
}

function applyLoop(out, a, t, ldur) {
  const sp = a.speed || 1;
  const w = t * sp * 2 * Math.PI;
  const span = Math.max(0.05, ldur || 1);
  const p = clamp01(t / span);
  switch (a.type) {
    case 'breathe': out.scale *= 1 + (a.amount || 0.04) * Math.sin(w); break;
    case 'bob': out.dy += (a.height || 20) * Math.sin(w); break;
    case 'sway': out.rot += (a.angle || 5) * Math.sin(w); break;
    case 'pulse': {
      const low = a.low == null ? 0.6 : a.low;
      out.opacity *= low + (1 - low) * (0.5 + 0.5 * Math.sin(w));
      break;
    }
    case 'spin': out.rot += t * sp * 360; break;
    case 'tick': {
      const steps = Math.max(2, Math.round(a.steps || 60));
      const rate = Math.max(0.01, a.rate || 1);
      const per = 360 / steps;
      const at = t * rate;
      const n = Math.floor(at);
      const q = at - n;                       // 0..1 through the current tick
      const snap = a.snap == null ? 0.3 : a.snap;
      const SETTLE = 0.22;                    // fraction of a tick spent settling
      const wobble = (snap > 0 && q < SETTLE)
        ? per * snap * Math.cos((q / SETTLE) * Math.PI * 2.5) * (1 - q / SETTLE) ** 2
        : 0;
      out.rot += (a.reverse ? -1 : 1) * (n * per + wobble);
      break;
    }
    case 'drift': out.dx += (a.dx || 0) * t; out.dy += (a.dy || 0) * t; break;
    case 'scroll': {
      // Not dx/dy: the box stays put while its content travels and wraps.
      const dir = a.direction || 'left';
      const px = Math.max(0, a.speed == null ? 60 : a.speed) * t;
      out.scroll = {
        axis: (dir === 'up' || dir === 'down') ? 'y' : 'x',
        dist: (dir === 'right' || dir === 'down') ? -px : px,
        gap: Math.max(0, a.gap || 0),
        mirror: !!a.mirror,
      };
      break;
    }
    case 'slow_zoom_in':
      out.scale *= 1 + ((a.zoom == null ? 1.15 : a.zoom) - 1) * easeInOutCubic(p);
      break;
    case 'slow_zoom_out':
      out.scale *= (a.zoom == null ? 1.15 : a.zoom)
        + (1 - (a.zoom == null ? 1.15 : a.zoom)) * easeInOutCubic(p);
      break;
    default: break;
  }
}

// How an element is drawn at time t; loop, enter and exit compose.
export function elementState(el, t, totalSec) {
  const [start, end] = elRange(el, totalSec);
  return stateInWindow(el, t, start, end);
}

export function stateInWindow(el, t, start, end) {
  const out = { visible: true, opacity: el.opacity == null ? 1 : el.opacity,
    dx: 0, dy: 0, scale: 1, rot: el.rotation || 0, scroll: null, reveal: null };
  if (t < start || t > end) { out.visible = false; return out; }

  const anims = el.anims || {};
  const local = t - start;
  const ldur = end - start;

  for (const a of slotList(anims, 'loop')) {
    // At rest until its delay is up, so a late loop starts at its beginning.
    applyLoop(out, a, Math.max(0, local - Math.max(0, a.delay || 0)), ldur);
  }

  for (const a of slotList(anims, 'enter')) {
    const wait = Math.max(0, a.delay || 0);
    const d = Math.max(0.05, a.duration || 0.8);
    // clamp01 holds the p=0 pose through the wait.
    if (local < wait + d) applyEnter(out, a, clamp01((local - wait) / d));
  }
  // Exits land on the out point; their delay already extended the window.
  for (const a of slotList(anims, 'exit')) {
    const d = Math.max(0.05, a.duration || 0.8);
    const from = end - d;
    if (t > from) applyExit(out, a, clamp01((t - from) / d));
  }
  return out;
}


export function fitRect(fit, r, iw, ih) {
  if (!iw || !ih || fit === 'stretch') return { x: r.x, y: r.y, w: r.w, h: r.h };
  const s = fit === 'cover' ? Math.max(r.w / iw, r.h / ih) : Math.min(r.w / iw, r.h / ih);
  const w = iw * s; const h = ih * s;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

function roundedPath(ctx, r, radius) {
  const rad = Math.max(0, Math.min(radius, Math.min(r.w, r.h) / 2));
  ctx.beginPath();
  if (!rad) { ctx.rect(r.x, r.y, r.w, r.h); return; }
  if (ctx.roundRect) { ctx.roundRect(r.x, r.y, r.w, r.h, rad); return; }
  ctx.moveTo(r.x + rad, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rad);
  ctx.closePath();
}

export function maskPath(ctx, mask, r) {
  if (!mask || !mask.shape) return false;
  if (mask.shape === 'rect') { roundedPath(ctx, r, mask.radius || 0); return true; }
  if (mask.shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    return true;
  }
  if (mask.shape === 'polygon') {
    const n = Math.max(3, Math.round(mask.sides || 6));
    const cx = r.x + r.w / 2; const cy = r.y + r.h / 2;
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const px = cx + (r.w / 2) * Math.cos(a);
      const py = cy + (r.h / 2) * Math.sin(a);
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
    return true;
  }
  if (mask.shape === 'diagonal') {
    // The box with one edge leaning in: by slant % of the box, at the bottom
    // of a side edge or the right of the top or bottom one; below zero, at
    // the other end.
    const s = Math.max(-1, Math.min(1, (mask.slant == null ? 25 : Number(mask.slant) || 0) / 100));
    const far = Math.max(0, s); const near = Math.max(0, -s);
    const x0 = r.x; const x1 = r.x + r.w; const y0 = r.y; const y1 = r.y + r.h;
    const pts = mask.edge === 'left' ? [[x0 + near * r.w, y0], [x1, y0], [x1, y1], [x0 + far * r.w, y1]]
      : mask.edge === 'top' ? [[x0, y0 + near * r.h], [x1, y0 + far * r.h], [x1, y1], [x0, y1]]
        : mask.edge === 'bottom' ? [[x0, y0], [x1, y0], [x1, y1 - far * r.h], [x0, y1 - near * r.h]]
          : [[x0, y0], [x1 - near * r.w, y0], [x1 - far * r.w, y1], [x0, y1]];
    ctx.beginPath();
    pts.forEach(([px, py], i) => { if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.closePath();
    return true;
  }
  return false;
}

function paintText(ctx, el, r) {
  const s = el.style || {};
  const lines = String(el.text || '').split('\n');
  const font = (fs) => `${s.weight || 700} ${Math.round(fs)}px `
    + `"${s.font || 'Josefin Sans'}", "Segoe UI", system-ui, sans-serif`;
  let fs = s.fontSize || 80;
  for (let i = 0; i < 40; i += 1) {
    ctx.font = font(fs);
    const widest = lines.reduce((m, ln) => Math.max(m, ctx.measureText(ln).width), 0);
    if ((widest <= r.w && lines.length * fs * 1.2 <= r.h) || fs < (s.fontSize || 80) * 0.1) break;
    fs *= 0.94;
  }
  ctx.font = font(fs);
  const lh = fs * 1.2;
  const align = s.align || 'center';
  ctx.textAlign = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center';
  ctx.textBaseline = 'middle';
  if (s.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 3;
  }
  ctx.fillStyle = s.color || '#ffffff';
  const x = align === 'left' ? r.x : align === 'right' ? r.x + r.w : r.x + r.w / 2;
  let y = r.y + (r.h - lines.length * lh) / 2 + lh / 2;
  for (const ln of lines) { ctx.fillText(ln, x, y); y += lh; }
}

function paintContent(ctx, el, r, assets, shadowed = false) {
  if (el.kind === 'image' || el.kind === 'animation') {
    const img = el.asset && assets && assets[el.asset];
    if (img && img.width) {
      ctx.save();
      // Clip to the box, since `cover` overflows it. `contain` and `stretch`
      // stay inside, so they go unclipped with a shadow on.
      const fit = el.fit || 'contain';
      if (!shadowed || fit === 'cover') { ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip(); }
      const d = fitRect(fit, r, img.width, img.height);
      ctx.drawImage(img, d.x, d.y, d.w, d.h);
      ctx.restore();
    }
  } else if (el.kind === 'rect') {
    roundedPath(ctx, r, (el.mask && el.mask.shape === 'rect' && el.mask.radius) || 0);
    ctx.fillStyle = el.fill || '#d62839';
    ctx.fill();
  } else if (el.kind === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = el.fill || '#d62839';
    ctx.fill();
  } else if (el.kind === 'text') {
    paintText(ctx, el, r);
  }
}

// Copies are found with a floor, so either direction works. MAX_SCROLL_COPIES
// stops a tiny picture in a huge box from locking up a frame.
const MAX_SCROLL_COPIES = 512;   // a guard, not a design limit: see below

function paintScrolling(ctx, el, r, sc, assets) {
  // The stride is the drawn picture plus the gap, not the box: with `contain`
  // a picture can be much narrower than its box.
  const img = (el.kind === 'image' || el.kind === 'animation')
    && el.asset && assets && assets[el.asset];
  const d = (img && img.width)
    ? fitRect(el.fit || 'contain', r, img.width, img.height) : r;
  const horiz = sc.axis === 'x';
  const base = Math.max(1, horiz ? d.w : d.h);
  const boxExtent = horiz ? r.w : r.h;
  const inset = horiz ? d.x - r.x : d.y - r.y;
  const period = base + Math.max(0, sc.gap || 0);

  // Walk from the first copy still in view until one starts past the box.
  let n = Math.floor((sc.dist - inset - base) / period) + 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  for (let drawn = 0; drawn < MAX_SCROLL_COPIES; drawn += 1, n += 1) {
    const shift = n * period - sc.dist;
    if (shift + inset >= boxExtent) break;
    if (shift + inset + base <= 0) continue;
    const rr = horiz ? { ...r, x: r.x + shift } : { ...r, y: r.y + shift };
    const flip = sc.mirror && Math.abs(n % 2) === 1;
    if (!flip) { paintContent(ctx, el, rr, assets); continue; }
    ctx.save();
    if (horiz) { ctx.translate(2 * rr.x + rr.w, 0); ctx.scale(-1, 1); }
    else { ctx.translate(0, 2 * rr.y + rr.h); ctx.scale(1, -1); }
    paintContent(ctx, el, rr, assets);
    ctx.restore();
  }
  ctx.restore();
}

function paintOne(ctx, el, st, assets, dims) {
  const r = elementRect(el);
  const [px, py] = pivotPoint(el);

  ctx.save();
  // Multiply the alpha in force, never replace it: an ending's dissolve or a
  // GL fallback fade lowers it before painting elements.
  ctx.globalAlpha *= Math.max(0, Math.min(1, st.opacity));
  ctx.translate(px + st.dx, py + st.dy);
  if (st.rot) ctx.rotate((st.rot * Math.PI) / 180);
  ctx.scale(st.scale, st.scale);
  ctx.translate(-px, -py);

  if (st.reveal && isGlTransition(st.reveal.cfg)) {
    // Whole-frame GL transition; if it cannot run, the shot fades in.
    const shader = transitionSpec(st.reveal.cfg.type).gl;
    const frame = dims && dims.w ? { x: 0, y: 0, w: dims.w, h: dims.h } : r;
    const done = renderGlTransition(ctx, shader, st.reveal.cfg, st.reveal.p, frame, assets,
      (c) => paintBody(c, el, r, st, assets));
    if (done) { ctx.restore(); return; }
    ctx.globalAlpha *= fallbackAlpha(st.reveal.p);
  } else if (st.reveal) {
    // Installed before the mask so the two compose.
    applyTransition(ctx, st.reveal.cfg, r, st.reveal.p);
  }

  paintBody(ctx, el, r, st, assets);
  ctx.restore();
}

// `el.shadow` is { on, blur, dx, dy, colour, opacity }, drawn with the canvas
// shadow state so it follows the picture's alpha. A mask clips it too.
export const DEFAULT_SHADOW = { blur: 24, dx: 12, dy: 16, colour: '#000000', opacity: 0.6 };

export function shadowSettings(el) {
  if (!el || !el.shadow || !el.shadow.on) return null;
  const sh = { ...DEFAULT_SHADOW, ...el.shadow };
  const blur = Math.max(0, Number(sh.blur) || 0);
  const dx = Number(sh.dx) || 0;
  const dy = Number(sh.dy) || 0;
  if (blur <= 0 && !dx && !dy) return null;
  const [rr, gg, bb] = hexToRgb(sh.colour || '#000000');
  const a = Math.max(0, Math.min(1, Number(sh.opacity)));
  return { blur, dx, dy, color: `rgba(${Math.round(rr * 255)}, ${Math.round(gg * 255)}, ${Math.round(bb * 255)}, ${a})` };
}

function paintBody(ctx, el, r, st, assets) {
  const masked = maskPath(ctx, el.mask, r);
  if (masked) { ctx.save(); ctx.clip(); }

  const sh = shadowSettings(el);
  if (sh) {
    ctx.save();
    ctx.shadowColor = sh.color;
    ctx.shadowBlur = sh.blur;
    ctx.shadowOffsetX = sh.dx;
    ctx.shadowOffsetY = sh.dy;
  }
  if (st.scroll) paintScrolling(ctx, el, r, st.scroll, assets);
  else paintContent(ctx, el, r, assets, !!sh);
  if (sh) ctx.restore();

  if (masked) ctx.restore();

  const stroke = el.stroke || {};
  if ((stroke.width || 0) > 0 && el.kind !== 'text') {
    ctx.lineWidth = stroke.width;
    ctx.strokeStyle = stroke.colour || '#000000';
    if (el.kind === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    } else if (!maskPath(ctx, el.mask, r)) {
      roundedPath(ctx, r, 0);
    }
    ctx.stroke();
  }
}

// Cull elements that will not reach the canvas, using the animated footprint
// (rotation as a circle about the pivot) so nothing is culled early.
function onCanvas(el, st, dims) {
  if (!dims || !dims.w || !dims.h) return true;
  const r = elementRect(el);
  const [px, py] = pivotPoint(el);
  const s = Math.abs(st.scale || 1) || 1;
  const dx = st.dx || 0;
  const dy = st.dy || 0;
  if (st.rot) {
    const rad = s * Math.max(
      Math.hypot(r.x - px, r.y - py), Math.hypot(r.x + r.w - px, r.y - py),
      Math.hypot(r.x - px, r.y + r.h - py), Math.hypot(r.x + r.w - px, r.y + r.h - py));
    return px + dx + rad > 0 && px + dx - rad < dims.w
      && py + dy + rad > 0 && py + dy - rad < dims.h;
  }
  const x0 = px + (r.x - px) * s + dx;
  const y0 = py + (r.y - py) * s + dy;
  const x1 = px + (r.x + r.w - px) * s + dx;
  const y1 = py + (r.y + r.h - py) * s + dy;
  return x1 > 0 && x0 < dims.w && y1 > 0 && y0 < dims.h;
}

// Every element of one band ('under' or 'over' the narration), in layer order.
export function drawElements(ctx, flow, dims, t, assets, band, spans) {
  // One scope per call: main scene, ending and intro run on different clocks.
  const scope = (flow && flow.__scope) || '';
  const all = ((flow && flow.elements) || []).filter((el) => (el.scope || '') === scope);
  if (!all.length) return;
  const totalSec = flow.__totalSec || 0;
  // Layer first; storyboard shots by start time so a reveal is not hidden
  // under the outgoing shot. Otherwise array order, which hit testing uses.
  const mine = all
    .map((el, i) => ({ el, i }))
    .filter(({ el }) => elementBand(el) === band)
    .sort((a, b) => ((a.el.layer || 0) - (b.el.layer || 0))
      || (isStoryboard(a.el) && isStoryboard(b.el)
        ? (a.el.start || 0) - (b.el.start || 0) : 0)
      || (a.i - b.i))
    .map(({ el }) => el);
  for (const el of mine) {
    for (const win of elementWindows(el, totalSec, spans, all, flow.__holdFrom, flow.__holdTo)) {
      const [ws, we] = win;
      if (t < ws || t > we) continue;
      const view = win.view || el;
      const st = stateInWindow(view, t, ws, we);
      // The hand-over depends on neighbours, so it is resolved here.
      if (isStoryboard(el)) st.reveal = storyboardReveal(el, all, t) || st.reveal;
      if (st.visible && st.opacity > 0.001 && onCanvas(view, st, dims)) {
        paintOne(ctx, view, st, assets, dims);
      }
      break;
    }
  }
}
