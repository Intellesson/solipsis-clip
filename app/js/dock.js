// The panel dock, copied from Solipsis: buttons at the right in groups, each
// opening its panel as a flyout beside it. One panel per group is open at a
// time; dragged by its header, a panel floats, and goes back when dropped on
// the dock. Which are open and where is the user's, kept in the page's storage.
// Every panel comes from an extension, through the panels registry.

import { ID } from './brand.js';
import { panels as panelRegistry } from './registry.js';
import { refreshMenu } from './menus.js';
import { mark, onReview, waitingNote } from './review.js';
import { panelOff, agentOff, onOff } from './library-state.js';

const CORE_GROUPS = [];
const NAMES = {}, KEYS = {}, ICONS = {}, PARTS = {};

// The groups as they are now: the built-in ones without panels that went,
// then each extension panel in the group of its `group` panel, or on its own.
// The app's own group (Agent Backdoor, Extensions Library, Versions) is first.
function groups() {
  const have = new Set(panelRegistry.ids());
  const out = CORE_GROUPS.map((g) => g.filter((n) => have.has(n)));
  for (const [id, p] of panelRegistry.entries()) {
    if (p.core) continue;
    const g = p.group && out.find((x) => x.includes(p.group));
    if (g) g.push(id);
    else out.push([id]);
  }
  const own = out.findIndex((g) => g.includes('versions'));
  if (own > 0) out.unshift(...out.splice(own, 1));
  return out.map((g) => g.filter(available)).filter((g) => g.length);
}
// Every panel is offered in every document, unless it is off in the Tools Library.
function available(name) { return !panelOff(name); }
// The icon the dock draws for a panel, for the Tools Library.
export const panelIcon = (name) => iconOf(name);
let GROUPS = groups();
let order = GROUPS.flat();
const groupOf = (name) => GROUPS.find((g) => g.includes(name)) || [name];
const known = (name) => panelRegistry.has(name);
const nameOf = (name) => panelRegistry.get(name)?.name || NAMES[name] || name;
const iconOf = (name) => ICONS[name] || panelRegistry.get(name)?.icon || '';
const keyOf = (name) => KEYS[name] || String(panelRegistry.get(name)?.key || '').replace(/CmdOrCtrl/g, 'Ctrl');

const $ = (id) => document.getElementById(id);
const panelEl = (name) => document.querySelector(`.dock-panel[data-panel="${name}"]`);
const buttonEl = (name) => document.querySelector(`.dock-btn[data-dock="${name}"]`);

const open = new Set();
const floats = new Map();   // name -> { x, y }, the panels pulled out
let collapsed = false;
const KEY = `${ID}.dock`;
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const listeners = [];
const menus = {};   // panel name -> () => popup items

// A document mode may have its own Artboards panel (a page layout's Pages).
export const panelName = (name) => nameOf(name);
export const isOpen = (name) => open.has(name) && available(name);
export const openPanels = () => [...order.filter(isOpen), ...(propsCollapsed ? [] : ['properties'])];

// The Properties panel collapses, as Illustrator's does, with the » in its
// tab: its column goes, and a Properties button at the top of the dock
// brings it back. Window > Properties does either.
let propsCollapsed = false;
export function setPropertiesShown(on = propsCollapsed) {
  propsCollapsed = !on;
  document.body.classList.toggle('props-collapsed', propsCollapsed);
  requestAnimationFrame(layout);
  save();
}
export function onPanel(fn) { listeners.push(fn); }
export function setPanelMenu(name, fn) { menus[name] = fn; }


function apply(name) {
  const on = isOpen(name), el = panelEl(name);
  if (el) el.hidden = !on;
  for (const id of PARTS[name] || []) { const p = $(id); if (p) p.hidden = !on; }
  buttonEl(name)?.classList.toggle('active', on);
}

// Opens a panel, closing the other in its group.
export function showPanel(name) {
  if (!known(name) || !available(name)) return;
  const was = isOpen(name);
  for (const other of floats.has(name) ? [] : groupOf(name)) {
    if (other !== name && open.has(other) && !floats.has(other)) {
      const shown = isOpen(other);
      open.delete(other);
      apply(other);
      if (shown) tell(other, false);
    }
  }
  open.add(name);
  apply(name);
  raise(name);
  layout();
  if (!was) tell(name, true);
  save();
}

