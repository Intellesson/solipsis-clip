// What the NarrativeFlow parts share: opening a flow, saving it, and helpers in the page.
'use strict';

// Points are in canvas pixels, times in seconds of the chapter.
const IN_PAGE = `
window.T = {
  q: (sel) => { const el = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!el) throw new Error('not on the page: ' + sel); return el; },
  // Two frames (a covered window gets none), so work the page puts off to the next one is done.
  frame: () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 5))); setTimeout(r, 80); }),
  at: (el, fx = 0.5, fy = 0.5) => { const r = el.getBoundingClientRect(); return { clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }; },
  ev: (type, p, more) => new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, ...p, ...more }),
  click: (sel, more = {}, fx, fy) => { const el = T.q(sel); const p = T.at(el, fx, fy); el.dispatchEvent(T.ev('mousedown', p, more)); (document.contains(el) ? el : document).dispatchEvent(T.ev('mouseup', p, more)); if (document.contains(el)) el.dispatchEvent(T.ev('click', p, more)); },
  drag: async (sel, dx, dy = 0, more = {}, fx, fy) => {
    const el = T.q(sel); const p = T.at(el, fx, fy);
    el.dispatchEvent(T.ev('mousedown', p, more)); await T.frame();
    for (const k of [0.5, 1]) { document.dispatchEvent(T.ev('mousemove', { clientX: p.clientX + dx * k, clientY: p.clientY + dy * k }, more)); await T.frame(); }
    document.dispatchEvent(T.ev('mouseup', { clientX: p.clientX + dx, clientY: p.clientY + dy }, more)); await T.frame();
  },
  pdrag: async (sel, dx, dy = 0, more = {}) => {
    const el = T.q(sel); const p = T.at(el);
    el.dispatchEvent(T.ev('pointerdown', p, more)); await T.frame();
    for (const k of [0.5, 1]) { el.dispatchEvent(T.ev('pointermove', { clientX: p.clientX + dx * k, clientY: p.clientY + dy * k }, more)); await T.frame(); }
    el.dispatchEvent(T.ev('pointerup', { clientX: p.clientX + dx, clientY: p.clientY + dy }, more)); await T.frame();
  },
  key: (key, more = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : '', bubbles: true, cancelable: true, ...more })),
  set: (sel, value) => { const el = T.q(sel); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
};
window.V = {
  // A press anywhere ends one undo step and begins the next.
  press: () => document.dispatchEvent(T.ev('mousedown', { clientX: 0, clientY: 0 })),
  id: (id) => document.getElementById('vf-' + id),
  text: (id) => V.id(id).textContent.trim(),
  zoom: () => parseInt(V.text('zoom-pct'), 10) / 100,
  // Where a point of the frame is on the canvas, and on the screen.
  inner: (x, y) => { const c = V.id('canvas'); const z = V.zoom(); const pad = (1 / z - 1) / 2; return [(x + pad * c.width) * z, (y + pad * c.height) * z]; },
  at: (x, y) => { const c = V.id('canvas'); const r = c.getBoundingClientRect(); const [cx, cy] = V.inner(x, y); return { clientX: r.left + (cx / c.width) * r.width, clientY: r.top + (cy / c.height) * r.height }; },
  unit: () => { const c = V.id('canvas'); return c.width / c.getBoundingClientRect().width / V.zoom(); },
  hover: (x, y) => { V.id('canvas').dispatchEvent(T.ev('mousemove', V.at(x, y))); return V.id('canvas').style.cursor; },
  // In whole screen pixels, as a mouse moves: a part of one is dropped by the browser.
  drag: async (x, y, x2, y2, more = {}) => {
    const p = V.at(x, y); const q = V.at(x2, y2); const from = { clientX: Math.round(p.clientX), clientY: Math.round(p.clientY) };
    const by = (k) => ({ clientX: from.clientX + Math.round((q.clientX - p.clientX) * k), clientY: from.clientY + Math.round((q.clientY - p.clientY) * k) });
    V.id('canvas').dispatchEvent(T.ev('mousedown', from, more)); await T.frame();
    for (const k of [0.5, 1]) { document.dispatchEvent(T.ev('mousemove', by(k), more)); await T.frame(); }
    document.dispatchEvent(T.ev('mouseup', by(1), more)); await T.frame();
  },
  click: (x, y, more = {}) => { V.id('canvas').dispatchEvent(T.ev('mousedown', V.at(x, y), more)); document.dispatchEvent(T.ev('mouseup', V.at(x, y), more)); },
  // The colour drawn at a point, and how much of a box is near a colour.
  px: (x, y) => [...V.id('canvas').getContext('2d').getImageData(...V.inner(x, y).map(Math.round), 1, 1).data].slice(0, 3),
  share: (x, y, w, h, [r, g, b], eps = 40) => { const [x0, y0] = V.inner(x, y).map(Math.round); const [x1, y1] = V.inner(x + w, y + h).map(Math.round); const d = V.id('canvas').getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) <= eps && Math.abs(d[i + 1] - g) <= eps && Math.abs(d[i + 2] - b) <= eps) n += 1; return n / (d.length / 4); },
  // Pixels a second, read off the ruler.
  pps: () => { const t = document.querySelectorAll('.vf-tick')[1]; const sec = (id) => { const [m, s] = V.id(id).value.split(':').map(Number); return m * 60 + s; }; if (!t) return (parseFloat(V.id('bracket-r').style.left) - parseFloat(V.id('bracket-l').style.left)) / (sec('range-end') - sec('range-start')); const [m, s] = t.textContent.split(':').map(Number); return parseFloat(t.style.left) / (m * 60 + s); },
  x: (sec) => V.id('ruler').getBoundingClientRect().left + sec * V.pps(),
  scrub: (sec, to = null) => { const r = V.id('ruler'); const y = r.getBoundingClientRect().top + 10; r.dispatchEvent(T.ev('mousedown', { clientX: V.x(sec), clientY: y })); if (to != null) document.dispatchEvent(T.ev('mousemove', { clientX: V.x(to), clientY: y })); document.dispatchEvent(T.ev('mouseup', { clientX: V.x(to == null ? sec : to), clientY: y })); },
  // A control of the properties panel by its label, in one section when given.
  field: (label, section) => {
    for (const s of V.id('props').querySelectorAll('.vf-sect')) {
      if (section && (s.querySelector('h3') || {}).textContent !== section) continue;
      for (const l of s.querySelectorAll('label')) { const t = l.classList.contains('vf-check') ? l.textContent.trim() : (l.querySelector('span') || {}).textContent; if (t === label) return l.querySelector('input, select, textarea'); }
    }
    return null;
  },
  set: (label, value, section) => { const el = V.field(label, section); if (!el) throw new Error('no field ' + label); if (el.type === 'checkbox') { if (el.checked !== value) el.click(); return; } T.set(el, value); if (el.tagName === 'SELECT' && el.isConnected && el.value !== String(value)) throw new Error(label + ' has no ' + value); },
  value: (label, section) => { const el = V.field(label, section); return el && (el.type === 'checkbox' ? el.checked : el.value); },
  button: (text, box = V.id('props')) => { const b = [...box.querySelectorAll('button')].find((x) => x.textContent.trim() === text); if (!b) throw new Error('no button ' + text); return b; },
  notes: () => [...V.id('props').querySelectorAll('.vf-note')].map((n) => n.textContent.trim()).join(' | '),
  options: (el) => [...el.options].map((o) => o.textContent),
  bars: (sel) => { const p = V.pps(); return [...V.id('lanes').querySelectorAll(sel)].map((b) => ({ text: b.textContent.trim(), start: parseFloat(b.style.left) / p, dur: parseFloat(b.style.width) / p, id: b.dataset.el, sel: b.classList.contains('sel') })); },
  rows: (id) => [...V.id(id).querySelectorAll('.vf-el')].map((r) => ({ name: (r.querySelector('.vf-el-name') || {}).textContent, note: r.querySelector('.muted').textContent, id: r.dataset.id, sel: r.classList.contains('sel') })),
  // A one-colour picture, or two colours side by side.
  picture: async (name, w, h, a, b = a) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.fillRect(w / 2, 0, w / 2, h); return new File([await c.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' }); },
  drop: (el, file, p = {}, type = 'drop') => { const dt = new DataTransfer(); if (file) dt.setData('text/flow-asset', file); else dt.setData('text/plain', 'x'); const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...p }); el.dispatchEvent(e); return e.defaultPrevented; },
};`;

