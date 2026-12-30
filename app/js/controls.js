// The rows of settings that Properties and the panels are made of: a name that
// can be dragged to change its number, the field, and, where the value can move
// over time, a stopwatch and a key to add or take out at the playhead.

import { ed, changed, checkpoint, settle, setTime } from './editor.js';
import { valueAt, withValue, isAnimated, addKey, removeKey } from './model.js';
import { snapFrame } from './time.js';
import { cleanGradient, gradientAt, cleanCurve, curveAt } from './ramps.js';

const WATCH = '<svg viewBox="0 0 16 16"><circle cx="8" cy="9" r="5"/><path d="M8 9V6M6.5 1.5h3M8 1.5V4"/></svg>';
const KEY = '<svg viewBox="0 0 16 16"><path d="M8 3l5 5-5 5-5-5z"/></svg>';
const ARROW = (d) => `<svg viewBox="0 0 16 16"><path d="${d}"/></svg>`;
export const el = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
export const round = (v, step = 0.1) => { const d = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)); return Number(Number(v).toFixed(Math.min(6, d))); };
// The playhead in a clip's own time.
// Whether a setting is anything but what it starts as.
export const altered = (v, start) => v !== undefined && (v && typeof v === 'object' ? true : typeof v === 'number' ? Math.abs(v - start) > 1e-6 : v !== start);
export const clipTime = (clip) => snapFrame(ed.t, ed.project.rate) - clip.at;
let count = 0;

// A gradient's strip with its stops under it: press the strip to add one, drag
// one to move it, away from the strip to take it out. Under it, the picked stop's colour.
function gradientField(now, put) {
  const box = el('div', 'ramp'), strip = el('canvas'), stops = el('div', 'ramp-stops'), c = el('input'), a = el('input'); let picked = 0, drag = null;
  strip.width = 256; strip.height = 1; c.type = 'color'; c.title = 'Colour'; a.type = 'range'; a.min = 0; a.max = 1; a.step = 0.01; a.title = 'Opacity';
  const line = el('div', 'ramp-row'); line.append(c, a); box.append(strip, stops, line);
  const at = (e) => { const r = strip.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), e.clientY - r.bottom]; }, get = () => cleanGradient(now());
  const start = (e, i) => { picked = i; drag = { stop: get()[i], rest: get().filter((_s, n) => n !== i) }; box.setPointerCapture(e.pointerId); render(); };
  strip.addEventListener('pointerdown', (e) => { if (e.button) return; const [u] = at(e), g = get(), k = gradientAt(g, u), s = [round(u, 0.001), `#${k.slice(0, 3).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`, round(k[3], 0.01)], next = [...g, s].sort((x, y) => x[0] - y[0]); put(next, true); start(e, next.indexOf(s)); });
  stops.addEventListener('pointerdown', (e) => { const i = [...stops.children].indexOf(e.target); if (i >= 0 && !e.button) start(e, i); });
  box.addEventListener('pointermove', (e) => { if (!drag) return; const [u, off] = at(e), gone = drag.rest.length > 0 && Math.abs(off - 6) > 40, s = [round(u, 0.001), drag.stop[1], drag.stop[2]], next = gone ? drag.rest : [...drag.rest, s].sort((x, y) => x[0] - y[0]); picked = gone ? 0 : next.indexOf(s); put(next, true); render(); });
  const end = () => { if (drag) { drag = null; settle(); } }; box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  const edit = () => { put(get().map((s, i) => (i === picked ? [s[0], c.value, Number(a.value)] : s)), true); render(); };
  c.addEventListener('input', edit); a.addEventListener('input', edit); c.addEventListener('change', settle); a.addEventListener('change', settle);
  function render() {
    const g = get(), x = strip.getContext('2d'), d = x.createImageData(256, 1); picked = Math.min(picked, g.length - 1);
    for (let i = 0; i < 256; i++) d.data.set(gradientAt(g, i / 255).map((v) => Math.round(v * 255)), i * 4);
    x.putImageData(d, 0, 0);
    stops.replaceChildren(...g.map((s, i) => { const b = el('i', i === picked ? 'on' : ''); b.style.left = `${s[0] * 100}%`; b.style.background = s[1]; b.title = `${Math.round(s[0] * 100)}%`; return b; }));
    if (document.activeElement !== c) c.value = g[picked][1]; if (document.activeElement !== a) a.value = g[picked][2];
  }
  return { box, render };
}
// A curve: press to add a point, drag to move, double-click a point to take it out.
function curveField(now, put) {
  const box = el('div', 'ramp curve'), cv = el('canvas'); let i = -1; box.append(cv); cv.width = 260; cv.height = 72;
  const get = () => cleanCurve(now()), at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top - 4) / (r.height - 8)].map((v) => round(Math.max(0, Math.min(1, v)), 0.001)); };
  const near = (e) => { const r = cv.getBoundingClientRect(); return get().findIndex((p) => Math.hypot(p[0] * r.width - (e.clientX - r.left), (1 - p[1]) * (r.height - 8) + 4 - (e.clientY - r.top)) < 9); };
  cv.addEventListener('pointerdown', (e) => { if (e.button) return; i = near(e); if (i < 0) { const p = at(e), next = [...get(), p].sort((x, y) => x[0] - y[0]); i = next.indexOf(p); put(next, true); } cv.setPointerCapture(e.pointerId); render(); });
  cv.addEventListener('pointermove', (e) => { if (i < 0 || !cv.hasPointerCapture(e.pointerId)) return; const p = at(e), g = get(); p[0] = Math.max(i ? g[i - 1][0] + 0.001 : 0, Math.min(i < g.length - 1 ? g[i + 1][0] - 0.001 : 1, p[0])); put(g.map((q, n) => (n === i ? p : q)), true); render(); });
  const end = () => { if (i >= 0) { i = -1; settle(); } }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('dblclick', (e) => { const n = near(e), g = get(); if (n >= 0 && g.length > 1) { put(g.filter((_p, k) => k !== n)); render(); } });
  function render() {
    const x = cv.getContext('2d'), g = get(), W = cv.width, H = cv.height, Y = (v) => (1 - v) * (H - 8) + 4, css = getComputedStyle(cv);
    x.clearRect(0, 0, W, H); x.strokeStyle = css.color; x.globalAlpha = 0.18; x.lineWidth = 1; for (const q of [0.25, 0.5, 0.75]) { x.beginPath(); x.moveTo(q * W, 0); x.lineTo(q * W, H); x.moveTo(0, Y(q)); x.lineTo(W, Y(q)); x.stroke(); }
    x.globalAlpha = 1; x.strokeStyle = x.fillStyle = css.getPropertyValue('--accent').trim() || '#2f8cff'; x.lineWidth = 2; x.beginPath(); for (let n = 0; n <= 130; n++) x[n ? 'lineTo' : 'moveTo']((n / 130) * W, Y(curveAt(g, n / 130))); x.stroke();
    for (const p of g) { x.beginPath(); x.arc(Math.max(4, Math.min(W - 4, p[0] * W)), Y(p[1]), 4, 0, 7); x.fill(); }
  }
  return { box, render };
}

