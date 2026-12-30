// engine.js - the one place a NarrativeFlow frame is drawn. The editor and the
// encoder both call drawFrame(), so the preview is the render; nothing here
// reads a clock, the DOM or a random source.

import { canvasDims, REFERENCE_H } from './canvassizes.js';
import { enterSpec, exitSpec, withDefaults, revealKey } from './animspecs.js';
import { drawElements, speakingSpans } from './elements.js';
import { drawEnding, newEnding, holdFrom } from './ending.js';
import { drawIntro, newIntro, introSec } from './intro.js';


export const DEFAULT_STYLE = {
  font: 'Josefin Sans',
  weight: 700,
  size: 84,                 // px, authored against a 1080 short side
  colour: '#ffffff',
  highlight: '#d62839',     // kept for flows that saved it; no reveal uses it now
  stroke: { colour: '#000000', width: 0 },
  shadow: true,
  uppercase: false,
  letterSpacing: 0,
  lineHeight: 1.18,
  reveal: 'word',
  chunkWords: 0,            // 0 = the whole line at once; else N words per card
  enter: { type: 'fall' },
  // A line that blurs away reads as finished; one that vanishes reads as a cut.
  exit: { type: 'blur' },
  // The word being said, marked: a SPOKEN key of animspecs.js.
  spoken: { type: 'none', colour: '#ffd21e' },
};

// The flow's default style with the speaker's overrides shallow-merged on top.
export function styleFor(flow, speakerId) {
  const base = { ...DEFAULT_STYLE, ...(flow.defaultStyle || {}) };
  const over = (flow.characters || {})[speakerId] || {};
  const merged = { ...base, ...over, box: over.box || base.box };
  merged.reveal = revealKey(merged.reveal);
  // The old 'typewriter' / 'letters' enter animations become the letter
  // reveal (hard, or with a fade).
  let enterCfg = { ...(base.enter || {}), ...(over.enter || {}) };
  if (enterCfg.type === 'typewriter') { merged.reveal = 'letter'; enterCfg = { type: 'none' }; }
  else if (enterCfg.type === 'letters') { merged.reveal = 'letter'; enterCfg = { type: 'fade' }; }
  merged.spoken = { ...DEFAULT_STYLE.spoken, ...(base.spoken || {}), ...(over.spoken || {}) };
  merged.stroke = { ...(base.stroke || {}), ...(over.stroke || {}) };
  merged.enter = withDefaults(enterCfg, enterSpec(enterCfg.type));
  merged.exit = withDefaults({ ...(base.exit || {}), ...(over.exit || {}) },
    exitSpec((over.exit || base.exit || {}).type));
  return merged;
}

// A line's style: its speaker's, unless `flow.lineBoxes[lineIndex]` gives that
// one line its own box.
export function styleForLine(flow, line) {
  const st = styleFor(flow, line && line.speaker);
  const boxes = flow && flow.lineBoxes;
  const own = boxes && line ? boxes[line.lineIndex] : null;
  return own ? { ...st, box: own } : st;
}
// Styles are authored against a 1080 short side, so wide and tall canvases match.
export function styleScale(dims) {
  return Math.min(dims.w, dims.h) / REFERENCE_H;
}

// Emphasised words (emphasis.js) slant, or take two weights more, capped at 900.
function cssFont(style, scale, word) {
  const weight = word && word.bold ? Math.min(900, (style.weight || 700) + 200) : (style.weight || 700);
  return `${word && word.italic ? 'italic ' : ''}${weight} ${Math.round((style.size || 84) * scale)}px `
    + `"${style.font || 'Josefin Sans'}", "Segoe UI", system-ui, sans-serif`;
}


// Make a card's word starts strictly increasing in reading order: hand nudges
// can reorder words, and timing finds neighbours by time. MIN_GAP keeps starts
// distinct. An ordered line comes back as the same array.
const MIN_GAP = 0.02;

export function readingOrder(words) {
  let earliest = -Infinity;
  let moved = false;
  const out = words.map((w) => {
    const start = Math.max(w.start, earliest);
    earliest = start + MIN_GAP;
    if (start === w.start) return w;
    moved = true;
    // Keep the word's length; animWindow clamps any overrun.
    return { ...w, start, end: start + Math.max(MIN_GAP, w.end - w.start) };
  });
  return moved ? out : words;
}

