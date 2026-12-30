// The library: every system on a card with a picture of it, moving while the
// pointer is over it. Resolves to the one picked, or null.

import { el } from '/js/controls.js';

export function openLibrary(list, render, { remove }) {
  return new Promise((done) => {
    const box = el('dialog', 'pt-library'), top = el('div', 'pt-top'), find = el('input', 'search'), grid = el('div', 'pt-grid'), shut = el('button', 'ic', '×'); let got = null, live = 0, over = null;
    find.type = 'search'; find.placeholder = 'Search particles'; find.setAttribute('aria-label', 'Search particles'); shut.type = 'button'; shut.title = 'Close'; shut.addEventListener('click', () => box.close());
    top.append(el('h2', '', 'Particles'), find, shut); box.append(top, grid);
    const paint = (c, p, t) => { const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#15171c'; x.fillRect(0, 0, c.width, c.height); x.scale(c.width / 1920, c.height / 1080); try { render(x, p.data, t, 10, [1920, 1080], null); } catch (e) { console.error(`${p.name}:`, e); } };
    const todo = [];
    let group = null;
    for (const p of list) {
      if (p.group !== group) { group = p.group; const h = el('h3', '', group); h.dataset.group = group; grid.append(h); }
      const b = el('button', 'pt-card'), c = el('canvas'); b.type = 'button'; c.width = 320; c.height = 180; b.append(c, el('span', '', p.name)); b.dataset.find = `${p.name} ${p.group}`.toLowerCase(); b.dataset.group = p.group;
      b.addEventListener('click', () => { got = p; box.close(); });
      b.addEventListener('pointerenter', () => { over = b; const from = performance.now(), go = () => { if (over !== b || !box.open) return; paint(c, p, (p.at + (performance.now() - from) / 1000) % 9.5); live = requestAnimationFrame(go); }; go(); });
      b.addEventListener('pointerleave', () => { over = null; cancelAnimationFrame(live); paint(c, p, p.at); });
      if (p.own) { const x = el('i', 'pt-x', '×'); x.title = 'Delete from your library'; x.addEventListener('click', (e) => { e.stopPropagation(); remove(p.name); b.remove(); }); b.append(x); }
      grid.append(b); todo.push(() => paint(c, p, p.at));
    }
    // A few at a time, so the window opens at once.
    const draw = () => { if (!box.open) return; for (let i = 0; i < 2 && todo.length; i++) todo.shift()(); if (todo.length) requestAnimationFrame(draw); };
    find.addEventListener('input', () => { const q = find.value.trim().toLowerCase(), seen = new Set(); for (const b of grid.querySelectorAll('.pt-card')) { b.hidden = !b.dataset.find.includes(q); if (!b.hidden) seen.add(b.dataset.group); } for (const h of grid.querySelectorAll('h3')) h.hidden = !seen.has(h.dataset.group); });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => { box.remove(); done(got); });
    document.body.append(box); box.showModal(); find.focus(); requestAnimationFrame(draw);
  });
}
