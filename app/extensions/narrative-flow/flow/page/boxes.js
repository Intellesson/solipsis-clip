// The text box on the picture.

import { canvasDims } from '../canvassizes.js';
import {
  FALLBACK_BOX, layoutCard, lineCards, styleForLine, styleScale,
} from '../engine.js';
import { renderCharacters } from './characters.js';
import { linesForRange } from './clock.js';
import { draw } from './drawing.js';
import { clamp } from './helpers.js';
import { ctx2d } from './loading.js';
import { charName, editTarget, renderProps, select, setPath } from './properties.js';
import { markDirty, tbEpoch } from './saving.js';
import { canvasPoint, worldPerScreenPx } from './stage.js';
import { els, state } from './state.js';

export function lineBoxKey() {
  const ln = visibleLineAt(state.playT);
  return ln ? String(ln.lineIndex) : null;
}
export const lineIsIndependent = () => {
  const k = lineBoxKey();
  return !!(k && state.flow.lineBoxes && state.flow.lineBoxes[k]);
};

// Where a box drag goes: the style's box, or an independent line's own box.
export function boxTarget() {
  const k = lineBoxKey();
  if (k && state.flow.lineBoxes[k]) {
    return {
      get: () => state.flow.lineBoxes[k],
      set: (b) => { state.flow.lineBoxes[k] = b; },
      label: 'This line only',
      independent: true,
    };
  }
  const tgt = editTarget();
  return {
    get: () => tgt.get().box,
    set: (b) => setPath(tgt.raw(), 'box', b),
    label: tgt.label,
    independent: false,
  };
}

export { FALLBACK_BOX };

export function editedBox() {
  const b = boxTarget().get() || FALLBACK_BOX;
  const d = canvasDims(state.flow);
  return { b, px: { x: b.x * d.w, y: b.y * d.h, w: b.w * d.w, h: b.h * d.h }, d };
}

// Text box edge resize. layoutCard's auto-fit shrinks the type to fit, so no
// width can clip the text.
export const BOX_EDGE_TOL = 10;    // grab distance in screen px, converted to canvas px
export const MIN_BOX_W = 0.08;     // never smaller than this fraction of the canvas
// layoutCard's shrink stops at MIN_FIT_SCALE (10%), so the height needs a floor
// too: at 6% of a 1080 canvas the box is ~65 px and floor-size type ~10 px.
export const MIN_BOX_H = 0.06;

// The edited box's edge under the pointer ('l', 'b', 'lt'...), corners included.
export function boxEdgeAt(p) {
  const { px } = editedBox();
  const r = els.canvas.getBoundingClientRect();
  const tol = BOX_EDGE_TOL * worldPerScreenPx();
  const inX = p.x >= px.x - tol && p.x <= px.x + px.w + tol;
  const inY = p.y >= px.y - tol && p.y <= px.y + px.h + tol;
  let edge = '';
  if (inY) {
    if (Math.abs(p.x - px.x) <= tol) edge += 'l';
    else if (Math.abs(p.x - (px.x + px.w)) <= tol) edge += 'r';
  }
  if (inX) {
    if (Math.abs(p.y - px.y) <= tol) edge += 't';
    else if (Math.abs(p.y - (px.y + px.h)) <= tol) edge += 'b';
  }
  return edge || null;
}

export const EDGE_CURSOR = { l: 'ew-resize', r: 'ew-resize', t: 'ns-resize', b: 'ns-resize',
  lt: 'nwse-resize', rb: 'nwse-resize', rt: 'nesw-resize', lb: 'nesw-resize' };

export function startBoxResize(e, edge) {
  e.preventDefault();
  const { b } = editedBox();
  const target = boxTarget();
  const right = b.x + b.w;
  const bottom = b.y + b.h;
  // The cursor is pinned so it does not flicker off the edge mid-drag.
  els.stage.classList.add('vf-resizing');
  els.stage.dataset.rz = EDGE_CURSOR[edge] || 'ew-resize';

  const move = (ev) => {
    const q = canvasPoint(ev);
    const box = { ...b };
    if (edge.includes('l')) {
      const x = clamp(q.x / q.d.w, 0, right - MIN_BOX_W);
      box.x = x; box.w = right - x;
    } else if (edge.includes('r')) {
      box.w = clamp(q.x / q.d.w - b.x, MIN_BOX_W, 1 - b.x);
    }
    if (edge.includes('t')) {
      const y = clamp(q.y / q.d.h, 0, bottom - MIN_BOX_H);
      box.y = y; box.h = bottom - y;
    } else if (edge.includes('b')) {
      box.h = clamp(q.y / q.d.h - b.y, MIN_BOX_H, 1 - b.y);
    }
    target.set(box);
    draw(state.playT);
  };
  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    els.stage.classList.remove('vf-resizing');
    delete els.stage.dataset.rz;
    markDirty();
    renderProps();
    renderCharacters();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
}
export let tbCache = { key: '', val: null };
export const setTbCache = (v) => { tbCache = v; return v; };