export function lineCards(line, style) {
  const words = readingOrder(line.words || []);
  if (!words.length) return [];
  const n = Math.max(0, Math.round(style.chunkWords || 0));
  if (!n) return [{ words, start: line.start, end: line.end, line }];
  const cards = [];
  for (let i = 0; i < words.length; i += n) {
    const group = words.slice(i, i + n);
    cards.push({
      words: group,
      start: group[0].start,
      // The last card runs to the line's end.
      end: (i + n >= words.length) ? line.end : words[i + n].start,
      line,
    });
  }
  return cards;
}


// Auto-fit: type shrinks in FIT_STEP steps down to MIN_FIT_SCALE until the card
// fits its box. Layout uses the full card so nothing reflows as words arrive.
const FIT_STEP = 0.94;
const MIN_FIT_SCALE = 0.1;

// The box a style uses when none has been set.
export const FALLBACK_BOX = { x: 0.08, y: 0.1, w: 0.84, h: 0.8 };

export function layoutCard(ctx, card, style, dims, scale) {
  const box = style.box || FALLBACK_BOX;
  const bx = box.x * dims.w, by = box.y * dims.h;
  const bw = box.w * dims.w, bh = box.h * dims.h;

  const attempt = (fs) => {
    const tracking = (style.letterSpacing || 0) * fs;
    ctx.save();
    ctx.font = cssFont(style, fs);
    const spaceW = ctx.measureText(' ').width + tracking;
    const measure = (t) => ctx.measureText(t).width + tracking * Math.max(0, t.length - 1);
    const items = card.words.map((w) => {
      const text = style.uppercase ? String(w.word).toUpperCase() : String(w.word);
      // Measured in the font it is drawn in; italic is slightly wider.
      ctx.font = cssFont(style, fs, w);
      return { ...w, text, w: measure(text) };
    });
    ctx.restore();

    // Greedy wrap; a word wider than the box gets its own row, never broken.
    const rows = [];
    let row = [];
    let rowW = 0;
    for (const it of items) {
      const add = row.length ? spaceW + it.w : it.w;
      if (row.length && rowW + add > bw) { rows.push({ items: row, w: rowW }); row = []; rowW = 0; }
      row.push(it);
      rowW += row.length === 1 ? it.w : spaceW + it.w;
    }
    if (row.length) rows.push({ items: row, w: rowW });

    const lh = (style.size || 84) * fs * (style.lineHeight || 1.18);
    const blockH = rows.length * lh;
    const widest = rows.reduce((m, r) => Math.max(m, r.w), 0);
    return { rows, lh, blockH, spaceW, fs, fits: blockH <= bh && widest <= bw };
  };

  // Only ever shrinks: a style that fits is drawn as authored.
  let laid = attempt(scale);
  for (let f = FIT_STEP; !laid.fits && f > MIN_FIT_SCALE; f *= FIT_STEP) {
    laid = attempt(scale * f);
  }

  const { rows, lh, spaceW, blockH, fs } = laid;
  const valign = style.valign || 'middle';
  let y = valign === 'top' ? by
    : valign === 'bottom' ? Math.max(by, by + bh - blockH)
      : by + Math.max(0, (bh - blockH) / 2);

  const align = style.align || 'center';
  const out = [];
  for (const r of rows) {
    const x0 = align === 'left' ? bx
      : align === 'right' ? bx + bw - r.w
        : bx + (bw - r.w) / 2;
    let x = x0;
    for (const it of r.items) {
      // `fs` rides along so a shrunk layout is painted at its shrunk size.
      out.push({ ...it, x, y: y + lh / 2, h: lh, fs });
      x += it.w + spaceW;
    }
    y += lh;
  }
  return out;
}


const clamp01 = (p) => (p < 0 ? 0 : p > 1 ? 1 : p);
const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
const easeInCubic = (p) => p * p * p;

function bounce(p) {
  if (p >= 1) return 0;
  if (p < 0.72) { const q = p / 0.72; return (1 - easeOutCubic(q)); }
  const q = (p - 0.72) / 0.28;
  return -0.13 * Math.sin(Math.PI * q) * (1 - q);
}

