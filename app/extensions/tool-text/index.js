// Text: the kind of clip, the tool that makes it, and its settings.

import { ed, changed, selectedClips } from '/js/editor.js';
import { trackOf, valueAt } from '/js/model.js';
import { control } from '/js/controls.js';
import { addMade } from '/js/apply.js';
import { chooseTool } from '/js/toolbar.js';
import { textLooks } from '/js/registry.js';
import { endTyping, holding, HOLDS, textIn, typeIn, typingIn } from './edit.js';

const FONTS = ['Segoe UI', 'Arial', 'Arial Black', 'Bahnschrift', 'Book Antiqua', 'Calibri', 'Cambria', 'Candara', 'Century Gothic', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Franklin Gothic Medium', 'Gabriola', 'Garamond', 'Georgia', 'Impact', 'Ink Free', 'Lucida Sans Unicode', 'Palatino Linotype', 'Segoe Print', 'Segoe Script', 'Sitka Text', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'DejaVu Sans', 'DejaVu Serif', 'Liberation Sans', 'Liberation Serif', 'Noto Sans', 'Noto Serif', 'Ubuntu'];
const pen = new OffscreenCanvas(1, 1).getContext('2d');
const here = (f) => ['monospace', 'serif'].some((base) => { pen.font = `40px ${base}`; const w = pen.measureText('mmMWiIl10').width; pen.font = `40px "${f}", ${base}`; return pen.measureText('mmMWiIl10').width !== w; });
export const fontsHere = () => FONTS.filter(here);
const defaults = { text: 'Text', font: 'Segoe UI', size: 120, weight: '600', italic: false, color: '#ffffff', align: 'center', leading: 120, tracking: 0, stroke: '#000000', strokeWidth: 0, box: false, boxColor: '#000000', boxOpacity: 60, boxPad: 24, hold: 'center' };
function set(ctx, d, t) { const v = (k) => valueAt(d[k] ?? defaults[k], t); ctx.font = `${v('italic') ? 'italic ' : ''}${v('weight')} ${Math.max(1, v('size'))}px "${String(v('font')).replace(/"/g, '')}", "Segoe UI", sans-serif`; ctx.letterSpacing = `${v('tracking')}px`; return v; }
export function measure(d, t) {
  const v = set(pen, d, t), lines = String(v('text')).split('\n'), size = v('size'), step = (size * v('leading')) / 100, m = pen.measureText('Hg'), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
  const pad = v('strokeWidth') / 2 + (v('box') ? v('boxPad') : size * 0.05);
  return { v, lines, step, up, pad, w: Math.ceil(Math.max(size * 0.2, ...lines.map((l) => pen.measureText(l).width)) + pad * 2), h: Math.ceil(up + down + step * (lines.length - 1) + pad * 2) };
}
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
// Every letter where it stands: { ch, x, y, w, line, word, letter } (x its left, y its baseline).
const cells = (m) => {
  const out = [], { v } = m, align = v('align'); let word = -1, letter = 0;
  m.lines.forEach((l, line) => {
    const full = pen.measureText(l).width, x0 = align === 'left' ? m.pad : align === 'right' ? m.w - m.pad - full : m.w / 2 - full / 2, y = m.pad + m.up + line * m.step; let gap = true;
    for (const { segment: ch, index } of letters.segment(l)) { const blank = !ch.trim(), x = pen.measureText(l.slice(0, index)).width; if (!blank && gap) word++; gap = blank; if (!blank) out.push({ ch, x: x0 + x, y, w: pen.measureText(l.slice(0, index + ch.length)).width - x, line, word, letter: letter++ }); }
  });
  return out;
};
const looksOf = (clip, t, m) => { let list = null, all = null; for (const l of textLooks.values()) { list ||= cells(m); const s = l.state(clip, t, list, m); if (s) (all ||= []).push(s); } return all && { list, all }; };
const unders = (ctx, clip, t, m, list) => { for (const l of textLooks.values()) if (l.under) l.under(ctx, clip, t, list, m); };
function drawLetters(ctx, d, t, m, { list, all }) {
  const { v } = m, line = v('strokeWidth'); ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
  list.forEach((c, i) => {
    ctx.save(); let ch = c.ch, color = v('color'), blur = 0;
    for (const states of all) { const s = states[i]; if (!s) continue; const cx = s.cx ?? c.x + c.w / 2, cy = s.cy ?? c.y - m.up * 0.36; ctx.globalAlpha *= Math.max(0, Math.min(1, s.alpha ?? 1)); ctx.translate(cx + (s.x || 0), cy + (s.y || 0)); ctx.rotate(((s.rot || 0) * Math.PI) / 180); ctx.scale((s.scale ?? 1) * (s.sx ?? 1), (s.scale ?? 1) * (s.sy ?? 1)); ctx.translate(-cx, -cy); color = s.color || color; ch = s.char || ch; blur = Math.max(blur, s.blur || 0); }
    if (ctx.globalAlpha > 0.003) { if (blur > 0.2) ctx.filter = `blur(${blur}px)`; const x = ch === c.ch ? c.x : c.x + (c.w - ctx.measureText(ch).width) / 2; if (line > 0) { ctx.strokeStyle = v('stroke'); ctx.lineWidth = line; ctx.strokeText(ch, x, c.y); } ctx.fillStyle = color; ctx.fillText(ch, x, c.y); }
    ctx.restore();
  });
}
export function activate(api) {
  api.css('tool-text.css');
  api.onDispose(endTyping);
  api.clips.add({
    kind: 'text', name: 'Text', defaults, solid: true,
    spread: (clip, t) => Math.max(0, ...textLooks.values().map((l) => l.spread?.(clip, t) || 0)),
    // Typed in where it is; a title is given with a point in it.
    edit(clip, { x, y } = {}) { const c = clip.comp ? textIn(clip, x, y, measure) : clip; if (c) typeIn(c, measure, clip.comp ? clip : null); return !!c; },
    size(clip, t) { const m = measure(clip.data, t); return [m.w, m.h]; },
    draw(ctx, clip, t) {
      const m = measure(clip.data, t), { v } = m, align = v('align'), x = align === 'left' ? m.pad : align === 'right' ? m.w - m.pad : m.w / 2;
      if (v('box')) { ctx.save(); ctx.globalAlpha = v('boxOpacity') / 100; ctx.fillStyle = v('boxColor'); ctx.fillRect(0, 0, m.w, m.h); ctx.restore(); }
      set(ctx, clip.data, t);
      ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
      const looks = typingIn(clip) ? null : looksOf(clip, t, m);   // plain while it is typed in, so the caret is by its letters set(ctx, clip.data, t);
      if (looks) { unders(ctx, clip, t, m, looks.list); set(ctx, clip.data, t); drawLetters(ctx, clip.data, t, m, looks); return; }
      m.lines.forEach((l, i) => { const y = m.pad + m.up + i * m.step; if (v('strokeWidth') > 0) { ctx.strokeStyle = v('stroke'); ctx.lineWidth = v('strokeWidth'); ctx.strokeText(l, x, y); } ctx.fillStyle = v('color'); ctx.fillText(l, x, y); });
    },
  });
  // A press takes the focus away just after it is heard, so the typing begins once it has.
  const soon = (c) => requestAnimationFrame(() => { if (trackOf(ed.project, c)) typeIn(c, measure); });
  const add = (more = {}) => { const c = addMade('text', { size: Math.round(ed.project.size[1] / 9) }, more); soon(c); return c; };
  api.commands.add('clip.new-text', () => add(), { label: '&Text', menu: 'Clip/&New' });
  api.commands.add('tool.text', () => chooseTool('text'), { label: 'Text Tool', menu: 'Edit', accelerator: 'CmdOrCtrl+T', separator: true });
  api.tools.add({
    id: 'text', name: 'Text', shortcut: '', description: 'Click in the preview to add text (Ctrl+T).', order: 30, cursor: 'text', icon: '<path d="M5 7V4.5h14V7M12 4.5v15M9 19.5h6"/>',
    stage: { down(e) { const c = e.clip(); if (c?.kind === 'text') { soon(c); } else add({ x: Math.round(e.x - ed.project.size[0] / 2), y: Math.round(e.y - ed.project.size[1] / 2) }); chooseTool('selection'); } },
  });
  let rows = [];
  // What changes the size of the box goes through here, so the side it is held by stays.
  const SIZES = new Set(['text', 'font', 'weight', 'italic', 'size', 'tracking', 'leading']), heldBy = (c, key) => ({ get [key]() { return c.data[key]; }, set [key](v) { holding(c, () => { c.data[key] = v; }); } });
  const texts = () => selectedClips().filter((c) => c.kind === 'text');
  api.properties.add({
    id: 'text', title: 'Text', order: 10, when: (clips) => clips.some((c) => c.kind === 'text'),
    mount(b) {
      const fonts = fontsHere().map((f) => [f, f]), add_ = (key, o) => { const r = control({ ...o, value: defaults[key], holders: () => texts().map((c) => [SIZES.has(key) ? heldBy(c, key) : c.data, key, c]) }); rows.push([key, r]); b.append(r.el); return r; };
      rows = [];
      const t = add_('text', { label: 'Text', type: 'text', moves: false }); t.el.querySelector('.ctl-name').remove(); t.el.querySelector('textarea').dataset.text = '';
      add_('font', { label: 'Font', type: 'choice', options: fonts, moves: false }); add_('weight', { label: 'Weight', type: 'choice', moves: false, options: [['300', 'Light'], ['400', 'Regular'], ['600', 'Semibold'], ['700', 'Bold'], ['900', 'Black']] }); add_('italic', { label: 'Italic', type: 'check', moves: false });
      add_('size', { label: 'Size', unit: 'px', min: 4, max: 2000, slider: false }); add_('color', { label: 'Colour', type: 'color' }); add_('align', { label: 'Align', type: 'choice', moves: false, options: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] }); add_('hold', { label: 'Box Alignment', type: 'choice', moves: false, options: HOLDS });
      add_('leading', { label: 'Line Spacing', unit: '%', min: 50, max: 300 }); add_('tracking', { label: 'Tracking', unit: 'px', min: -50, max: 200 });
      add_('strokeWidth', { label: 'Outline', unit: 'px', min: 0, max: 60 }); add_('stroke', { label: 'Outline Colour', type: 'color' });
      add_('box', { label: 'Background', type: 'check', moves: false }); add_('boxColor', { label: 'Colour', type: 'color' }); add_('boxOpacity', { label: 'Opacity', unit: '%', min: 0, max: 100 }); add_('boxPad', { label: 'Padding', unit: 'px', min: 0, max: 200 });
    },
    render(clips) { const d = clips.find((c) => c.kind === 'text').data; for (const [key, r] of rows) { r.render(); if (key === 'stroke') r.el.hidden = !(valueAt(d.strokeWidth, 0) > 0 || d.strokeWidth?.k); if (/^box./.test(key)) r.el.hidden = !d.box; } },
  });
}
