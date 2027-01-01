// The Graph Editor: a tab beside the Timeline. The sums are in graph.js.

import { ed, changed, checkpoint, selectedClips, settle, setTime, onChange } from '/js/editor.js';
import { effects, audioEffects, clipKinds } from '/js/registry.js';
import { addKey, removeKey, withValue, valueAt } from '/js/model.js';
import { snapFrame, frameTicks, TICKS, timecode } from '/js/time.js';
import { scrubTo } from '/ext/timeline/index.js';
import { el, round } from '/js/controls.js';
import { popup } from '/js/popup.js';
import { showRegion, isFront } from '/js/regions.js';
import { moving, heightAt, keyHeight, handles, moveHandle, moveKey, setEase, CURVES } from './graph.js';

const COLORS = ['#ff6b6b', '#4dd0a7', '#5ea8ff', '#ffc44d', '#c78bff', '#ff8fd0', '#7ae05a', '#ffa05e'];
const defOf = (k) => (k.startsWith('clip:') ? clipKinds.get(k.slice(5)) : effects.get(k) || audioEffects.get(k));
const EASES = [['linear', 'Linear', 'M3 13L13 3'], ['ease', 'Easy Ease', 'M3 13c6 0 4-10 10-10'], ['in', 'Easy Ease In', 'M3 13c6 0 8-4 10-10'], ['out', 'Easy Ease Out', 'M3 13C5 7 7 3 13 3'], ['hold', 'Hold', 'M3 13h7V3h3']];