function dirVec(d) {
  return d === 'right' ? [1, 0] : d === 'top' ? [0, -1] : d === 'bottom' ? [0, 1] : [-1, 0];
}

// Whole-card modes fade at their edges, so a small timing error is not a pop.
const CARD_FADE = 0.18;    // whole-card modes fade at their edges when no anim is set

// Neighbours by time, not identity: layoutCard hands the painter copies.
function neighbours(word, card) {
  const words = (card && card.words) || [];
  let prev = null; let next = null;
  for (const w of words) {
    if (w.start < word.start && (!prev || w.start > prev.start)) prev = w;
    if (w.start > word.start && (!next || w.start < next.start)) next = w;
  }
  return { prev, next };
}

/*
 * One word animates at a time. Each word's animation interval is clamped
 * between the previous word's start and the next word's start, compressing it
 * rather than skipping it, so a fast line looks quick rather than broken.
 */
function animWindow(word, card, wantStart, wantEnd) {
  const { prev, next } = neighbours(word, card);
  const from = prev ? Math.max(wantStart, prev.start) : wantStart;
  const to = next ? Math.min(wantEnd, next.start) : wantEnd;
  return [from, Math.max(from + 0.001, to)];
}

// How a word is drawn at absolute time t.
export function wordState(word, card, style, t, scale) {
  const st = {
    opacity: 1, dx: 0, dy: 0, scale: 1, blur: 0,
    wipe: 1,          // 0..1 of the word revealed, left to right (or per direction)
    wipeDir: 'left',
    wipeSoft: 0,
    letters: 1,       // 0..1 of the letters arrived (the letter reveal)
    hardLetters: false, // letters snap on: the letter reveal with no arrival animation
    letterAnim: null, // the letter reveal's arrival, posed per letter by the painter
    glow: 0,
    hot: 0,           // 0..1 mix towards the flash colour
    visible: true,
  };

  const reveal = revealKey(style.reveal);
  // Sentence and none: the card is the animated unit; 'none' has no arrival.
  const cardMode = reveal === 'sentence' || reveal === 'none';
  const enter = reveal === 'none' ? { type: 'none' } : (style.enter || { type: 'none' });
  const exit = style.exit || { type: 'none' };
  const lead = Math.max(0, enter.lead || 0);

  const animBase = cardMode ? card.start : word.start;
  const authored = Math.max(0.05, enter.duration || 0.3);
  // The whole interval is clamped, not only its start. In the letter reveal
  // the arrival shares the word's spoken slot.
  const [inAt, inEnd] = cardMode
    ? [animBase - lead, animBase - lead + authored]
    : reveal === 'letter'
      ? animWindow(word, card, word.start, word.end)
      : animWindow(word, card, animBase - lead, animBase - lead + authored);
  // The exit delay extends the hold; every exit timing is measured from here.
  const holdEnd = card.end + Math.max(0, exit.delay || 0);
  const exitDur = exit.type === 'none' ? 0 : Math.max(0.05, exit.duration || 0.3);

  const leadPad = (cardMode && enter.type === 'none') ? Math.max(lead, CARD_FADE) : lead;
  const tailPad = (cardMode && exit.type === 'none') ? CARD_FADE : exitDur;
  // A per-word animation stays hidden until its clamped window opens.
  const showAt = cardMode ? animBase - leadPad : Math.min(inAt, animBase);
  if (t < showAt) { st.visible = false; return st; }
  if (t > holdEnd + tailPad) { st.visible = false; return st; }

  if (reveal === 'letter') {
    const win = Math.max(0.001, inEnd - inAt);
    st.letters = clamp01((t - inAt) / win);
    if (enter.type === 'none') {
      st.hardLetters = true;
    } else {
      // Landings are spread so the last letter arrives by the window's end.
      st.letterAnim = { cfg: enter, at: inAt, win, d: Math.min(authored, win * 0.5), t };
    }
  } else if (enter.type !== 'none') {
    applyPose(st, enterPose(enter, clamp01((t - inAt) / Math.max(0.02, inEnd - inAt)), scale));
  }

  if (exit.type !== 'none' && t > holdEnd) {
    const p = clamp01((t - holdEnd) / exitDur);
    const e = easeInCubic(p);
    switch (exit.type) {
      case 'fade': st.opacity *= 1 - p; break;
      case 'fall':
        st.dy += (exit.distance == null ? 80 : exit.distance) * scale * e;
        st.opacity *= 1 - p; break;
      case 'rise':
        st.dy -= (exit.distance == null ? 60 : exit.distance) * scale * e;
        st.opacity *= 1 - p; break;
      case 'slide': {
        const [vx, vy] = dirVec(exit.direction || 'right');
        const off = (exit.distance == null ? 140 : exit.distance) * scale * e;
        st.dx += vx * off; st.dy += vy * off;
        st.opacity *= 1 - p; break;
      }
      case 'blur':
        st.blur = Math.max(st.blur, (exit.amount == null ? 14 : exit.amount) * scale * p);
        st.opacity *= 1 - p; break;
      default: break;
    }
  }

  if (cardMode) {
    if (enter.type === 'none') st.opacity *= clamp01((t - (card.start - CARD_FADE)) / CARD_FADE);
    if (exit.type === 'none') st.opacity *= 1 - clamp01((t - holdEnd) / CARD_FADE);
  }

  return st;
}

