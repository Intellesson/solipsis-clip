// Typing in the picture: a field lies over the letters, its own letters unseen, so
// the caret and the selection are where the drawn ones are. Beside it, which side of
// the box stays where it is as the wording grows (data.hold; the middle without one).

import { ed, changed, checkpoint, onChange, select, settle } from '/js/editor.js';
import { compTime, insideOf, isAnimated, valueAt } from '/js/model.js';
import { matrixOf, sizeOf } from '/js/render.js';
import { clipTime, el } from '/js/controls.js';
import { outOf, view, within } from '/js/stage.js';
import { snapFrame } from '/js/time.js';

export const HOLDS = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']];
const SIDE = { left: 0, center: 0.5, right: 1 };
const titleOf = (c) => !!(c?.comp && c.ext?.title);
const shift = (c, k, d) => { const r = (n) => Math.round((n + d) * 100) / 100; if (Math.abs(d) > 0.004) c[k] = isAnimated(c[k]) ? { k: c[k].k.map(([t, v, ...e]) => [t, r(v), ...e]) } : r(c[k]); };
// Changes what sizes a text (fn), its box staying by the side it is held by: the
// middle grows all ways, a side grows away from it and down.
export function holding(clip, fn) {
  const side = SIDE[clip.data.hold] ?? 0.5;
  if (side === 0.5 || !ed.project.tracks.some((t) => t.clips.includes(clip)) || titleOf(inTitle())) { fn(); return; }
  const at = () => { const [w] = sizeOf(ed.project, clip, clipTime(clip)); return outOf(clip, w * side, 0); }, a = at();
  fn();
  const b = at(), [x, y] = within(clip, a.x - b.x, a.y - b.y);
  shift(clip, 'x', x); shift(clip, 'y', y);
}
// A title keeps its own shape (titles/layout.js): the one that is open, if any.
const inTitle = () => { let p = ed.whole, c = null; for (const id of ed.inside) { c = p.tracks.flatMap((t) => t.clips).find((x) => x.id === id); if (!c?.comp) return null; p = c.comp; } return c; };

// Where a clip is, and when: on the picture, or in the title it is a part of.
function place(clip, title) {
  let p = ed.project, t = snapFrame(ed.t, p.rate), m = new DOMMatrix();
  if (title) { m = matrixOf(p, title, t - title.at); const s = compTime(title, t); p = insideOf(p, title); t = s; }
  return { m: m.multiply(matrixOf(p, clip, t - clip.at)), time: t - clip.at, live: t >= clip.at && t < clip.at + clip.length };
}
// The text of a title that is under a point.
export function textIn(title, x, y, measure) {
  for (const track of title.comp.tracks) for (const c of track.clips) {
    if (c.kind !== 'text' || track.hidden) continue;
    const { m, time, live } = place(c, title), q = measure(c.data, time), at = new DOMPoint(x, y).matrixTransform(m.inverse());
    if (live && at.x >= 0 && at.y >= 0 && at.x <= q.w && at.y <= q.h) return c;
  }
  return null;
}

let now = null;
export const typingIn = (clip) => now?.clip === clip;
export const endTyping = () => now?.end();
const LINES = { left: 'M2 1.5v13M4.5 4.5h9v7h-9z', center: 'M8 1.5v3M8 11.5v3M2.5 4.5h11v7h-11z', right: 'M14 1.5v13M2.5 4.5h9v7h-9z' };