const LINES = [
  { text: 'The rain had stopped by morning.', takes: [2] },
  { text: '“Are you coming?”', speaker: 'mara', takes: [1.5] },
  { text: 'The road was empty again.', takes: [2] },
];
// Dry sound, so what is measured is only what was put there.
const DRY = { compileRoomTone: { on: false, gainDb: 0 }, compileVoiceFade: { on: false, ms: 20 } };

module.exports = (t) => {
  const { build, js, until } = t;
  const load = async () => { await t.reopen(); await js(`${IN_PAGE} await T.frame();`); };
  // A chapter that already carries `flow`, opened in the editor.
  const start = async (flow = null, lines = LINES, fields = {}) => { await build(lines, { ...DRY, ...fields, ...(flow && { videoflow: { range: { start: 0, end: null }, ...flow } }) }); await js(`${IN_PAGE} await T.frame();`); };
  // The design as the project has it.
  const save = async () => t.design();
  // What a drag, a click or typing did, once saved.
  const kept = async (name, code, pred, show = (f) => f) => {
    if (code) await js(`V.press(); ${code}; await T.frame();`);
    const f = await save();
    let hit = false; try { hit = !!pred(f); } catch { /* not as expected */ }
    t.ok(name, hit, JSON.stringify(show(f)).slice(0, 700));
    return f;
  };
  // Checks what `code` gives back in the page.
  const sees = async (name, code, pred = (x) => x) => {
    const v = await js(code);
    let hit = false; try { hit = !!pred(v); } catch { /* not as expected */ }
    t.ok(name, hit, JSON.stringify(v));
    return v;
  };
  const like = (px, [r, g, b], eps = 12) => Math.abs(px[0] - r) <= eps && Math.abs(px[1] - g) <= eps && Math.abs(px[2] - b) <= eps;
  const undo = () => js("V.press(); V.id('undo').click(); await T.frame();");
  const redo = () => js("V.press(); V.id('redo').click(); await T.frame();");
  // Puts pictures into the asset panel; gives back their file names.
  const importPictures = async (list, category = '') => {
    const had = await js("return document.querySelectorAll('.vf-asset-tile').length");
    await js(`V.id('asset-cat').value = ${JSON.stringify(category)};`);
    await t.choose(list, "V.id('asset-import').click()");
    if (!await until(`document.querySelectorAll('.vf-asset-tile').length === ${had + list.length}`)) throw new Error('the pictures never came in');
    return (await save()).assets.slice(-list.length).map((a) => a.filename);
  };
  return { load, start, save, kept, sees, like, undo, redo, importPictures, LINES, DRY };
};
module.exports.IN_PAGE = IN_PAGE;