// One arrival pose for every grain (word, sentence, letter) at progress p.
export function enterPose(enter, p, scale) {
  const pose = { opacity: 1, dx: 0, dy: 0, scale: 1, blur: 0, wipe: 1, wipeDir: 'left', wipeSoft: 0, hot: 0, glow: 0 };
  const e = easeOutCubic(p);
  switch (enter.type) {
    case 'fade':
      pose.opacity = p;
      break;
    case 'fall': {
      const off = (enter.distance == null ? 90 : enter.distance) * scale;
      pose.dy = enter.bounce === false ? -off * (1 - e) : -off * bounce(p);
      if (enter.fade !== false) pose.opacity = clamp01(p * 1.6);
      break;
    }
    case 'rise': {
      const off = (enter.distance == null ? 70 : enter.distance) * scale;
      pose.dy = off * (1 - e);
      if (enter.fade !== false) pose.opacity = clamp01(p * 1.6);
      break;
    }
    case 'slide': {
      const [vx, vy] = dirVec(enter.direction || 'left');
      const off = (enter.distance == null ? 140 : enter.distance) * scale;
      pose.dx = vx * off * (1 - e); pose.dy = vy * off * (1 - e);
      if (enter.fade !== false) pose.opacity = clamp01(p * 1.6);
      break;
    }
    case 'wipe':
      pose.wipe = p;
      pose.wipeDir = enter.direction || 'left';
      pose.wipeSoft = (enter.soft || 0) * scale;
      break;
    case 'lightfade':
      pose.opacity = clamp01(p * 2);
      pose.hot = 1 - easeOutCubic(p);
      pose.glow = (enter.glow == null ? 26 : enter.glow) * scale * (1 - easeInCubic(p));
      break;
    case 'pop': {
      const over = enter.overshoot == null ? 1.18 : enter.overshoot;
      pose.scale = p < 0.6 ? 1 + (over - 1) * easeOutCubic(p / 0.6)
        : over - (over - 1) * easeOutCubic((p - 0.6) / 0.4);
      pose.opacity = clamp01(p * 2.5);
      break;
    }
    case 'blur':
      pose.blur = (enter.amount == null ? 14 : enter.amount) * scale * (1 - e);
      pose.opacity = clamp01(p * 1.8);
      break;
    default: break;
  }
  return pose;
}

function applyPose(st, pose) {
  st.opacity = pose.opacity;
  st.dx += pose.dx; st.dy += pose.dy;
  st.scale *= pose.scale;
  st.blur = Math.max(st.blur, pose.blur);
  st.wipe = pose.wipe; st.wipeDir = pose.wipeDir; st.wipeSoft = pose.wipeSoft;
  st.hot = pose.hot; st.glow = pose.glow;
}

