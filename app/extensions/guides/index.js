// Lines over the preview: View > Guides. The choice is kept in the page's storage.

import { ID } from '/js/brand.js';
import { changed } from '/js/editor.js';

const KEY = `${ID}.guides`, KINDS = [['safe', 'Title/Action &Safe'], ['thirds', '&Thirds'], ['centre', '&Centre'], ['9:16', '&9:16'], ['1:1', '&1:1'], ['4:5', '&4:5']];
let on = new Set();
try { on = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { /* none */ }
export function activate(api) {
  for (const [id, label] of KINDS) api.commands.add(`guides.${id.replace(':', '-')}`, () => { if (!on.delete(id)) on.add(id); try { localStorage.setItem(KEY, JSON.stringify([...on])); } catch { /* for now */ } changed('view'); }, { label, menu: 'View/&Guides', checked: () => on.has(id), ...(id === 'safe' && { accelerator: "'" }) });
  api.stage.overlay('guides', (g, v) => {
    if (!on.size) return;
    const [W, H] = v.project.size, box = (x, y, w, h) => { const [a, b] = v.toScreen(x, y); g.strokeRect(Math.round(a) + 0.5, Math.round(b) + 0.5, Math.round(w * v.zoom), Math.round(h * v.zoom)); }, line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(...v.toScreen(x1, y1)); g.lineTo(...v.toScreen(x2, y2)); g.stroke(); };
    for (const [col, w] of [['rgba(0,0,0,0.55)', 2.6], ['rgba(255,255,255,0.8)', 1]]) {
      g.strokeStyle = col; g.lineWidth = w;
      if (on.has('safe')) { box(W * 0.05, H * 0.05, W * 0.9, H * 0.9); box(W * 0.1, H * 0.1, W * 0.8, H * 0.8); }
      if (on.has('thirds')) for (const k of [1 / 3, 2 / 3]) { line(W * k, 0, W * k, H); line(0, H * k, W, H * k); }
      if (on.has('centre')) { line(W / 2, H / 2 - H * 0.04, W / 2, H / 2 + H * 0.04); line(W / 2 - H * 0.04, H / 2, W / 2 + H * 0.04, H / 2); }
      for (const [k, r] of [['9:16', 9 / 16], ['1:1', 1], ['4:5', 0.8]]) if (on.has(k)) { const w2 = Math.min(W, H * r), h2 = Math.min(H, W / r); box((W - w2) / 2, (H - h2) / 2, w2, h2); }
    }
  });
  for (const [id, label] of KINDS) api.menus.add({ path: 'E&xtensions/&Guides', label, command: `guides.${id.replace(':', '-')}`, checked: () => on.has(id) });
}