// Whether another panel holds name's place beside the dock.
const taken = (name) => !floats.has(name) && groupOf(name).some((o) => o !== name && open.has(o) && !floats.has(o));
export function closePanel(name) {
  if (!open.has(name)) return;
  const was = isOpen(name);
  open.delete(name);
  apply(name);
  layout();
  if (was) tell(name, false);
  save();
}

export const togglePanel = (name) => (isOpen(name) ? closePanel(name) : showPanel(name));

function tell(name, on) {
  for (const fn of listeners) fn(name, on);
  if (on) renderOne(name);
}

// An extension panel's render(), kept from breaking the app.
function renderOne(name) {
  const p = panelRegistry.get(name);
  if (p?.core || typeof p?.render !== 'function') return;
  try { p.render(); } catch (err) { console.error(`The ${nameOf(name)} panel failed to draw:`, err); }
}
// After each change: the open extension panels draw again (app.js).
export function renderExtensionPanels() {
  for (const name of order) if (isOpen(name)) renderOne(name);
}

export function setCollapsed(on) {
  collapsed = !!on;
  document.body.classList.toggle('dock-collapsed', collapsed);
  $('dock-collapse').title = collapsed ? 'Expand Panels' : 'Collapse to Icons';
  requestAnimationFrame(layout);
  save();
}

// View > Collapse All: every panel away and the dock to icons. The next time, what
// was open comes back.
let before = null;
export const allCollapsed = () => collapsed && !openPanels().length;
export function collapseAll() {
  if (allCollapsed()) {
    const was = before || { open: [], wide: true };
    before = null;
    setCollapsed(!was.wide);
    for (const n of was.open) if (n === 'properties') setPropertiesShown(true); else showPanel(n);
    return;
  }
  before = { open: openPanels(), wide: !collapsed };
  for (const n of before.open) if (n === 'properties') setPropertiesShown(false); else closePanel(n);
  setCollapsed(true);
}

// Remembers the dock for next time, and ticks the Window menu.
let loaded = false;
// Saved open panels whose extension hasn't been loaded (yet): they open when it is.
let waiting = new Set();
function save() {
  if (!loaded) return;
  const kept = [...open, ...waiting].filter((name) => panelRegistry.get(name)?.remember !== false);
  try { localStorage.setItem(KEY, JSON.stringify({ open: kept, collapsed, propsCollapsed, floats: Object.fromEntries(floats) })); } catch { /* not kept */ }
  refreshMenu();
}

// Places the open flyouts: each to the left of the dock, level with its
// button, inside the window; one that would cover another moves further left.
// A flyout whose contents grow (a list filling in) is placed again, so it
// stays inside the window instead of running off the bottom.
let sized = null;
function followSize(el) {
  if (!el) return;
  sized ||= new ResizeObserver(() => requestAnimationFrame(layout));
  sized.observe(el);
}

export function layout() {
  const dock = $('dock');
  if (!dock) return;
  const d = dock.getBoundingClientRect(), H = window.innerHeight, W = window.innerWidth;
  const placed = [];
  for (const name of order) {
    const el = panelEl(name);
    if (!el || el.hidden) continue;
    el.style.maxHeight = `${Math.max(120, H - 8)}px`;
    const at = floats.get(name);
    if (at) {
      // Its header stays where it can be taken hold of.
      el.style.left = `${Math.max(60 - el.offsetWidth, Math.min(at.x, W - 60))}px`;
      el.style.top = `${Math.max(0, Math.min(at.y, H - 24))}px`;
      continue;
    }
    const r = el.getBoundingClientRect(), b = buttonEl(name).getBoundingClientRect();
    const top = Math.max(4, Math.min(b.top - 1, H - r.height - 4));
    let right = d.left - 1;
    for (let tries = 0; tries < 20; tries++) {
      const hit = placed.find((p) => p.left < right && p.right > right - r.width && p.top < top + r.height && p.bottom > top);
      if (!hit) break;
      right = hit.left - 3;
    }
    const left = Math.max(4, Math.min(right - r.width, W - r.width - 4));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    placed.push({ left, right: left + r.width, top, bottom: top + r.height });
  }
}