export function activate(api) {
  let box, cv, g, listEl, bar, W = 0, H = 0, list = [], off = new Set(), picked = [], drag = null, asSpeed = false, view = null, seenFor = '', queued = false, size = null;
  const shown = () => list.filter((v) => !off.has(v.id)), colour = (v) => COLORS[list.indexOf(v) % COLORS.length];
  const X = (t) => (t - view.t0) / view.per, T = (x) => view.t0 + x * view.per, Y = (h) => H - (h - view.lo) / (view.hi - view.lo) * H, V = (y) => view.lo + ((H - y) / H) * (view.hi - view.lo);
  // How fast it changes, by the second.
  const speedAt = (v, t) => { const d = TICKS / 240; return ((heightAt(v, t + d) - heightAt(v, t - d)) / (2 * d)) * TICKS; };
  const at = (v, t) => (asSpeed ? speedAt(v, t) : heightAt(v, t));
  function fit() {
    const vs = shown(); let a = Infinity, b = -Infinity, lo = Infinity, hi = -Infinity;
    for (const v of vs) { const k = v.holder[v.key].k, s = k[0][0], e = k.at(-1)[0]; a = Math.min(a, v.clip.at + s); b = Math.max(b, v.clip.at + e); for (let i = 0; i <= 120; i++) { const h = at(v, s + ((e - s) * i) / 120); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (!asSpeed) k.forEach((_e, i) => { for (const q of handles(v, i) || []) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } }); }
    if (!vs.length) { a = ed.t; b = a + TICKS * 2; lo = 0; hi = 1; }
    if (b - a < TICKS / 5) b = a + TICKS / 5; if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const p = (hi - lo) * 0.14; view = { t0: a - (b - a) * 0.05, per: ((b - a) * 1.1) / Math.max(50, W), lo: lo - p, hi: hi + p };
  }
  const refresh = () => { list = selectedClips().flatMap((c) => moving(c, defOf)); const key = list.map((v) => v.id).join(); if (key !== seenFor) { seenFor = key; picked = []; view = null; rows(); } };
  function rows() {
    listEl.replaceChildren(...list.map((v) => { const l = el('label', 'graph-row'), c = el('input'), s = el('span', 'graph-name', v.name); c.type = 'checkbox'; c.checked = !off.has(v.id); c.style.accentColor = colour(v); s.style.color = colour(v); c.addEventListener('change', () => { if (c.checked) off.delete(v.id); else off.add(v.id); view = null; ask(); }); l.title = v.clip.name || v.clip.kind; l.append(c, s); return l; }));
    if (!list.length) listEl.append(el('div', 'graph-none', 'No keyframes selected'));
  }
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
  const same = (p, v, i) => p.id === v.id && p.i === i;
  function draw() {
    if (!cv?.isConnected || !isFront('graph') || !cv.clientWidth) return;
    const d = devicePixelRatio; W = cv.clientWidth; H = cv.clientHeight;
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); view = null; }
    refresh(); if (!view) fit();
    const css = getComputedStyle(cv), ink = css.color, line = css.getPropertyValue('--line').trim() || '#333';
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.font = '11px "Segoe UI", sans-serif'; g.lineWidth = 1;
    const nice = (r) => { const m = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map((x) => x * m).find((x) => x >= r); }, vs = nice(((view.hi - view.lo) * 34) / H), ts = nice((view.per * 90) / TICKS) * TICKS;
    g.strokeStyle = line; g.fillStyle = ink; g.globalAlpha = 0.75; g.beginPath();
    for (let h = Math.ceil(view.lo / vs) * vs; h < view.hi; h += vs) { const y = Math.round(Y(h)) + 0.5; g.moveTo(0, y); g.lineTo(W, y); }
    for (let t = Math.ceil(view.t0 / ts) * ts; X(t) < W; t += ts) { const x = Math.round(X(t)) + 0.5; g.moveTo(x, 0); g.lineTo(x, H); }
    g.stroke(); g.globalAlpha = 0.6;
    for (let h = Math.ceil(view.lo / vs) * vs; h < view.hi; h += vs) g.fillText(String(round(h, vs / 10)), 5, Y(h) - 3);
    for (let t = Math.ceil(view.t0 / ts) * ts; X(t) < W; t += ts) if (t >= 0) g.fillText(timecode(Math.round(t), ed.project.rate), X(t) + 4, H - 5);
    g.globalAlpha = 1;
    for (const v of shown()) {
      const o = v.clip.at, k = v.holder[v.key].k; g.strokeStyle = colour(v); g.lineWidth = 2; g.beginPath();
      for (let x = 0; x <= W; x += 1.5) { const y = Y(at(v, T(x) - o)); if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
      if (asSpeed) { for (const [i, e] of k.entries()) spot(X(o + e[0]), Y(speedAt(v, e[0])), picked.some((p) => same(p, v, i)), colour(v)); continue; }
      k.forEach((_e, i) => {
        const near = picked.some((p) => same(p, v, i) || same(p, v, i + 1)) || k.length < 4, h = near && handles(v, i);
        if (h) h.forEach(([t, y], n) => { const j = n ? i + 1 : i, x0 = X(o + k[j][0]), y0 = Y(keyHeight(v, j)), x1 = X(o + t), y1 = Y(y); g.globalAlpha = 0.8; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.globalAlpha = 1; g.fillStyle = colour(v); g.beginPath(); g.arc(x1, y1, 3.6, 0, 7); g.fill(); });
      });
      k.forEach((e, i) => spot(X(o + e[0]), Y(keyHeight(v, i)), picked.some((p) => same(p, v, i)), colour(v)));
    }
    const px = Math.round(X(ed.t)) + 0.5; g.strokeStyle = '#ff4d4d'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, H); g.stroke();
    if (drag?.box) { g.strokeStyle = ink; g.setLineDash([4, 3]); g.strokeRect(...drag.box); g.setLineDash([]); }
    for (const b of bar.querySelectorAll('[data-ease]')) { const l = picked.map(find).filter(Boolean); b.disabled = !l.length; b.classList.toggle('active', l.length > 0 && l.every(([v, i]) => v.holder[v.key].k[i][2] === b.dataset.ease)); }
  }
  const spot = (x, y, on, c) => { g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.closePath(); g.fillStyle = on ? '#fff' : c; g.fill(); g.strokeStyle = on ? c : 'rgba(0,0,0,0.6)'; g.lineWidth = on ? 2 : 1; g.stroke(); };
  const find = (p) => { const v = list.find((q) => q.id === p.id); return v && v.holder[v.key].k?.[p.i] ? [v, p.i] : null; };
  function hit(x, y) {
    if (!view) return null;
    for (const v of shown().toReversed()) { const k = v.holder[v.key].k, i = k.findIndex((e, n) => Math.hypot(X(v.clip.at + e[0]) - x, Y(asSpeed ? speedAt(v, e[0]) : keyHeight(v, n)) - y) < 8); if (i >= 0) return { v, i }; }
    if (!asSpeed) for (const v of shown()) { const k = v.holder[v.key].k; for (let i = 0; i < k.length - 1; i++) { if (!(k.length < 4 || picked.some((p) => same(p, v, i) || same(p, v, i + 1)))) continue; const n = (handles(v, i) || []).findIndex(([t, h]) => Math.hypot(X(v.clip.at + t) - x, Y(h) - y) < 8); if (n >= 0) return { v, i, n }; } }
    const v = shown().find((q) => Math.abs(Y(at(q, T(x) - q.clip.at)) - y) < 6);
    return v ? { v, line: true } : null;
  }
  const ease = (e) => { const l = picked.map(find).filter(Boolean); if (!l.length) return; checkpoint('Keyframe Interpolation'); for (const [v, i] of l) setEase(v, i, e); changed('doc'); ask(); };
  function remove() { const l = picked.map(find).filter(Boolean); if (!l.length) return false; checkpoint('Delete Keyframes'); const times = l.map(([v, i]) => [v, v.holder[v.key].k[i][0]]); for (const [v, t] of times) v.holder[v.key] = removeKey(v.holder[v.key], t); picked = []; changed('doc'); return true; }
  // The zoom buttons: both ways at once, about the picked keyframes, else the
  // playhead where it is in sight, else the middle.
  function zoom(f) {
    if (!view) return;
    const l = picked.map(find).filter(Boolean), mid = (a) => (Math.min(...a) + Math.max(...a)) / 2, px = X(ed.t);
    const t = l.length ? mid(l.map(([v, i]) => v.clip.at + v.holder[v.key].k[i][0])) : px >= 0 && px <= W ? ed.t : T(W / 2);
    const h = l.length ? mid(l.map(([v, i]) => (asSpeed ? speedAt(v, v.holder[v.key].k[i][0]) : keyHeight(v, i)))) : V(H / 2);
    const per = Math.max(TICKS / 20000, Math.min(TICKS * 60, view.per * f)), x = X(t), k = per / view.per;
    view = { t0: t - x * per, per, lo: h + (view.lo - h) * k, hi: h + (view.hi - h) * k };
    ask();
  }
  const local = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  api.regions.add({
    id: 'graph', name: 'Graph', place: 'bottom', order: 20,
    mount(b) {
      box = el('div', 'graph'); listEl = el('div', 'graph-list'); cv = el('canvas', 'graph-canvas'); cv.tabIndex = 0; g = cv.getContext('2d'); bar = el('div', 'graph-bar');
      const btn = (title, d, fn) => { const x = el('button', 'ic'); x.type = 'button'; x.title = title; x.innerHTML = `<svg viewBox="0 0 16 16"><path d="${d}"/></svg>`; x.addEventListener('click', fn); bar.append(x); return x; };
      for (const [id, t, d] of EASES) btn(t, d, () => ease(id)).dataset.ease = id;
      btn('More curves', 'M4 6l4 4 4-4', (e) => { const r = e.currentTarget.getBoundingClientRect(); popup(r.left, r.bottom, CURVES.map(([n, c]) => ({ label: n, run: () => ease(c) }))); });
      const sp = btn('Show speed instead of value', 'M2 12a6 6 0 0 1 12 0M8 12l3-5', () => { asSpeed = !asSpeed; sp.classList.toggle('active', asSpeed); view = null; ask(); });
      btn('Fit all', 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4', () => { view = null; ask(); });
      btn('Zoom Out', 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M10.3 10.3L14 14M5 7h4', () => zoom(1.4)).dataset.zoom = 'out';
      btn('Zoom In', 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9M10.3 10.3L14 14M5 7h4M7 5v4', () => zoom(1 / 1.4)).dataset.zoom = 'in';
      const right = el('div', 'graph-main'); right.append(bar, cv); box.append(listEl, right); b.append(box);
      cv.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 1) return;
        cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId); const [x, y] = local(e);
        if (e.button === 1) { drag = { pan: [x, y, { ...view }] }; return; }
        const h = hit(x, y);
        if (h && h.n !== undefined) { drag = { h }; return; }
        if (h && !h.line) { const p = { id: h.v.id, i: h.i }, on = picked.some((q) => same(q, h.v, h.i)); if (e.shiftKey) picked = on ? picked.filter((q) => !same(q, h.v, h.i)) : [...picked, p]; else if (!on) picked = [p]; drag = { keys: picked.map(find).filter(Boolean).map(([v, i]) => ({ v, i, t: v.holder[v.key].k[i][0], h: keyHeight(v, i) })), x, y }; ask(); return; }
        if (h?.line) { picked = h.v.holder[h.v.key].k.map((_k, i) => ({ id: h.v.id, i })); ask(); return; }
        if (Math.abs(X(ed.t) - x) < 5) { drag = { time: true }; return; }
        drag = { from: [x, y], box: [x, y, 0, 0], keep: e.shiftKey ? picked : [] }; if (!e.shiftKey) picked = []; ask();
      });
      cv.addEventListener('pointermove', (e) => {
        const [x, y] = local(e);
        if (!drag) { const h = hit(x, y); cv.style.cursor = h ? (h.line ? 'pointer' : 'grab') : Math.abs((view ? X(ed.t) : -99) - x) < 5 ? 'ew-resize' : 'default'; return; }
        if (drag.time) setTime(scrubTo(T(x), X(TICKS) - X(0)));
        else if (drag.pan) { const [a, b2, w] = drag.pan, dv = ((y - b2) / H) * (w.hi - w.lo); view = { ...w, t0: w.t0 - (x - a) * w.per, lo: w.lo + dv, hi: w.hi + dv }; } else if (drag.h) { const { v, i, n } = drag.h; checkpoint('Shape Curve', 'graph'); moveHandle(v, i, n, T(x) - v.clip.at, V(y), !e.altKey); changed('doc'); } else if (drag.keys) {
          let dx = x - drag.x, dy = y - drag.y; if (!drag.on && Math.hypot(dx, dy) < 3) return; drag.on = true;
          if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
          checkpoint('Move Keyframes', 'graph'); const dt = snapFrame(Math.round(dx * view.per), ed.project.rate), dh = asSpeed ? 0 : (-dy / H) * (view.hi - view.lo), step = 10 ** Math.floor(Math.log10((view.hi - view.lo) / H));
          for (const q of dx > 0 ? drag.keys.toReversed() : drag.keys) { const v = list.find((z) => z.id === q.v.id); if (v) moveKey(v, q.i, q.t + dt, dh ? round(q.h + dh, step) : null); }
          changed('doc');
        } else if (drag.box) { drag.box = [Math.min(x, drag.from[0]), Math.min(y, drag.from[1]), Math.abs(x - drag.from[0]), Math.abs(y - drag.from[1])]; const [l, t, w, h] = drag.box; picked = [...drag.keep]; for (const v of shown()) v.holder[v.key].k.forEach((k, i) => { const a = X(v.clip.at + k[0]), c = Y(asSpeed ? speedAt(v, k[0]) : keyHeight(v, i)); if (a >= l && a <= l + w && c >= t && c <= t + h && !picked.some((p) => same(p, v, i))) picked.push({ id: v.id, i }); }); }
        ask();
      });
      const end = () => { if (drag) { drag = null; settle(); ask(); } }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      cv.addEventListener('dblclick', (e) => { const [x, y] = local(e), h = hit(x, y); if (!h?.line || asSpeed) return; const v = h.v, t = snapFrame(T(x), ed.project.rate) - v.clip.at; checkpoint('Add Keyframe'); v.holder[v.key] = v.plain ? withValue(v.holder[v.key], t, round(valueAt(v.holder[v.key], t), 0.001), 'ease') : addKey(v.holder[v.key], t); picked = [{ id: v.id, i: v.holder[v.key].k.findIndex((k) => k[0] === t) }]; changed('doc'); ask(); });
      cv.addEventListener('wheel', (e) => { if (!view) return; e.preventDefault(); const [x, y] = local(e), f = 1.0015 ** (e.deltaY || 0); if (e.altKey) { const h = V(y); view.lo = h + (view.lo - h) * f; view.hi = h + (view.hi - h) * f; } else if (e.ctrlKey) { const t = T(x); view.per = Math.max(TICKS / 20000, view.per * f); view.t0 = t - x * view.per; } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) view.t0 += (e.deltaX || e.deltaY) * view.per; else { const d = (-e.deltaY / H) * (view.hi - view.lo) * 0.5; view.lo += d; view.hi += d; } ask(); }, { passive: false });
      cv.addEventListener('keydown', (e) => { if (['Delete', 'Backspace'].includes(e.key) && remove()) { e.preventDefault(); e.stopPropagation(); } else if (e.key === 'F9' && picked.length) { e.preventDefault(); e.stopPropagation(); ease('ease'); } });
      cv.addEventListener('contextmenu', (e) => { e.preventDefault(); if (picked.length) popup(e.clientX, e.clientY, [...EASES.map(([id, t]) => ({ label: t, run: () => ease(id) })), null, ...CURVES.map(([n, c]) => ({ label: n, run: () => ease(c) })), null, { label: 'Delete Keyframes', run: remove }]); });
      rows(); size = new ResizeObserver(ask); size.observe(cv);
    },
  });
  api.onChange(ask); api.onDispose(() => size?.disconnect()); void frameTicks; void onChange;
  api.commands.add('graph.show', () => { showRegion('graph'); ask(); }, { label: '&Graph Editor', menu: 'Window', accelerator: 'Shift+F3' });
  api.menus.add({ path: 'E&xtensions', label: '&Graph Editor', command: 'graph.show' });
  api.css('graph.css');
}