export function textBlockAt(t) {
  const ln = visibleLineAt(t);
  if (!ln || !ctx2d) return null;
  const key = `${tbEpoch}|${ln.index}|${Math.round(t * 100)}`;
  if (tbCache.key === key) return tbCache.val;
  const val = layoutTextBlock(ln, t);
  tbCache = { key, val };
  return val;
}

export function layoutTextBlock(ln, t) {
  const style = styleForLine(state.flow, ln);
  const d = canvasDims(state.flow);
  const scale = styleScale(d);
  let box = null;
  for (const card of lineCards(ln, style)) {
    if (t < card.start - 0.5 || t > card.end + 0.5) continue;
    for (const it of layoutCard(ctx2d, card, style, d, scale)) {
      const r = { x: it.x, y: it.y - it.h / 2, w: it.w, h: it.h };
      if (!box) box = r;
      else {
        const x2 = Math.max(box.x + box.w, r.x + r.w);
        const y2 = Math.max(box.y + box.h, r.y + r.h);
        box.x = Math.min(box.x, r.x); box.y = Math.min(box.y, r.y);
        box.w = x2 - box.x; box.h = y2 - box.y;
      }
    }
  }
  if (!box) return null;
  const pad = d.w / 160;
  const over = (state.flow.characters || {})[ln.speaker] || {};
  return { rect: { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 },
    ownedBy: Object.keys(over).length ? ln.speaker : null,
    speaker: ln.speaker };
}

