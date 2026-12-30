// Right-click menus, drawn by the app.
import { host } from './host.js';

// find(target, event) -> [{ label, act }]
export function initContextMenu(find) {
  document.addEventListener('contextmenu', (e) => {
    const items = find(e.target, e) || [];
    if (!items.length) return;
    e.preventDefault();
    host.menu(e.clientX, e.clientY, items.map((it) => [it.label, it.act]));
  });
  document.addEventListener('mousedown', () => host.closeMenu());
}