// o: { label, tip?, type, min, max, step, unit?, options?, clips() (whose time
// it is in; none: it can't move over time), holders() -> [[object, key, clip?]], show?, read?, set? }.
// Returns { el, render() }.
export function control(o) {
  const row = el('div', 'prop-row ctl'), name = el('span', 'ctl-name', o.label), mark = `ctl${++count}`;
  if (o.tip) name.title = o.tip;
  const type = o.type || 'number', step = o.step ?? 1, show = o.show || ((v) => v), read = o.read || ((v) => v);
  const holders = () => o.holders().filter(([h]) => h);
  const now = () => { const [h, k, c] = holders()[0] || []; return h ? valueAt(h[k] ?? o.value, c ? clipTime(c) : 0) : o.value; };
  const put = (v, live) => {
    checkpoint(o.label, live ? mark : null);
    for (const [h, k, c] of holders()) h[k] = c ? withValue(h[k] ?? o.value, clipTime(c), v) : v;
    o.set?.(v);
    changed(o.kind || 'doc');
  };
  const fields = [];
  const clamp = (v) => Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, v));
  if (type === 'number' || type === 'point') {
    for (const i of type === 'point' ? [0, 1] : [0]) {
      const f = el('input');
      f.type = 'text'; f.inputMode = 'decimal'; f.setAttribute('aria-label', type === 'point' ? `${o.label} ${'XY'[i]}` : o.label);
      const get = () => (type === 'point' ? now()[i] : show(now()));
      const give = (v, live) => put(type === 'point' ? now().map((x, n) => (n === i ? v : x)) : clamp(read(v)), live);
      f.addEventListener('change', () => { const v = Number(f.value.replace(',', '.').replace(/[^\d.eE+-]/g, '')); if (f.value.trim() && Number.isFinite(v)) give(v); else render(); });
      f.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') f.blur();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); give(round(get() + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1), step), true); render(true); }
      });
      fields.push({ f, get }); row.append(f);
    }
    name.classList.add('drag');
    name.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      let x = e.clientX, v = type === 'point' ? now()[0] : show(now());
      name.setPointerCapture(e.pointerId);
      name.onpointermove = (m) => { const d = (m.clientX - x) * step * (m.shiftKey ? 10 : m.altKey ? 0.1 : 1); if (!d) return; x = m.clientX; v += d; put(type === 'point' ? [round(v, step), now()[1]] : clamp(read(round(v, step))), true); };
      name.onpointerup = () => { name.onpointermove = name.onpointerup = null; settle(); };
    });
    if (type === 'number' && Number.isFinite(o.min) && Number.isFinite(o.max) && o.slider !== false) {
      const s = el('input'); s.type = 'range'; s.min = show(o.min); s.max = show(o.max); s.step = step; s.tabIndex = -1; s.setAttribute('aria-label', o.label);
      s.addEventListener('input', () => put(clamp(read(Number(s.value))), true)); s.addEventListener('change', settle);
      fields.push({ f: s, get: () => show(now()) }); row.append(s);
    }
  } else if (type === 'color') {
    const f = el('input'); f.type = 'color'; f.setAttribute('aria-label', o.label);
    f.addEventListener('input', () => put(f.value, true)); f.addEventListener('change', settle);
    fields.push({ f, get: now }); row.append(f);
    if (o.pick) {
      const b = el('button', 'ic'); b.type = 'button'; b.title = 'Pick from the picture'; b.innerHTML = ARROW('M10 2l4 4-2 1-5.5 5.5L3 13l.5-3.5L9 4z');
      b.addEventListener('click', async () => { const { pickColour } = await import('./stage.js'); const c = await pickColour(o.original ? holders()[0]?.[2] : null); if (c) put(c); });
      row.append(b);
    }
  } else if (type === 'colors') {
    // Several colours in one row.
    o.value.forEach((_v, i) => {
      const f = el('input'); f.type = 'color'; f.setAttribute('aria-label', `${o.label} ${i + 1}`);
      f.addEventListener('input', () => put(o.value.map((d, n) => (n === i ? f.value : now()[n] ?? d)), true)); f.addEventListener('change', settle);
      fields.push({ f, get: () => now()[i] ?? o.value[i] }); row.append(f);
    });
  } else if (type === 'check') {
    const f = el('input'); f.type = 'checkbox'; f.setAttribute('aria-label', o.label); f.addEventListener('change', () => put(f.checked)); fields.push({ f, check: true, get: now }); row.append(f);
  } else if (type === 'choice') {
    const f = el('select'); f.setAttribute('aria-label', o.label); const fill = () => f.replaceChildren(...(typeof o.options === 'function' ? o.options() : o.options).map(([v, t]) => new Option(t, v))); fill(); f.addEventListener('change', () => put(f.value)); fields.push({ f, get: now, before: typeof o.options === 'function' ? fill : null }); row.append(f);
  } else if (type === 'text') {
    const f = el('textarea'); f.rows = 3; f.setAttribute('aria-label', o.label); f.addEventListener('input', () => put(f.value, true)); f.addEventListener('change', settle); fields.push({ f, get: now }); row.append(f); row.classList.add('tall');
  }
  let ramp = null;
  if (type === 'gradient' || type === 'curve') { ramp = (type === 'gradient' ? gradientField : curveField)(now, put); row.classList.add('tall', 'has-ramp'); row.append(ramp.box); }
  if (o.unit) row.append(el('span', 'unit', o.unit));
  let watch = null, nav = null;
  if (o.moves !== false && type !== 'text' && !ramp) {
    watch = el('button', 'ic watch'); watch.type = 'button'; watch.innerHTML = WATCH;
    watch.addEventListener('click', () => {
      const on = holders().some(([h, k]) => isAnimated(h[k]));
      checkpoint(on ? 'Remove Keyframes' : 'Add Keyframe');
      for (const [h, k, c] of holders()) h[k] = on ? valueAt(h[k], clipTime(c)) : addKey(h[k] ?? o.value, clipTime(c));
      changed('doc');
    });
    nav = el('span', 'keys');
    const b = (cls, html, title, fn) => { const x = el('button', `ic ${cls}`); x.type = 'button'; x.innerHTML = html; x.title = title; x.addEventListener('click', fn); nav.append(x); return x; };
    const jump = (way) => { const [h, k, c] = holders()[0], t = clipTime(c), list = h[k].k.map((e) => e[0]), to = way < 0 ? list.filter((x) => x < t).at(-1) : list.find((x) => x > t); if (to !== undefined) setTime(c.at + to); };
    b('', ARROW('M10 4L6 8l4 4'), 'Previous keyframe', () => jump(-1));
    nav.key = b('key', KEY, 'Add or remove a keyframe here', () => { checkpoint('Keyframe'); for (const [h, k, c] of holders()) { const t = clipTime(c); h[k] = isAnimated(h[k]) && h[k].k.some((e) => e[0] === t) ? removeKey(h[k], t) : addKey(h[k], t); } changed('doc'); });
    b('', ARROW('M6 4l4 4-4 4'), 'Next keyframe', () => jump(1));
    row.append(nav);
  }
  // Without a stopwatch, its place is kept, so the names line up.
  row.insertBefore(name, row.firstChild); row.prepend(watch || el('span', 'no-watch'));
  function render(force = false) {
    const [h, k, c] = holders()[0] || [];
    if (!h) return;
    ramp?.render();
    for (const { f, get, check, before } of fields) {
      if (document.activeElement !== f) before?.();
      if (document.activeElement === f && !force && f.type !== 'range' && f.type !== 'color' && f.tagName !== 'SELECT') continue;
      const v = get();
      if (check) f.checked = !!v; else f.value = typeof v === 'number' ? round(v, step) : v ?? '';
    }
    if (watch) {
      const on = isAnimated(h[k]);
      watch.classList.toggle('active', on); watch.title = on ? `Stop ${o.label} changing over time` : `Change ${o.label} over time`; nav.hidden = !on;
      if (on) nav.key.classList.toggle('on', h[k].k.some((e) => e[0] === clipTime(c)));
    }
  }
  return { el: row, render };
}