let front = 0;
function raise(name) { const el = panelEl(name); if (el) el.style.zIndex = ++front; }

// Puts a floating panel back beside its button.
function tuck(name) {
  floats.delete(name);
  panelEl(name)?.classList.remove('floating');
  showPanel(name);
}

function dragPanel(name, el, head) {
  let from = null, moved = false;
  const over = (e) => { const d = $('dock').getBoundingClientRect(); return e.clientX >= d.left && e.clientX <= d.right && e.clientY >= d.top && e.clientY <= d.bottom; };
  const end = () => { from = null; $('dock').classList.remove('taking'); };
  el.addEventListener('pointerdown', () => raise(name), true);
  head.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button')) return;
    const r = el.getBoundingClientRect();
    from = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top };
    moved = false;
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (!from || (!moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 4)) return;
    moved = true;
    floats.set(name, { x: Math.round(e.clientX - from.dx), y: Math.round(e.clientY - from.dy) });
    el.classList.add('floating');
    $('dock').classList.toggle('taking', over(e));
    layout();
  });
  head.addEventListener('pointerup', (e) => {
    const drop = from && moved;
    end();
    if (!drop) return;
    if (over(e)) tuck(name); else save();
  });
  head.addEventListener('pointercancel', () => { end(); save(); });
  head.addEventListener('dblclick', (e) => { if (!e.target.closest('button') && floats.has(name)) tuck(name); });
}

const PROPS_ICON = '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>';
const svg = (inner) => `<svg viewBox="0 0 24 24">${inner}</svg>`;

// The Agent Backdoor isn't a flyout (it has a column of its own beside the
// canvas), but it has a button here too, above Versions, so it is at hand.
const BACKDOOR_ICON = '<path d="M4 5h16v11H10l-4.5 3.5V16H4z"/><path d="M8.5 8.5l2.5 2-2.5 2M13 12.5h3"/>';
// The Extensions Library (a modal, extensions-library.js) sits under it.
const LIBRARY_ICON = '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13v7M13 16.5h7"/>';
// And the Tools Library (tools-library.js) under that.
const TOOLS_ICON = '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-3-1-1-3z"/>';
const THEMES_ICON = '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.9s-1-1.4-1-2.4 1-1.7 2.2-1.7H17a3.5 3.5 0 0 0 3.5-3.6c0-4.2-3.8-7.4-8.5-7.4z"/><circle cx="7.5" cy="11.5" r="1.2" class="solid"/><circle cx="10.5" cy="7.5" r="1.2" class="solid"/><circle cx="15" cy="7.8" r="1.2" class="solid"/>';
// The colours of a bismuth crystal, for the Agent Backdoor's icon (styles.css .dock-home).
const BISMUTH = '<defs><linearGradient id="bismuth" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21"><stop offset="0" stop-color="#f2c35b"/><stop offset=".35" stop-color="#f0709c"/><stop offset=".65" stop-color="#a77bf5"/><stop offset="1" stop-color="#35c6d4"/></linearGradient></defs>';
const backdoorButton = () => (agentOff() ? '' : `<button class="dock-btn" id="dock-backdoor" title="Agent Backdoor (Ctrl+Shift+L)">${svg(BISMUTH + BACKDOOR_ICON)}<span>Agent Backdoor</span></button>`)
  + `<button class="dock-btn" id="dock-library" title="Extensions Library">${svg(LIBRARY_ICON)}<span>Extensions Library</span></button>`
  + `<button class="dock-btn" id="dock-tools" title="Tools Library">${svg(TOOLS_ICON)}<span>Tools Library</span></button>`
  + `<button class="dock-btn" id="dock-themes" title="Themes Library">${svg(THEMES_ICON)}<span>Themes Library</span></button>`;

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The buttons, in their groups. Run again whenever panels come or go.
function drawButtons() {
  const dock = $('dock');
  GROUPS = groups();
  order = GROUPS.flat();
  dock.querySelectorAll('.dock-group').forEach((g) => g.remove());
  const home = GROUPS.find((g) => g.includes('versions'));
  const group = (g, html) => `<div class="dock-group${g === home || !g.length ? ' dock-home' : ''}"><div class="dock-grip"></div>${html}</div>`;
  dock.insertAdjacentHTML('beforeend', (home ? '' : group([], backdoorButton())) + GROUPS.map((g) => group(g, (g === home ? backdoorButton() : '') + g.map((name) => {
    const key = keyOf(name);
    return `<button class="dock-btn" data-dock="${esc(name)}" title="${esc(nameOf(name))}${key ? ` (${esc(key)})` : ''}">${svg(iconOf(name))}<span>${esc(panelName(name))}</span></button>`;
  }).join(''))).join(''));
  for (const name of order) apply(name);
  markPanels();
}

