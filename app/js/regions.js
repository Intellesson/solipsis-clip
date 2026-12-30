// The fixed places round the preview: the left (project) and the bottom
// (timeline). What is in them comes from extensions (api.regions); more than
// one in a place share it with tabs. Their sizes are dragged by the edges and kept.

import { regions } from './registry.js';
import { onChange } from './editor.js';
import { ID } from './brand.js';
import { mark, onReview } from './review.js';

const KEY = `${ID}.sizes`, root = document.documentElement;
const front = {};
let sizes = {};
try { sizes = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* the usual */ }
const at = (place) => document.querySelector(`.region[data-place="${place}"]`);

export const isFront = (id) => front[regions.get(id)?.place] === id;
function sync() {
  for (const place of ['left', 'bottom']) {
    const box = at(place), list = regions.entries().filter(([, r]) => r.place === place);
    for (const el of box.querySelectorAll('.region-body')) if (!list.some(([id, r]) => id === el.dataset.id && r === el.region)) el.remove();
    for (const [id, r] of list) {
      if (box.querySelector(`.region-body[data-id="${id}"]`)) continue;
      const el = document.createElement('div');
      el.className = 'region-body'; el.dataset.id = id; el.region = r;
      box.append(el);
      try { r.mount(el); } catch (err) { console.error(`The ${r.name} panel failed to start:`, err); }
    }
    if (!list.some(([id]) => id === front[place])) front[place] = list[0]?.[0];
    const tabs = box.querySelector('.region-tabs');
    tabs.replaceChildren(...list.map(([id, r]) => {
      const b = document.createElement('button');
      b.className = `region-tab${id === front[place] ? ' active' : ''}`; b.textContent = r.name;
      b.addEventListener('click', () => { front[place] = id; sync(); });
      mark(b, regions.ownerOf(id));
      return b;
    }));
    for (const el of box.querySelectorAll('.region-body')) el.hidden = el.dataset.id !== front[place];
    document.body.classList.toggle(`no-${place}`, !list.length);
  }
  draw(new Set(['doc', 'selection', 'time', 'style']));
}
function draw(kinds) {
  for (const r of regions.entries().filter(([id, x]) => id === front[x.place]).map(([, x]) => x)) { try { r.render?.(kinds); } catch (err) { console.error(`The ${r.name} panel failed to draw:`, err); } }
}
const size = () => { if (sizes.left) root.style.setProperty('--left-w', `${sizes.left}px`); if (sizes.bottom) root.style.setProperty('--bottom-h', `${sizes.bottom}px`); };
// Brings a region to the front of its place. Returns its element, or null.
export function showRegion(id) {
  const r = regions.get(id);
  if (!r) return null;
  front[r.place] = id;
  sync();
  return at(r.place).querySelector(`.region-body[data-id="${id}"]`);
}
export function bindRegions() {
  size();
  for (const g of document.querySelectorAll('.region-edge')) {
    g.addEventListener('pointerdown', (e) => {
      const place = g.dataset.edge, box = at(place).getBoundingClientRect(), from = place === 'left' ? e.clientX - box.width : e.clientY + box.height;
      g.setPointerCapture(e.pointerId);
      g.onpointermove = (m) => { sizes[place] = place === 'left' ? Math.max(180, Math.min(innerWidth * 0.4, m.clientX - from)) : Math.max(140, Math.min(innerHeight * 0.7, from - m.clientY)); size(); };
      g.onpointerup = () => { g.onpointermove = g.onpointerup = null; try { localStorage.setItem(KEY, JSON.stringify(sizes)); } catch { /* not kept */ } };
    });
  }
  let queued = false;
  regions.onChange(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; sync(); }); });
  onReview(sync);
  onChange(draw);
  sync();
}
