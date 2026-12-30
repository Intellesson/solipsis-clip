// Handwriting: the effect that writes a clip's picture, and the tool that marks
// where its strokes begin and end. The sums are in strokes.js.

import { ed, changed, checkpoint, selectedClips, select } from '/js/editor.js';
import { trackOf, endOf } from '/js/model.js';
import { secs } from '/js/time.js';
import { addEffect } from '/js/apply.js';
import { chooseTool } from '/js/toolbar.js';
import { inClip, outOf, toScreen } from '/js/stage.js';


import { findStrokes, strokeBetween, schedule, penAt, moments } from './strokes.js';

const MOST = 1000;   // worked out at this size at most
const known = new Map();
const keep = (key, make) => { if (known.has(key)) { const v = known.get(key); known.delete(key); known.set(key, v); return v; } const v = make(); known.set(key, v); if (known.size > 12) known.delete(known.keys().next().value); return v; };
const inkKey = (clip, full, edge, k) => `${clip.kind}|${clip.media || ''}|${JSON.stringify(clip.data)}|${JSON.stringify(clip.masks)}|${full}|${edge / k}`;
// The ink of a picture: { ink, w, h, s }, s being its pixels against the picture's own.
const last = new Map();   // clip id -> the ink it was last drawn with, for the tool
function inkOf(picture, clip, full, edge, scale) {
  const got = keep(inkKey(clip, full.join(), edge, scale), () => {
    const W = full[0] + (edge / scale) * 2, H = full[1] + (edge / scale) * 2, s = Math.min(1, MOST / Math.max(W, H)), w = Math.max(3, Math.round(W * s)), h = Math.max(3, Math.round(H * s)), c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(picture, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, ink = new Uint8Array(w * h); let solid = 0;
    for (let i = 0; i < ink.length; i++) if (d[i * 4 + 3] > 110) { ink[i] = 1; solid++; }
    // A picture with no see-through parts (a scan): the dark is the ink.
    if (solid > w * h * 0.92) { let m = 0; for (let i = 0; i < ink.length; i++) m += d[i * 4 + 1]; m /= ink.length; for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4 + 1] < m * 0.72 ? 1 : 0; }
    return { ink, w, h, s, room: edge / scale };
  });
  last.set(clip.id, got);
  return got;
}
const autoOf = (i) => (i.auto ||= findStrokes(i.ink, i.w, i.h));
// Strokes are kept in the clip's own pixels.
const mine = (i, list) => (Array.isArray(list) ? list.map((s) => s.map(([x, y]) => [(x + i.room) * i.s, (y + i.room) * i.s])) : autoOf(i));
const theirs = (i, s) => s.map(([x, y]) => [Math.round((x / i.s - i.room) * 10) / 10, Math.round((y / i.s - i.room) * 10) / 10]);
const EASE = { even: (u) => u, ease: (u) => u * u * (3 - 2 * u) };
const doneAt = (p, time) => Math.max(0, Math.min(1, p.timing === 'keys' ? p.written / 100 : p.length > 0 ? EASE[p.pace === 'ease' ? 'ease' : 'even']((secs(time) - p.start) / p.length < 0 ? 0 : Math.min(1, (secs(time) - p.start) / p.length)) : 1));