export function typeIn(clip, measure, title = null) {
  now?.end();
  const stage = document.getElementById('stage'), layer = el('div', 'tx-edit on-stage'), field = el('textarea', 'tx-field'), bar = el('div', 'tx-hold on-stage');
  const id = clip.id, home = title?.id;
  const find = () => { const all = (title ? ed.project.tracks.flatMap((t) => t.clips).find((c) => c.id === home)?.comp : ed.project)?.tracks || []; return all.flatMap((t) => t.clips).find((c) => c.id === id); };
  const held = !title && !titleOf(inTitle());
  field.value = valueAt(clip.data.text, 0); field.spellcheck = false; field.setAttribute('aria-label', 'Text');
  layer.append(field); stage.append(layer);
  for (const [k, label] of held ? HOLDS : []) {
    const b = el('button'); b.type = 'button'; b.dataset.hold = k; b.title = `Box Alignment: ${label}`; b.setAttribute('aria-label', b.title);
    b.innerHTML = `<svg viewBox="0 0 16 16"><path d="${LINES[k]}"/></svg>`;
    b.addEventListener('pointerdown', (e) => e.preventDefault());   // the typing goes on
    b.addEventListener('click', () => { const c = find(); if (!c || (c.data.hold || 'center') === k) return; checkpoint('Box Alignment'); c.data.hold = k; changed('doc'); });
    bar.append(b);
  }
  if (held) stage.append(bar);
  const draw = () => {
    const c = find();
    if (!c) return;
    now.clip = c; title &&= ed.project.tracks.flatMap((t) => t.clips).find((x) => x.id === home);
    const { m, time } = place(c, title), q = measure(c.data, time), v = view(), size = q.v('size');
    // The size it is seen at is the field's own, so the caret is as thin as any.
    const k = (Math.hypot(m.a, m.b) * v.zoom) || 1, room = size * k, n = (x) => `${x}px`, S = field.style, align = q.v('align');
    layer.style.transform = `matrix(${[m.a, m.b, m.c, m.d].map((x) => (x * v.zoom) / k)},${v.x + m.e * v.zoom},${v.y + m.f * v.zoom})`;
    const high = (q.h - q.pad * 2) - q.step * (q.lines.length - 1), text = String(valueAt(c.data.text, 0));
    Object.assign(S, { left: n(q.pad * k - room), top: n((q.pad - (q.step - high) / 2) * k), width: n((q.w - q.pad * 2) * k + room * 2), height: n(q.step * q.lines.length * k), padding: `0 ${room}px`, lineHeight: n(q.step * k), textAlign: align, caretColor: q.v('color'),
      font: '', fontFamily: `"${String(q.v('font')).replace(/"/g, '')}", "Segoe UI", sans-serif`, fontSize: n(room), fontWeight: q.v('weight'), fontStyle: q.v('italic') ? 'italic' : 'normal', letterSpacing: n(q.v('tracking') * k) });
    S.lineHeight = n(q.step * k);
    if (field.value !== text) field.value = text;
    field.scrollLeft = field.scrollTop = 0;
    if (!held) return;
    for (const b of bar.children) b.classList.toggle('on', b.dataset.hold === (c.data.hold || 'center'));
    const pts = [[0, 0], [q.w, 0], [q.w, q.h], [0, q.h]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m)).map((p) => [v.x + p.x * v.zoom, v.y + p.y * v.zoom]), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const w = bar.offsetWidth, h = bar.offsetHeight, GAP = 12, l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys), fit = (x, far, len) => Math.max(6, Math.min(far - len - 6, x));
    const beside = fit((t + b) / 2 - h / 2, v.H, h), [x, y] = r + GAP + w <= v.W ? [r + GAP, beside] : l - GAP - w >= 0 ? [l - GAP - w, beside] : t - GAP - h >= 0 ? [fit((l + r) / 2 - w / 2, v.W, w), t - GAP - h] : [fit((l + r) / 2 - w / 2, v.W, w), fit(b + GAP, v.H, h)];
    bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  const sized = new ResizeObserver(() => draw());
  const end = () => {
    if (!now || now.field !== field) return;
    now = null; off(); sized.disconnect(); settle(); layer.remove(); bar.remove(); changed('style');
  };
  const inside = ed.inside.join();
  const off = onChange((k) => {
    const c = find();
    if (!c || ed.playing || k.has('open') || ed.inside.join() !== inside || !ed.sel.has(title ? home : id) || !place(c, title).live) end(); else draw();
  });
  now = { clip, field, end };
  field.addEventListener('input', () => {
    const c = find(); if (!c) return;
    checkpoint('Edit Text', `type-${id}`);
    const put = () => { c.data.text = field.value; };
    if (held) holding(c, put); else put();
    changed('doc');
  });
  field.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.stopPropagation(); end(); } });
  field.addEventListener('blur', () => { if (document.hasFocus()) end(); });
  if (!ed.sel.has(title ? home : id) || ed.sel.size > 1) select([title ? home : id]);
  settle(); draw(); sized.observe(stage); field.focus({ preventScroll: true }); field.select(); changed('style');
}