// Marks the buttons and flyouts of panels whose extension has a change waiting (review.js).
function markPanels() {
  for (const name of order) {
    const owner = panelRegistry.ownerOf(name) === 'core' ? `panel:${name}` : panelRegistry.ownerOf(name);
    mark(buttonEl(name), owner);
    mark(panelEl(name), owner);
  }
  // Changes glows while something waits to be approved or updated.
  const b = buttonEl('changes'), note = waitingNote();
  if (b) {
    b.toggleAttribute('data-flag', !!note);
    b.title = note ? `${nameOf('changes')}: ${note}` : nameOf('changes');
  }
}

// An extension panel's flyout, made when it is registered and handed to its mount().
function makePanel(name) {
  const el = document.createElement('section');
  const fill = !!panelRegistry.get(name).fill;
  el.className = fill ? 'dock-panel list' : 'dock-panel';
  el.dataset.panel = name;
  el.hidden = true;
  el.innerHTML = `<div class="dp-body${fill ? ' dp-fill' : ''}"></div>`;
  $('flyouts').append(el);
  addHeader(name, el);
  followSize(el);
  try {
    panelRegistry.get(name).mount?.(el.querySelector('.dp-body'));
  } catch (err) {
    console.error(`The ${nameOf(name)} panel failed to start:`, err);
  }
}

// Brings the dock up to date with the registry: flyouts for new extension
// panels, none for ones that went, and the buttons drawn again.
function syncPanels() {
  for (const el of document.querySelectorAll('#flyouts .dock-panel')) {
    const name = el.dataset.panel;
    if (known(name)) continue;
    if (open.delete(name)) waiting.add(name);
    el.remove();
  }
  for (const [name, p] of panelRegistry.entries()) {
    if (p.core || panelEl(name)) continue;
    makePanel(name);
    if (typeof p.menu === 'function') menus[name] = p.menu;
    // A panel registered with remember: false always starts closed.
    if (waiting.delete(name) && p.remember !== false && !taken(name)) open.add(name);
  }
  drawButtons();
  showMenus();
  layout();
}

// Each flyout's header: its name, its menu if it has one, and » to close it.
function addHeader(name, el) {
  const head = document.createElement('header');
    head.className = 'dp-head';
    head.innerHTML = `<span class="dp-title">${esc(nameOf(name))}</span><span class="grow"></span>`
      + `<button class="ic dp-menu" title="Panel menu" hidden>${'<svg viewBox="0 0 16 16"><path d="M3 4.5h10M3 8h10M3 11.5h10"/></svg>'}</button>`
      + `<button class="ic dp-close" title="Collapse to icon">${'<svg viewBox="0 0 16 16"><path d="M4 4l4 4-4 4M9 4l4 4-4 4"/></svg>'}</button>`;
    el.prepend(head);
    head.querySelector('.dp-close').addEventListener('click', () => {
      floats.delete(name);
      el.classList.remove('floating');
      closePanel(name);
    });
    el.classList.toggle('floating', floats.has(name));
    dragPanel(name, el, head);
    head.querySelector('.dp-menu').addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      import('./popup.js').then(({ popup }) => popup(r.left, r.bottom + 2, menus[name]()));
    });
}