const PENS = {
  pencil: (g, c) => { g.fillStyle = c; g.fillRect(-7, -120, 14, 96); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(2, -120, 5, 96); g.fillStyle = '#e8c79a'; g.beginPath(); g.moveTo(-7, -24); g.lineTo(0, 0); g.lineTo(7, -24); g.fill(); g.fillStyle = '#333'; g.beginPath(); g.moveTo(-2.3, -8); g.lineTo(0, 0); g.lineTo(2.3, -8); g.fill(); g.fillStyle = '#c9ccd3'; g.fillRect(-7, -128, 14, 9); g.fillStyle = '#e58a92'; g.beginPath(); g.roundRect(-7, -140, 14, 13, [5, 5, 0, 0]); g.fill(); },
  pen: (g, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(-7, -140, 14, 112, [6, 6, 0, 0]); g.fill(); g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(-4, -132, 2.5, 100); g.fillStyle = '#d9dce3'; g.beginPath(); g.moveTo(-7, -28); g.lineTo(-1.5, -4); g.lineTo(1.5, -4); g.lineTo(7, -28); g.fill(); g.fillStyle = '#444'; g.fillRect(-1, -5, 2, 5); g.fillStyle = '#d9dce3'; g.fillRect(8, -136, 2.5, 44); },
  marker: (g, c) => { g.fillStyle = '#f2f3f6'; g.beginPath(); g.roundRect(-11, -140, 22, 104, [5, 5, 0, 0]); g.fill(); g.fillStyle = c; g.fillRect(-11, -70, 22, 34); g.fillRect(-11, -140, 22, 10); g.beginPath(); g.moveTo(-8, -36); g.lineTo(-5, -10); g.lineTo(5, -10); g.lineTo(8, -36); g.fill(); g.beginPath(); g.moveTo(-5, -10); g.lineTo(-3, 0); g.lineTo(4, -4); g.lineTo(5, -10); g.fill(); },
  brush: (g, c) => { g.fillStyle = '#7b4a2b'; g.beginPath(); g.moveTo(-3, -150); g.lineTo(3, -150); g.lineTo(6, -52); g.lineTo(-6, -52); g.fill(); g.fillStyle = '#cfd3da'; g.fillRect(-7, -54, 14, 20); g.fillStyle = c; g.beginPath(); g.moveTo(-7, -35); g.bezierCurveTo(-12, -16, -2, -8, 0, 0); g.bezierCurveTo(4, -9, 12, -16, 7, -35); g.fill(); },
};
export function activate(api) {
  api.effects.add({
    kind: 'handwriting', name: 'Handwriting', category: 'Animation',
    needs: (c) => (['video', 'solid', 'gradient', 'adjustment', 'null'].includes(c.kind) ? 'text, a drawing or a still picture' : ''),
    params: {
      timing: { label: 'Timing', type: 'choice', value: 'time', moves: false, options: [['time', 'Over a Time'], ['keys', 'By Keyframes']] },
      start: { label: 'Starts After', unit: 's', min: 0, max: 60, step: 0.1, value: 0, moves: false, when: (p) => p.timing !== 'keys' }, length: { label: 'Takes', unit: 's', min: 0.1, max: 60, step: 0.1, value: 3, moves: false, when: (p) => p.timing !== 'keys' },
      pace: { label: 'Pace', type: 'choice', value: 'even', moves: false, options: [['even', 'Even'], ['ease', 'Slow at the Ends']], when: (p) => p.timing !== 'keys' },
      written: { label: 'Written', unit: '%', min: 0, max: 100, step: 0.5, value: 100, when: (p) => p.timing === 'keys' },
      lift: { label: 'Pause Between Strokes', unit: '%', min: 0, max: 300, value: 40, moves: false },
      pen: { label: 'Pen', type: 'choice', value: 'none', moves: false, options: [['none', 'None'], ['pencil', 'Pencil'], ['pen', 'Pen'], ['marker', 'Marker'], ['brush', 'Brush']] },
      penColor: { label: 'Pen Colour', type: 'color', value: '#2b6cf0', moves: false, when: (p) => p.pen !== 'none' }, penSize: { label: 'Pen Size', unit: '%', min: 20, max: 500, value: 100, when: (p) => p.pen !== 'none' },
      strokes: { label: 'Strokes', type: 'check', value: null, hidden: true, moves: false },
    },
    spread: (p) => (p.pen !== 'none' ? 1.7 * p.penSize : 0),
    canvas(picture, { params: p, clip, time, full, scale, edge }) {
      const i = inkOf(picture, clip, full, edge, scale), key = `${JSON.stringify(p.strokes)}|${p.lift}`;
      if (i.key !== key) { i.key = key; i.plan = schedule(mine(i, p.strokes), p.lift / 100); i.when = moments(i.ink, i.w, i.h, i.plan); }
      const u = doneAt(p, time), W = picture.width, H = picture.height, out = new OffscreenCanvas(W, H), g = out.getContext('2d'); g.drawImage(picture, 0, 0);
      if (u < 1) {
        const m = new OffscreenCanvas(i.w, i.h), x = m.getContext('2d', { willReadFrequently: true }), d = x.createImageData(i.w, i.h), soft = 2.5 / Math.max(20, i.plan.reduce((s, q) => s + q.len, 0)), v = u <= 0 ? -1 : u;
        for (let n = 0; n < i.when.length; n++) { const a = (v - i.when[n]) / soft + 0.5; d.data[n * 4 + 3] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255; }
        x.putImageData(d, 0, 0); g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, W, H); g.globalCompositeOperation = 'source-over';
      }
      if (PENS[p.pen] && u > 0 && u < 1) { const q = penAt(i.plan, u), s = scale * (p.penSize / 100); g.save(); g.translate((q.x / i.w) * W, (q.y / i.h) * H - (q.down ? 0 : 6 * s)); g.rotate(0.62); g.scale(s, s); PENS[p.pen](g, p.penColor); g.restore(); }
      return out;
    },
  });

  // ---------- the tool ----------
  const one = () => selectedClips().find((c) => trackOf(ed.project, c)?.kind === 'picture' && ed.t >= c.at && ed.t < endOf(c)), effectOf = (c) => c?.effects.find((e) => e.kind === 'handwriting');
  let mark = null;
  const here = (c, e) => { const p = inClip(c, e.x, e.y); return [p.x, p.y]; };
  const strokesOf = (c) => { const i = last.get(c.id), e = effectOf(c); return !i || !e ? [] : Array.isArray(e.params.strokes) ? e.params.strokes : autoOf(i).map((s) => theirs(i, s)); };
  const under = (c, e) => { const [x, y] = here(c, e), m = outOf(c, 0, 0), n = outOf(c, 10, 0), near = 90 / Math.max(0.01, Math.hypot(toScreen(n.x, n.y)[0] - toScreen(m.x, m.y)[0], toScreen(n.x, n.y)[1] - toScreen(m.x, m.y)[1])); let best = -1, d = near; strokesOf(c).forEach((s, i) => { for (const p of s) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < d) { d = q; best = i; } } }); return best; };
  const write = (c, label, list) => { checkpoint(label); effectOf(c).params.strokes = list; changed('doc'); };
  api.tools.add({
    id: 'handwriting', name: 'Handwriting', order: 32, cursor: 'crosshair', description: 'Drag from where a stroke begins to where it ends. Shift draws the stroke by hand. Alt-click takes one out, Ctrl-click writes it last, double-click turns it round.',
    icon: '<path d="M4 18c3-7 5-10 6.500-9s-3 7-1 7.500 4-6 5.500-5.500-1.500 4.500 0 5 3-1.500 4-3"/><path d="M15 7l5-5 2 2-5 5-2.500.5z"/>',
    stage: {
      down(e) {
        const c = one() || e.clip(); if (!c) return; if (!ed.sel.has(c.id)) select([c.id]);
        if (!effectOf(c)) { addEffect('handwriting', [c]); return; }
        const n = under(c, e), list = strokesOf(c);
        if (e.alt || e.ctrl) { if (n >= 0) write(c, e.alt ? 'Delete Stroke' : 'Reorder Strokes', e.alt ? list.filter((_s, i) => i !== n) : [...list.filter((_s, i) => i !== n), list[n]]); return; }
        mark = { c, from: here(c, e), to: here(c, e), free: e.shift ? [here(c, e)] : null };
      },
      move(e) { if (!mark) return; mark.to = here(mark.c, e); mark.free?.push(mark.to); },
      up() {
        const m = mark, i = m && last.get(m.c.id); mark = null; if (!i || Math.hypot(m.to[0] - m.from[0], m.to[1] - m.from[1]) < 3) return;
        const s = m.free || theirs(i, strokeBetween(i.ink, i.w, i.h, ...[m.from, m.to].map(([x, y]) => [(x + i.room) * i.s, (y + i.room) * i.s]))), had = effectOf(m.c).params.strokes;
        write(m.c, 'Stroke', [...(Array.isArray(had) ? had : []), s]);
      },
      double(e) { const c = one(), n = c && effectOf(c) ? under(c, e) : -1; if (n >= 0) write(c, 'Turn Stroke Round', strokesOf(c).map((s, i) => (i === n ? s.toReversed() : s))); },
    },
    draw(g) {
      const c = one(); if (!c || !effectOf(c)) return; const at = (p) => { const o = outOf(c, p[0], p[1]); return toScreen(o.x, o.y); }, line = (s, col, dash = []) => { for (const [k, w] of [['rgba(0,0,0,0.65)', 4], [col, 1.8]]) { g.strokeStyle = k; g.lineWidth = w; g.setLineDash(k === col ? dash : []); g.beginPath(); s.forEach((p, i) => { const [x, y] = at(p); g[i ? 'lineTo' : 'moveTo'](x, y); }); g.stroke(); } g.setLineDash([]); };
      const list = strokesOf(c); g.lineJoin = g.lineCap = 'round'; g.font = '600 11px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      list.forEach((s, i) => { const col = `hsl(${(i * 67) % 360} 90% 65%)`; line(s, col); const a = at(s.at(-1)), b = at(s[Math.max(0, s.length - 3)]), t = Math.atan2(a[1] - b[1], a[0] - b[0]); g.fillStyle = col; g.beginPath(); g.moveTo(a[0] + Math.cos(t) * 7, a[1] + Math.sin(t) * 7); g.lineTo(a[0] + Math.cos(t + 2.5) * 7, a[1] + Math.sin(t + 2.5) * 7); g.lineTo(a[0] + Math.cos(t - 2.5) * 7, a[1] + Math.sin(t - 2.5) * 7); g.fill(); });
      list.forEach((s, i) => { const [x, y] = at(s[0]); g.fillStyle = `hsl(${(i * 67) % 360} 90% 65%)`; g.strokeStyle = '#000'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#000'; g.fillText(String(i + 1), x, y + 0.5); });
      if (mark) line(mark.free || [mark.from, mark.to], '#fff', [4, 4]);
    },
  });
  const with_ = () => selectedClips().filter(effectOf), some = () => with_().length > 0, menu = 'Clip/Hand&writing', add = (id, label, fn, o = {}) => api.commands.add(`handwriting.${id}`, fn, { label, menu, ...o });
  add('write', '&Write On', () => { addEffect('handwriting', selectedClips().filter((c) => trackOf(ed.project, c)?.kind === 'picture' && !effectOf(c))); }, { enabled: () => selectedClips().some((c) => trackOf(ed.project, c)?.kind === 'picture' && !effectOf(c)) });
  add('mark', '&Mark Strokes', () => chooseTool('handwriting'), { enabled: some });
  add('auto', '&Find Strokes Automatically', () => { checkpoint('Find Strokes'); for (const c of with_()) effectOf(c).params.strokes = null; changed('doc'); }, { enabled: some });
  add('fit', 'Take the &Whole Clip', () => { checkpoint('Handwriting Time'); for (const c of with_()) { const p = effectOf(c).params; p.timing = 'time'; p.length = Math.round(secs(c.length) * 0.75 * 10) / 10; } changed('doc'); }, { enabled: some });
  for (const [c, t] of [['write', '&Write On'], ['mark', '&Mark Strokes'], ['auto', '&Find Strokes Automatically']]) api.menus.add({ path: 'E&xtensions/&Handwriting', label: t, command: `handwriting.${c}` });

}
