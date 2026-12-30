// The Export window: what it goes out as, with the picture as it will be.

import { el } from '/js/controls.js';
import { controls } from '/js/setting-rows.js';
import { ask } from '/js/dialog.js';
import { frameCanvas } from '/js/render.js';
import { Pictures } from '/js/media.js';
import { projectEnd } from '/js/model.js';
import { secs, timecode } from '/js/time.js';
import { ed } from '/js/editor.js';
import { PRESETS, START, FPS, shapeOf } from './presets.js';
import { queue, formats, formatOf } from './run.js';

const KEY = 'export-queue', kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, keep = (o) => localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...o }));
export const presets = () => [...(kept().mine || []).map(([n, s]) => ['Your Own', n, s]), ...PRESETS];
// A preset or part of the settings made whole.
export function settle(given) {
  const f = formatOf(given.format) || formatOf('h264'), options = {};
  for (const x of f.fields) options[x.key] = given.options?.[x.key] ?? x.value;
  return { ...START, ...structuredClone(given), format: f.id, options };
}
export const last = () => settle(kept().last || PRESETS[0][2]);

// Resolves { settings, name, go: 'export' | 'queue' } or null. from: { project, marks }.
export async function openExport(from, given = null, name = from.project.name) {
  if (!(await formats()).length) return null;
  return new Promise((done) => {
    let s = given ? settle(given) : last(), out = null, rows = [], t = Math.min(ed.t, projectEnd(from.project) - 1); const own = new Pictures(6);
    const box = el('dialog', 'xq'), form = el('form'), cols = el('div', 'xq-cols'), left = el('div', 'xq-left'), right = el('div', 'xq-right'), c = el('canvas'), scrub = el('input'), about = el('p', 'xq-about');
    form.method = 'dialog'; form.append(el('h2', '', 'Export'), cols); cols.append(left, right); scrub.type = 'range'; scrub.min = 0; scrub.max = 1000; scrub.title = 'Moment shown'; scrub.value = (t / projectEnd(from.project)) * 1000; left.append(c, scrub, about); box.append(form);
    const line = (label, input) => { const l = el('label', '', label); l.append(input); right.append(l); return l; }, menu = (list) => { const m = el('select'); let g = null, at = m; for (const [v, n, group] of list) { if (group !== g) { g = group; at = el('optgroup'); at.label = g; m.append(at); } at.append(new Option(n, v)); } return m; };
    const file = el('input'); file.type = 'text'; file.value = name; file.maxLength = 150; line('Name', file);
    const format = menu([]), preset = menu([]), bar = el('div', 'xq-preset'), save = el('button', '', 'Save…'), drop = el('button', '', 'Delete'); save.type = drop.type = 'button'; line('Format', format);
    const pl = el('label', '', 'Preset'); bar.append(preset, save, drop); pl.append(bar); right.append(pl);
    let group = null, at = format; for (const f of formatsNow()) { if (f.group !== group) { group = f.group; at = el('optgroup'); at.label = group; format.append(at); } at.append(new Option(f.name, f.id)); }
    const host = el('div', 'xq-rows'); right.append(host);
    const fill = (value = '') => { preset.replaceChildren(new Option('Custom', '')); let g = null, at = null; presets().forEach(([gr, n, p], i) => { if (!formatOf(p.format)) return; if (gr !== g) { g = gr; at = el('optgroup'); at.label = gr; preset.append(at); } at.append(new Option(n, String(i))); }); preset.value = value; drop.hidden = presets()[Number(value || -1)]?.[0] !== 'Your Own'; };
    const video = () => !formatOf(s.format).soundOnly, fixed = () => !!formatOf(s.format).fixed;
    const build = () => {
      format.value = s.format; host.replaceChildren(); rows = [];
      const [w, h] = from.project.size, some = (fields, read, write) => rows.push(controls(host, fields.map((x) => ({ ...x, title: x.title, kind: x.check ? 'check' : x.options ? 'select' : 'number', when: x.when && (typeof x.when === 'function' ? x.when : () => Object.entries(x.when).every(([k, l]) => l.includes(s.options[k]))) })), { read, write: (k, v) => { write(k, v); fill(''); draw(); } }));
      const top = [];
      if (from.marks) top.push({ key: 'range', label: 'Range', options: [['whole', 'All of It'], ['marks', 'In to Out']] });
      if (video()) top.push({ key: 'size', label: 'Size', options: [['1', `As It Is: ${w} × ${h}`], ['0.5', `Half: ${Math.round(w / 2)} × ${Math.round(h / 2)}`], ['0.25', `Quarter: ${Math.round(w / 4)} × ${Math.round(h / 4)}`], ['own', 'Other']], when: () => !fixed() }, { key: 'width', label: 'Width', min: 16, max: 8192, step: 2, when: () => !fixed() && s.size === 'own' }, { key: 'height', label: 'Height', min: 16, max: 8192, step: 2, when: () => !fixed() && s.size === 'own' }, { key: 'fit', label: 'Fitted', options: [['bars', 'Whole, with Bars'], ['fill', 'Filling the Frame'], ['stretch', 'Stretched']], when: () => !fixed() && s.size === 'own' }, { key: 'fps', label: 'Frame Rate', options: [['', 'As It Is'], ...FPS.map((f) => [f, f])], when: () => !fixed() });
      some(top, (k) => s[k], (k, v) => { s[k] = v; });
      some(formatOf(s.format).fields, (k) => s.options[k], (k, v) => { s.options[k] = v; });
      some([...(video() && !formatOf(s.format).silent ? [{ key: 'sound', label: 'Include Sound', check: true }] : []), ...(video() ? [{ key: 'timecode', label: 'Timecode Over the Picture', check: true }] : [])], (k) => s[k], (k, v) => { s[k] = v; });
    };
    let drawing = false, more = false;
    const draw = async () => {
      if (drawing) { more = true; return; } drawing = true;
      const p = from.project, shape = shapeOf(s, p, formatOf(s.format)), long = secs(s.range === 'marks' && from.marks ? from.marks[1] - from.marks[0] : projectEnd(p));
      for (const r of rows) r.render(); about.textContent = `${video() ? `${shape.width} × ${shape.height}, ${+(shape.fps[0] / shape.fps[1]).toFixed(3)} fps, ` : ''}${timecode(Math.round(long * 705600000), p.rate)}${s.options.bitrate && s.options.mode !== 'quality' && video() ? `, about ${size(((s.options.bitrate * 1e6 + (Number(s.options.abitrate) || 0) * 1000) / 8) * long)}` : ''}`;
      c.hidden = scrub.hidden = !video();
      if (video()) { try { const f = await frameCanvas(p, t, own, { scale: Math.min(1, 640 / p.size[0]), clear: false }), k = Math.min(420 / shape.width, 300 / shape.height); c.width = shape.width * k; c.height = shape.height * k; const g = c.getContext('2d'), fit = shape.squeeze ? 'stretch' : shape.fit, a = c.width / f.width, b = c.height / f.height, z = fit === 'fill' ? Math.max(a, b) : Math.min(a, b); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); if (fit === 'stretch') g.drawImage(f, 0, 0, c.width, c.height); else g.drawImage(f, (c.width - f.width * z) / 2, (c.height - f.height * z) / 2, f.width * z, f.height * z); } catch (err) { console.warn(err.message); } }
      drawing = false; if (more) { more = false; draw(); }
    };
    format.addEventListener('change', () => { s = settle({ ...s, format: format.value, options: {} }); fill(''); build(); draw(); });
    preset.addEventListener('change', () => { const p = presets()[Number(preset.value)]; if (preset.value !== '' && p) { s = settle({ ...p[2], range: s.range }); fill(preset.value); build(); draw(); } });
    scrub.addEventListener('input', () => { t = Math.min(projectEnd(from.project) - 1, Math.round((scrub.value / 1000) * projectEnd(from.project))); draw(); });
    save.addEventListener('click', async () => { const r = await ask('Save Preset', [{ key: 'name', label: 'Name', text: true, value: '' }], ['Save']), called = r?.name.trim(); if (!called) return; const { range, ...rest } = s; keep({ mine: [...(kept().mine || []).filter(([n]) => n !== called), [called, rest]] }); fill(String(presets().findIndex(([g, n]) => g === 'Your Own' && n === called))); });
    drop.addEventListener('click', () => { const p = presets()[Number(preset.value)]; keep({ mine: kept().mine.filter(([n]) => n !== p[1]) }); fill(''); });
    const foot = el('div', 'buttons'), cancel = el('button', '', 'Cancel'); cancel.type = 'button'; cancel.addEventListener('click', () => box.close());
    const end = (text, go, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', () => { out = { settings: s, name: file.value.trim() || name, go }; keep({ last: s }); box.close(); }); return b; };
    foot.append(cancel, end('Add to Queue', 'queue'), end('Export', 'export', 'default')); form.append(foot);
    form.addEventListener('submit', (e) => { e.preventDefault(); foot.lastChild.click(); });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => { box.remove(); own.close(); done(out); });
    fill(); build(); document.body.append(box); box.showModal(); draw();
  });
}
const formatsNow = () => { const l = []; for (const g of ['Video', 'Pictures', 'Sound']) l.push(...queue.formats.filter((f) => f.group === g)); return l; };
const size = (b) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
