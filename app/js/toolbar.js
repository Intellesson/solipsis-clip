// The toolbar at the left, as Solipsis's: a slot for each tool or group of
// tools, the one in hand glowing. Every tool is an extension's (registry.js
// tools); a group's others are on its flyout (hold, right-click, or its key again).

import { tools as registry } from './registry.js';
import { ed, changed, undo, redo, undoLabel, redoLabel, onChange } from './editor.js';
import { mark, onReview } from './review.js';
import { toolOff, onOff } from './library-state.js';

const $ = (id) => document.getElementById(id);
export const TOOLS = new Proxy({}, { get: (_t, id) => { const t = typeof id === 'string' && registry.get(id); return t ? [t.name, t.shortcut, t.icon] : undefined; } });
export const iconSvg = (t) => `<svg viewBox="0 0 24 24">${t?.icon || '<rect x="5" y="5" width="14" height="14"/>'}</svg>`;
const front = new Map();   // slot -> the tool showing on it
export const currentTool = () => registry.get(ed.tool) || registry.get('selection');

export function chooseTool(id) {
  const t = registry.get(id);
  if (!t || toolOff(id)) return false;
  if (ed.tool !== id) { try { registry.get(ed.tool)?.deactivate?.(); } catch (err) { console.error(err); } ed.tool = id; try { t.activate?.(); } catch (err) { console.error(err); } }
  front.set(t.slot || id, id);
  changed('tool');
  return true;
}
const slots = () => {
  const out = new Map();
  for (const [id, t] of registry.entries()) { if (toolOff(id)) continue; const s = t.slot || id; if (!out.has(s)) out.set(s, []); out.get(s).push(id); }
  // A tool may name a slot whose own tool comes later.
  return [...out].sort((a, b) => (registry.get(a[0])?.order ?? 50) - (registry.get(b[0])?.order ?? 50));
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const tip = (t) => `${t.name}${t.shortcut ? ` (${t.shortcut})` : ''}`;
function draw() {
  $('tool-slots').innerHTML = slots().map(([slot, ids]) => {
    const id = ids.includes(front.get(slot)) ? front.get(slot) : ids[0], t = registry.get(id);
    return `<button class="tool${ids.length > 1 ? ' group' : ''}" data-tool="${id}" data-slot="${esc(slot)}" title="${esc(tip(t))}" aria-label="${esc(t.name)}">${iconSvg(t)}</button>`;
  }).join('');
  for (const b of $('tool-slots').children) mark(b, registry.ownerOf(b.dataset.tool));
  show();
}
function show() {
  for (const b of $('tool-slots').children) b.classList.toggle('active', b.dataset.tool === ed.tool);
  $('stage').style.cursor = '';
  const u = document.querySelector('[data-run="edit.undo"]'), r = document.querySelector('[data-run="edit.redo"]');
  u.disabled = !undoLabel(); u.title = `Undo ${undoLabel()} (Ctrl+Z)`; r.disabled = !redoLabel(); r.title = `Redo ${redoLabel()} (Ctrl+Shift+Z)`;
}
function flyout(b) {
  document.querySelector('.flyout.tools')?.remove();
  const ids = slots().find(([s]) => s === b.dataset.slot)?.[1] || [];
  if (ids.length < 2) return;
  const f = document.createElement('div'), r = b.getBoundingClientRect();
  f.className = 'flyout tools'; f.style.left = `${r.right + 2}px`; f.style.top = `${r.top}px`;
  for (const id of ids) {
    const t = registry.get(id), row = document.createElement('button');
    row.className = `flyout-row${id === ed.tool ? ' current' : ''}`;
    row.innerHTML = `${iconSvg(t)}<span>${esc(t.name)}</span><kbd>${esc(t.shortcut)}</kbd>`;
    row.addEventListener('click', () => { f.remove(); chooseTool(id); draw(); });
    f.append(row);
  }
  document.body.append(f);
  const away = (e) => { if (!f.contains(e.target)) { f.remove(); window.removeEventListener('pointerdown', away, true); } };
  setTimeout(() => window.addEventListener('pointerdown', away, true));
}
// A tool's key: it, or the next of its group that has the same key.
export function toolForKey(key) {
  const ids = registry.ids().filter((id) => registry.get(id).shortcut.toUpperCase() === key.toUpperCase() && !toolOff(id));
  if (!ids.length) return false;
  chooseTool(ids[(ids.indexOf(ed.tool) + 1) % ids.length]);
  draw();
  return true;
}
export function bindToolbar() {
  let held = 0;
  const box = $('tool-slots');
  box.addEventListener('click', (e) => { const b = e.target.closest('.tool'); if (b) chooseTool(b.dataset.tool); });
  box.addEventListener('pointerdown', (e) => { const b = e.target.closest('.tool'); if (b) held = setTimeout(() => flyout(b), 350); });
  for (const ev of ['pointerup', 'pointerleave']) box.addEventListener(ev, () => clearTimeout(held));
  box.addEventListener('contextmenu', (e) => { const b = e.target.closest('.tool'); if (b && !b.dataset.pendingOwner) { e.preventDefault(); flyout(b); } });
  document.querySelector('[data-run="edit.undo"]').addEventListener('click', undo);
  document.querySelector('[data-run="edit.redo"]').addEventListener('click', redo);
  $('tool-collapse').addEventListener('click', () => document.body.classList.toggle('one-column'));
  let queued = false;
  registry.onChange(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; draw(); }); });
  onReview(draw); onOff(() => { if (toolOff(ed.tool)) chooseTool('selection'); draw(); });
  onChange((k) => { if (k.has('tool') || k.has('doc') || k.has('open')) show(); });
  draw();
}