let redraw = false;
export function bindDock() {
  const dock = $('dock');
  dock.innerHTML = `<div class="dock-head"><button id="dock-collapse" title="Collapse to Icons">${svg('<path d="M10 7l-5 5 5 5M17 7l-5 5 5 5"/>')}</button></div>
    <div class="dock-props"><button class="dock-btn" id="dock-props" title="Properties">${svg(PROPS_ICON)}<span>Properties</span></button></div>`;
  $('dock-props').addEventListener('click', () => setPropertiesShown(true));
  document.querySelector('#properties .props-tab').insertAdjacentHTML('beforeend',
    `<button id="props-collapse" title="Collapse Properties">${svg('<path d="M7 7l5 5-5 5M14 7l5 5-5 5"/>')}</button>`);
  $('props-collapse').addEventListener('click', () => setPropertiesShown(false));
  drawButtons();
  dock.addEventListener('click', (e) => {
    const b = e.target.closest('.dock-btn');
    if (b?.id === 'dock-backdoor') import('./claude.js').then((m) => m.toggleBackdoor());
    else if (b?.id === 'dock-library') import('./commands.js').then((m) => m.run('extensions.library'));
    else if (b?.id === 'dock-tools') import('./commands.js').then((m) => m.run('tools.library'));
    else if (b?.id === 'dock-themes') import('./commands.js').then((m) => m.run('themes.library'));
    else if (b?.dataset.dock) togglePanel(b.dataset.dock);
  });
  $('dock-collapse').addEventListener('click', () => setCollapsed(!collapsed));
  // What the user had last time; Layers alone the first time, as before the dock.
  const start = kept();
  for (const [name, at] of Object.entries(start.floats || {})) if (Number.isFinite(at?.x) && Number.isFinite(at?.y)) floats.set(name, { x: at.x, y: at.y });
  for (const name of order) { addHeader(name, panelEl(name)); followSize(panelEl(name)); }
  for (const name of Array.isArray(start.open) ? start.open : []) {
    if (typeof name !== 'string') continue;
    if (!known(name)) { waiting.add(name); continue; }
    if (!open.has(name) && !taken(name)) open.add(name);
  }
  collapsed = !!start.collapsed;
  document.body.classList.toggle('dock-collapsed', collapsed);
  propsCollapsed = !!start.propsCollapsed;
  document.body.classList.toggle('props-collapsed', propsCollapsed);
  $('dock-collapse').title = collapsed ? 'Expand Panels' : 'Collapse to Icons';
  for (const name of order) apply(name);
  loaded = true;
  panelRegistry.onChange(() => {
    if (redraw) return;
    redraw = true;
    queueMicrotask(() => { redraw = false; syncPanels(); });
  });
  if (panelRegistry.values().some((p) => !p.core)) syncPanels();
  onReview(markPanels);
  // Turned off or on in the Tools Library: a panel that was open is again when it comes back.
  onOff(() => {
    const was = order.filter((n) => open.has(n));
    drawButtons();
    for (const n of panelRegistry.ids()) if (open.has(n) && was.includes(n) !== order.includes(n)) { apply(n); tell(n, order.includes(n)); }
    layout();
    refreshMenu();
  });
  window.addEventListener('resize', layout);
  // A scroll bar, and room for it, while the buttons don't all fit (styles.css
  // body.dock-scrolls): whenever the dock, or what is in it, changes size.
  const fits = new ResizeObserver(() => document.body.classList.toggle('dock-scrolls', dock.scrollHeight > dock.clientHeight + 1));
  const watch = () => { fits.disconnect(); for (const el of [dock, ...dock.children]) fits.observe(el); };
  new MutationObserver(watch).observe(dock, { childList: true });
  watch();
  // The dock is as wide as its names, so a new interface font or size moves it.
  new ResizeObserver(() => layout()).observe(dock);
  // The dock moves when a column beside it opens or closes (Properties, the
  // Agent Backdoor) without changing size: the canvas does change size.
  new ResizeObserver(() => layout()).observe(document.querySelector('main'));
}

// Shows the menu buttons of panels that have menus (after panels.js set them).
export function showMenus() {
  for (const name of Object.keys(menus)) {
    const b = panelEl(name)?.querySelector('.dp-menu');
    if (b) b.hidden = false;
  }
}