export function boxMouseDown(e, p) {
  if (!state.showBox) {
    // Guide down (an element is selected): clicking the words returns to them.
    if (e.button !== 0) return false;
    const tb = textBlockAt(state.playT);
    if (!tb) return false;
    const r = tb.rect;
    if (p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return false;
    e.preventDefault();
    select(tb.ownedBy ? 'character' : 'default', tb.ownedBy);
    return true;
  }
  // An edge beats the body: the grab band sits inside the box.
  const edge = e.button === 0 ? boxEdgeAt(p) : null;
  if (edge) { startBoxResize(e, edge); return true; }
  const { b, px } = editedBox();

  // The amber governing box is checked before the move so it stays reachable.
  const gov = governingBox(state.playT);
  if (e.button === 0 && gov && !sameBox(gov.box, b)) {
    const g = { x: gov.box.x * p.d.w, y: gov.box.y * p.d.h,
      w: gov.box.w * p.d.w, h: gov.box.h * p.d.h };
    const inGov = p.x >= g.x && p.x <= g.x + g.w && p.y >= g.y && p.y <= g.y + g.h;
    const inEdited = p.x >= px.x && p.x <= px.x + px.w && p.y >= px.y && p.y <= px.y + px.h;
    if (inGov && !inEdited) {
      e.preventDefault();
      select(gov.ownedBy ? 'character' : 'default', gov.ownedBy);
      return true;
    }
  }
  const inside = p.x >= px.x && p.x <= px.x + px.w && p.y >= px.y && p.y <= px.y + px.h;
  if (!inside) return false;
  e.preventDefault();
  const target = boxTarget();
  const x0 = p.x - px.x;
  const y0 = p.y - px.y;
  els.stage.classList.add('vf-moving');

  const move = (ev) => {
    const q = canvasPoint(ev);
    const nx = clamp(q.x - x0, 0, q.d.w - px.w);
    const ny = clamp(q.y - y0, 0, q.d.h - px.h);
    target.set({ ...b, x: nx / q.d.w, y: ny / q.d.h });
    draw(state.playT);
  };
  const up = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', up);
    els.stage.classList.remove('vf-moving');
    markDirty();
    renderProps();
    renderCharacters();
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', up);
  return true;
}

export function visibleLineAt(t) {
  return linesForRange().find((l) => t >= l.start - 0.5 && t <= l.end + 0.5) || null;
}

export const sameBox = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

// The box governing the visible line, which may not be the box being edited.
export function governingBox(t) {
  const ln = visibleLineAt(t);
  if (!ln) return null;
  const st = styleForLine(state.flow, ln);
  const over = (state.flow.characters || {})[ln.speaker] || {};
  return { box: st.box || FALLBACK_BOX, ownedBy: over.box ? ln.speaker : null };
}

export function boxLabel(text, x, y, d, colour) {
  ctx2d.font = `600 ${Math.max(12, Math.round(d.h / 48))}px "Segoe UI", system-ui, sans-serif`;
  ctx2d.textAlign = 'left';
  ctx2d.textBaseline = 'bottom';
  ctx2d.fillStyle = colour;
  ctx2d.fillText(text, x + 4, Math.max(d.h / 40, y - 4));
}

export function drawBoxGuide() {
  if (!ctx2d) return;
  const { b, px } = editedBox();
  const d = canvasDims(state.flow);
  ctx2d.save();
  ctx2d.setLineDash([10, 8]);
  ctx2d.lineWidth = 2;
  ctx2d.strokeStyle = 'rgba(214, 40, 57, 0.75)';
  ctx2d.strokeRect(px.x, px.y, px.w, px.h);
  // Solid grips on all four edges, plus corner ticks.
  ctx2d.setLineDash([]);
  const grip = Math.max(3, d.w / 480);
  const gh = Math.min(px.h * 0.4, d.h * 0.16);
  const gw = Math.min(px.w * 0.4, d.w * 0.16);
  const mx = px.x + px.w / 2;
  const my = px.y + px.h / 2;
  ctx2d.fillStyle = 'rgba(214, 40, 57, 0.9)';
  for (const x of [px.x, px.x + px.w]) ctx2d.fillRect(x - grip / 2, my - gh / 2, grip, gh);
  for (const y of [px.y, px.y + px.h]) ctx2d.fillRect(mx - gw / 2, y - grip / 2, gw, grip);
  const tick = Math.min(gw, gh) * 0.35;
  for (const [cx, sx] of [[px.x, 1], [px.x + px.w, -1]]) {
    for (const [cy, sy] of [[px.y, 1], [px.y + px.h, -1]]) {
      ctx2d.fillRect(cx + (sx > 0 ? 0 : -tick), cy - grip / 2, tick, grip);
      ctx2d.fillRect(cx - grip / 2, cy + (sy > 0 ? 0 : -tick), grip, tick);
    }
  }
  boxLabel(boxTarget().label, px.x, px.y, d, 'rgba(214, 40, 57, 0.95)');

  // When the visible text is governed by another box (a speaker's override), draw
  // that one too, named and clickable, or a resize would seem to do nothing.
  const gov = governingBox(state.playT);
  if (gov && !sameBox(gov.box, b)) {
    const g = { x: gov.box.x * d.w, y: gov.box.y * d.h, w: gov.box.w * d.w, h: gov.box.h * d.h };
    ctx2d.setLineDash([4, 6]);
    ctx2d.lineWidth = 2;
    ctx2d.strokeStyle = 'rgba(224, 161, 63, 0.85)';   // amber: not the edited one
    ctx2d.strokeRect(g.x, g.y, g.w, g.h);
    boxLabel(`${gov.ownedBy ? charName(gov.ownedBy) : 'Default style'} - governs this line, click to edit`,
      g.x, g.y + g.h + (d.h / 22), d, 'rgba(224, 161, 63, 0.95)');
  }
  ctx2d.restore();
}

// The line's Independent tick. Ticking copies the box the line is laid out in onto
// the line, so nothing moves; unticking drops it and the line rejoins its style.
export function syncIndependent() {
  const k = lineBoxKey();
  els.independent.disabled = !k;
  els.independent.checked = lineIsIndependent();
  els.independent.parentElement.title = k
    ? 'Give this one line its own caption position, leaving every other line alone'
    : 'No line is on screen at the playhead';
}

// The Position fields, which follow the line at the playhead when it has its own box.
export function syncBoxFields() {
  const b = boxTarget().get() || FALLBACK_BOX;
  els.props.querySelectorAll('[data-k^="box."]').forEach((input) => {
    const v = String(Math.round(b[input.dataset.k.slice(4)] * 100));
    if (input !== document.activeElement && input.value !== v) input.value = v;
  });
}

// Run once, by editor.js.
export function startBoxes() {
  els.independent.addEventListener('change', () => {
    const k = lineBoxKey();
    if (!k) return;
    if (els.independent.checked) {
      const ln = visibleLineAt(state.playT);
      state.flow.lineBoxes[k] = { ...(styleForLine(state.flow, ln).box || FALLBACK_BOX) };
    } else {
      delete state.flow.lineBoxes[k];
    }
    markDirty();
    renderProps();
    draw(state.playT);
  });
}