// Letter i of n's arrival progress; spaced so the last lands at the window's end.
export function letterProgress(la, i, n, t) {
  const step = n > 1 ? (la.win - la.d) / (n - 1) : 0;
  return clamp01((t - (la.at + i * step)) / Math.max(0.001, la.d));
}


function hexRgb(h) {
  let s = String(h || '#ffffff').replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const n = parseInt(s, 16);
  return Number.isNaN(n) ? [255, 255, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(a, b, k) {
  const A = hexRgb(a); const B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`;
}

export function drawBackground(ctx, flow, dims, t, assets) {
  const bg = flow.background || { kind: 'colour', colour: '#0e1116' };
  if (bg.kind === 'none') return;   // what is under the clip on the timeline shows
  ctx.save();
  if (bg.kind === 'gradient') {
    const ang = (bg.gradient && bg.gradient.angle != null ? bg.gradient.angle : 135) * Math.PI / 180;
    const cx = dims.w / 2; const cy = dims.h / 2;
    const r = Math.abs(Math.cos(ang)) * dims.w / 2 + Math.abs(Math.sin(ang)) * dims.h / 2;
    const g = ctx.createLinearGradient(cx - Math.cos(ang) * r, cy - Math.sin(ang) * r,
      cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    g.addColorStop(0, (bg.gradient && bg.gradient.from) || '#1b1b1f');
    g.addColorStop(1, (bg.gradient && bg.gradient.to) || '#0e1116');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, dims.w, dims.h);
  } else {
    ctx.fillStyle = bg.colour || '#0e1116';
    ctx.fillRect(0, 0, dims.w, dims.h);
  }

  const img = bg.kind === 'image' && assets && assets[bg.file];
  if (img && img.width) {
    const zoomFrom = bg.zoom == null ? 1 : bg.zoom;
    const zoomTo = bg.zoomTo == null ? zoomFrom : bg.zoomTo;
    const span = Math.max(0.001, flow.__totalSec || 1);
    const z = zoomFrom + (zoomTo - zoomFrom) * clamp01(t / span);
    const s = Math.max(dims.w / img.width, dims.h / img.height) * z;
    const dw = img.width * s; const dh = img.height * s;
    ctx.drawImage(img, (dims.w - dw) / 2, (dims.h - dh) / 2, dw, dh);
  }

  const ov = bg.overlay;
  if (ov && ov.opacity > 0) {
    ctx.globalAlpha = ov.opacity;
    ctx.fillStyle = ov.colour || '#000000';
    ctx.fillRect(0, 0, dims.w, dims.h);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function paintWord(ctx, it, st, style, scale) {
  if (!st.visible || st.opacity <= 0.001) return;
  const fs = it.fs == null ? scale : it.fs;
  const tracking = (style.letterSpacing || 0) * fs;
  let colour = style.colour;
  if (st.hot > 0) colour = mixHex(colour, (style.enter && style.enter.hot) || '#ffffff', st.hot);

  // Multiply the inherited alpha (a transition's fade), never replace it.
  const baseAlpha = ctx.globalAlpha;
  ctx.save();
  ctx.globalAlpha = baseAlpha * Math.max(0, Math.min(1, st.opacity));
  ctx.font = cssFont(style, fs, it);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (st.blur > 0.05) ctx.filter = `blur(${st.blur.toFixed(2)}px)`;

  if (style.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18 * scale;
    ctx.shadowOffsetY = 3 * scale;
  }
  if (st.glow > 0.5) {
    ctx.shadowColor = (style.enter && style.enter.hot) || '#ffffff';
    ctx.shadowBlur = st.glow;
    ctx.shadowOffsetY = 0;
  }

  const cx = it.x + it.w / 2; const cy = it.y;
  ctx.translate(cx + st.dx, cy + st.dy);
  ctx.scale(st.scale, st.scale);
  ctx.translate(-cx, -cy);

  if (st.wipe < 1) {
    const soft = st.wipeSoft;
    const horiz = st.wipeDir === 'left' || st.wipeDir === 'right';
    const len = (horiz ? it.w : it.h) + soft;
    const shown = len * st.wipe;
    ctx.beginPath();
    if (st.wipeDir === 'left') ctx.rect(it.x - soft, it.y - it.h, shown, it.h * 2);
    else if (st.wipeDir === 'right') ctx.rect(it.x + it.w + soft - shown, it.y - it.h, shown, it.h * 2);
    else if (st.wipeDir === 'top') ctx.rect(it.x, it.y - it.h / 2 - soft, it.w, shown);
    else ctx.rect(it.x, it.y + it.h / 2 + soft - shown, it.w, shown);
    ctx.clip();
  }

  ctx.fillStyle = colour;
  const stroke = style.stroke || {};
  const strokeW = (stroke.width || 0) * scale;

  const drawRun = (text, x, noStroke) => {
    if (!tracking) {
      if (strokeW > 0 && !noStroke) { ctx.lineWidth = strokeW; ctx.strokeStyle = stroke.colour || '#000'; ctx.strokeText(text, x, it.y); }
      ctx.fillText(text, x, it.y);
      return;
    }
    let cx2 = x;
    for (const ch of text) {
      if (strokeW > 0 && !noStroke) { ctx.lineWidth = strokeW; ctx.strokeStyle = stroke.colour || '#000'; ctx.strokeText(ch, cx2, it.y); }
      ctx.fillText(ch, cx2, it.y);
      cx2 += ctx.measureText(ch).width + tracking;
    }
  };

  if (st.letterAnim) {
    // Each letter posed through enterPose; the first not yet started ends the run.
    const la = st.letterAnim;
    const chars = [...it.text];
    const wordAlpha = ctx.globalAlpha;   // the word's own opacity, and whatever the card inherited
    let x = it.x;
    for (let i = 0; i < chars.length; i++) {
      const p = letterProgress(la, i, chars.length, la.t);
      if (p <= 0) break;
      const pose = enterPose(la.cfg, p, scale);
      const cw = ctx.measureText(chars[i]).width;
      ctx.save();
      const lx = x + cw / 2;
      ctx.translate(lx + pose.dx, it.y + pose.dy);
      ctx.scale(pose.scale, pose.scale);
      ctx.translate(-lx, -it.y);
      if (pose.blur > 0.05) ctx.filter = `blur(${pose.blur.toFixed(2)}px)`;
      ctx.globalAlpha = wordAlpha * Math.max(0, Math.min(1, pose.opacity * pose.wipe));
      if (strokeW > 0) { ctx.lineWidth = strokeW; ctx.strokeStyle = stroke.colour || '#000'; ctx.strokeText(chars[i], x, it.y); }
      ctx.fillText(chars[i], x, it.y);
      ctx.restore();
      x += cw + tracking;
    }
  } else if (st.letters < 1) {
    // Letter reveal with no arrival animation: letters snap on.
    const chars = [...it.text];
    const exact = st.letters * chars.length;
    const whole = Math.floor(exact);
    const frac = exact - whole;
    let x = it.x;
    for (let i = 0; i < chars.length; i++) {
      if (i > whole) break;
      const soft = (i === whole) && !st.hardLetters
        && (style.enter && style.enter.fade !== false);
      if (i === whole && !soft && frac <= 0) break;
      const a = soft ? frac : 1;
      if (a <= 0.001) break;
      ctx.globalAlpha = baseAlpha * Math.max(0, Math.min(1, st.opacity * a));
      if (strokeW > 0) { ctx.lineWidth = strokeW; ctx.strokeStyle = stroke.colour || '#000'; ctx.strokeText(chars[i], x, it.y); }
      ctx.fillText(chars[i], x, it.y);
      x += ctx.measureText(chars[i]).width + tracking;
    }
  } else {
    drawRun(it.text, it.x);
  }

  ctx.restore();
}

// A word as it is being said, over the word already drawn (a box goes under it).
function paintSpoken(ctx, it, st, style, t, scale, under) {
  const { type, colour } = style.spoken;
  if (type === 'none' || !st.visible || st.letters < 1 || t < it.start) return;
  const now = t < it.until;
  if (under) {
    if (type !== 'box' || !now) return;
    const x = 0.16 * (style.size || 84) * it.fs;
    ctx.save();
    ctx.globalAlpha *= st.opacity * clamp01((t - it.start) / 0.06);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(it.x + st.dx - x, it.y + st.dy - it.h * 0.47, it.w + 2 * x, it.h * 0.88, x);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (type === 'box' || (type === 'colour' && !now)) return;
  ctx.save();
  if (type === 'fill') {
    const part = clamp01((t - it.start) / Math.max(0.05, it.end - it.start));
    ctx.beginPath();
    ctx.rect(it.x + st.dx - it.h, it.y + st.dy - it.h, it.h + it.w * part + (part === 1 ? it.h : 0), it.h * 2);
    ctx.clip();
  }
  paintWord(ctx, it, { ...st, hot: 0, glow: 0 }, { ...style, colour, shadow: false, stroke: { width: 0 } }, scale);
  ctx.restore();
}

// One complete frame; `lines` are shifted so the trimmed range starts at 0.
export function drawFrame(ctx, rawFlow, lines, tVideo, assets) {
  // The main scene runs on the main clock, starting with the narration; an
  // intro shifts it `introSec` into the video. The intro runs on video time.
  const intro = introSec(rawFlow);
  const t = tVideo - intro;
  const mainTotal = Math.max(0, (rawFlow.__totalSec || 0) - intro);
  // Hold main-scene elements to the video's end for the ending, and back to
  // the first frame for the intro, so each card has a scene to cross.
  const hold = holdFrom(rawFlow, mainTotal);
  const flow = { ...rawFlow };
  if (intro > 0) { flow.__totalSec = mainTotal; flow.__holdTo = -intro; }
  if (hold != null) flow.__holdFrom = hold;
  const dims = canvasDims(flow);
  const scale = styleScale(dims);

  drawBackground(ctx, flow, dims, t, assets);
  // Character turns come from the lines being drawn, so the editor and render agree.
  const spans = speakingSpans(lines);
  drawElements(ctx, flow, dims, t, assets, 'under', spans);

  for (const line of lines) {
    const style = styleForLine(flow, line);
    // Cull cards that cannot be on screen (the 0.2 floor covers CARD_FADE).
    const lead = Math.max(0.2, (style.enter && style.enter.lead) || 0);
    const tail = Math.max(0.2, style.exit && style.exit.type !== 'none'
      ? Math.max(0.05, style.exit.duration || 0.3) + Math.max(0, style.exit.delay || 0) : 0);
    if (t < line.start - lead - 0.001 || t > line.end + tail + 0.001) continue;

    for (const card of lineCards(line, style)) {
      if (t < card.start - lead - 0.001 || t > card.end + tail + 0.001) continue;
      const items = layoutCard(ctx, card, style, dims, scale);
      items.forEach((it, i) => { it.until = items[i + 1]?.start ?? line.end; });
      const states = items.map((it) => wordState(it, card, style, t, scale));
      items.forEach((it, i) => paintSpoken(ctx, it, states[i], style, t, scale, true));
      items.forEach((it, i) => {
        paintWord(ctx, it, states[i], style, scale);
        paintSpoken(ctx, it, states[i], style, t, scale, false);
      });
    }
  }

  drawElements(ctx, flow, dims, t, assets, 'over', spans);

  // The ending and the intro transition over the scene, so they paint last.
  drawEnding(ctx, flow, dims, t, assets);

  drawIntro(ctx, rawFlow, dims, tVideo, assets);
}


export function newFlow() {
  return {
    version: 1,
    sizeKey: 'landscape_16_9',
    fps: 30,
    // null end means "to the end".
    range: { start: 0, end: null },
    background: {
      kind: 'gradient',
      colour: '#0e1116',
      gradient: { from: '#1f2028', to: '#0b0c10', angle: 135 },
      overlay: { colour: '#000000', opacity: 0 },
      file: null,
      zoom: 1,
      zoomTo: 1,
    },
    defaultStyle: {
      ...DEFAULT_STYLE,
      box: { x: 0.08, y: 0.12, w: 0.84, h: 0.76 },
      align: 'center',
      valign: 'middle',
    },
    characters: {},          // characterId -> partial style override
    lineBoxes: {},
    // [{ filename, originalName, type, category, width, height }]
    assets: [],
    // elements.js; `scope` puts an element in the ending or intro.
    elements: [],
    ending: newEnding(),
    intro: newIntro(),
  };
}
