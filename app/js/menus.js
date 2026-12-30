// The menu bar, as data; the main process builds the native one from it
// (electron/menu.js). The bones are below, with After Effects's names and
// shortcuts; everything else is put in by extensions (commands.add's menu), and
// their panels are listed in Window.

import { menuItems, panels as panelRegistry, commands as commandRegistry } from './registry.js';
import { openPanels, allCollapsed } from './dock.js';
import { pendingOf } from './review.js';
import { commandOff, onOff } from './library-state.js';
import { extensionStatus } from './extensions.js';
import { undoLabel, redoLabel, onChange } from './editor.js';

const sep = { type: 'separator' };
const item = (label, id, accelerator, enabled = true) => ({ label, id, ...(accelerator && { accelerator }), ...(!enabled && { enabled: false }) });
const plain = (l) => String(l).replace(/&(&?)/g, '$1').replace(/…$/, '').trim().toLowerCase();

function bones() {
  const u = undoLabel(), r = redoLabel(), safe = (s) => s.replace(/&/g, '&&');
  return [
    { label: '&File', submenu: [item('&New Project', 'file.new', 'CmdOrCtrl+Alt+N'), item('&Open…', 'file.open', 'CmdOrCtrl+O'), { label: 'Open &Recent', special: 'open-recent' }, sep,
      item('&Save', 'file.save', 'CmdOrCtrl+S'), item('Save &As…', 'file.save-as', 'CmdOrCtrl+Shift+S'), sep, { label: '&Import', submenu: [item('&File…', 'media.import', 'CmdOrCtrl+I')] }, { label: '&Export', submenu: [] }, sep, item('Project Se&ttings…', 'project.settings', 'CmdOrCtrl+K'), sep, { role: 'quit', label: 'E&xit' }] },
    { label: '&Edit', submenu: [item(`&Undo${u ? ` ${safe(u)}` : ''}`, 'edit.undo', 'CmdOrCtrl+Z', !!u), item(`&Redo${r ? ` ${safe(r)}` : ''}`, 'edit.redo', 'CmdOrCtrl+Shift+Z', !!r), sep] },
    { label: '&Clip', submenu: [] },
    { label: 'E&ffects && Presets', submenu: [] },
    { label: '&Playback', submenu: [item('&Play / Pause', 'play.toggle'), item('&Loop', 'play.loop'), sep, item('Go to &Start', 'play.home'), item('Go to &End', 'play.end'), item('&Next Frame', 'play.next', '.'), item('P&revious Frame', 'play.prev', ',')] },
    { label: '&View', submenu: [item('&Fit in Window', 'view.fit', 'Shift+/'), item('&100%', 'view.actual', '/'), item('Zoom &In', 'view.in', 'Shift+.'), item('Zoom &Out', 'view.out', 'Shift+,'), sep, { label: '&Resolution', submenu: [item('&Full', 'view.quality-1', 'CmdOrCtrl+J'), item('&Half', 'view.quality-2', 'CmdOrCtrl+Shift+J'), item('&Quarter', 'view.quality-4', 'CmdOrCtrl+Shift+Alt+J')] }, sep, item(allCollapsed() ? 'E&xpand All' : '&Collapse All', 'view.collapse-all'), sep, item('Full &Screen', 'view.full-screen', 'F11')] },
    { label: 'E&xtensions', submenu: [] },
    { label: '&Window', submenu: [item('Agent &Backdoor', 'agent.toggle', 'CmdOrCtrl+Shift+L'), sep, { ...item('&Properties', 'window.properties'), type: 'checkbox', checked: openPanels().includes('properties') }, sep] },
  ];
}
let tops = [];
function place(tree, id, it, owner) {
  let list = tree;
  for (const part of it.path.split('/')) {
    // It was called Effect, and extensions may still say so.
    const name = list === tree && plain(part) === 'effect' ? 'effects & presets' : plain(part);
    let m = list.find((x) => x.submenu && plain(x.label) === name);
    if (!m) {
      m = { label: part, submenu: [] };
      const at = list === tree ? tree.findIndex((x) => plain(x.label) === 'window') : -1;
      if (at >= 0) list.splice(at, 0, m); else list.push(m);
    }
    list = m.submenu;
  }
  const entry = { label: it.label, id: it.command, ext: owner, ...(it.accelerator && { accelerator: String(it.accelerator) }), ...(pendingOf(owner) && { pending: true }) };
  try { if (typeof it.checked === 'function') { entry.type = 'checkbox'; entry.checked = !!it.checked(); } } catch { /* unticked */ }
  const can = it.enabled || commandRegistry.get(it.command)?.enabled;
  try { if (typeof can === 'function' && !can()) entry.enabled = false; } catch { entry.enabled = false; }
  const near = it.after || it.before, at = near ? list.findIndex((x) => x.id === near) : -1;
  if (at >= 0) list.splice(it.after ? at + 1 : at, 0, entry);
  else { if (it.separator && list.length) list.push(sep); list.push(entry); }
  if (it.top) tops.push([list, entry]);
}
// The user's own extensions are in Extensions too, wherever else their items are,
// unless they put themselves there. The shipped ones do it with menus.add.
function ownInExtensions(tree) {
  for (const x of extensionStatus()) {
    if (x.source === 'base' || x.status !== 'active') continue;
    const items = menuItems.entries().filter(([id]) => menuItems.ownerOf(id) === x.id).map(([, it]) => it);
    if (items.some((it) => plain(it.path).startsWith('extensions'))) continue;
    const path = `Extensions/${x.name.replace(/&/g, '&&').replace(/\//g, ' ')}`;
    for (const it of items) place(tree, it.command, { ...it, path, before: undefined, after: undefined, top: false }, x.id);
    for (const [id, p] of panelRegistry.entries()) if (panelRegistry.ownerOf(id) === x.id) place(tree, `window.${id}`, { path, label: String(p.label || p.name), command: `window.${id}` }, x.id);
  }
}
export function menuTree() {
  const tree = bones(), open = openPanels(), win = tree.find((x) => plain(x.label) === 'window').submenu;
  for (const [id, p] of panelRegistry.entries().sort((a, b) => plain(a[1].name).localeCompare(plain(b[1].name)))) {
    const owner = panelRegistry.ownerOf(id);
    win.push({ label: String(p.label || p.name), id: `window.${id}`, type: 'checkbox', checked: open.includes(id), ext: owner, ...(pendingOf(owner) && { pending: true }), ...(p.key && { accelerator: String(p.key) }) });
  }
  tops = [];
  for (const [id, it] of menuItems.entries()) place(tree, id, it, menuItems.ownerOf(id));
  ownInExtensions(tree);
  tree.find((x) => plain(x.label) === 'edit').submenu.push(sep, item('Pre&ferences…', 'edit.preferences', 'CmdOrCtrl+K'));
  // Items asked to be at the top of their menu go there, with a line under them.
  for (const [list, entry] of tops.reverse()) {
    list.splice(list.indexOf(entry), 1);
    list.unshift(entry);
    if (list[1] && list[1].type !== 'separator' && !tops.some(([, t]) => t === list[1])) list.splice(1, 0, sep);
  }
  return tidy(tree);
}
function tidy(list) {
  const kept = [];
  for (const x of list) {
    if (x.id && commandOff(x.id)) continue;
    if (x.submenu) { x.submenu = tidy(x.submenu); if (!x.submenu.length) continue; }
    if (x.type === 'separator' && (!kept.length || kept.at(-1).type === 'separator')) continue;
    kept.push(x);
  }
  if (kept.at(-1)?.type === 'separator') kept.pop();
  return kept;
}
// The keys on their own in the menus (no Ctrl or Alt), which the page handles
// itself (app.js): key -> command. Punctuation is by its place on the keyboard.
const PLACES = { '/': 'Slash', '.': 'Period', ',': 'Comma', '[': 'BracketLeft', ']': 'BracketRight', '=': 'Equal', '-': 'Minus', '`': 'Backquote' };
let bare = new Map();
export const keyCommand = (e) => bare.get(`${e.shiftKey ? 'Shift+' : ''}${Object.values(PLACES).includes(e.code) ? e.code : e.key.length === 1 ? e.key.toUpperCase() : e.key}`);
function takeKeys(list, out = new Map()) {
  for (const x of list) {
    if (x.submenu) takeKeys(x.submenu, out);
    else if (x.accelerator && !/CmdOrCtrl|Ctrl|Alt|^F\d+$/.test(x.accelerator)) { const shift = x.accelerator.startsWith('Shift+'), k = x.accelerator.replace('Shift+', ''); out.set(`${shift ? 'Shift+' : ''}${PLACES[k] || k}`, x.id); }
  }
  return out;
}
let last = '', queued = false;
export function refreshMenu() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    const tree = menuTree(), key = JSON.stringify(tree);
    if (key === last) return;
    last = key;
    bare = takeKeys(tree);
    window.bridge?.setMenu?.(tree);
  }, 30);
}
onOff(refreshMenu);
for (const r of [menuItems, panelRegistry, commandRegistry]) r.onChange(refreshMenu);
onChange((k) => { if (['doc', 'selection', 'open', 'style', 'view'].some((x) => k.has(x))) refreshMenu(); });
