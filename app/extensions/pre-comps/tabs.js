// The tabs over the timeline: the whole project, then each pre-comp that has been
// opened. The one that is on the timeline is lit. A tab is the way to a pre-comp:
// the ids of the clips it is reached through, outermost first.

import { ed, changed, checkpoint, enter, leave } from '/js/editor.js';
import { findClip } from '/js/model.js';
import { pause } from '/js/player.js';
import { popup } from '/js/popup.js';
import { keep } from '/js/reload.js';
import { el } from '/js/controls.js';
import { fitAll } from '../timeline/index.js';

let tabs = [], bar = null, shown = '', editing = false, kept = -Infinity;
const places = new Map();   // how the timeline was scrolled and zoomed in each
const keyOf = (way) => way.join('/');
// The clip a way leads to, or null when it is gone.
function at(way) { let p = ed.whole, c = null; for (const id of way) { c = findClip(p, id)?.clip; if (!c?.comp) return null; p = c.comp; } return c; }
// Every pre-comp there is, with the way to it; titles are edited in Properties.
function all(p = ed.whole, way = []) { return p.tracks.flatMap((t) => t.clips).filter((c) => c.comp && !c.ext?.title).flatMap((c) => [{ way: [...way, c.id], c }, ...all(c.comp, [...way, c.id])]); }

export function go(way) {
  if (keyOf(way) === keyOf(ed.inside) || (way.length && !at(way))) return false;
  if (ed.playing) pause();
  places.set(keyOf(ed.inside), { ...ed.timeline });
  let same = 0; while (same < way.length && way[same] === ed.inside[same]) same++;
  if (ed.inside.length > same) leave(same);
  for (const id of way.slice(same)) enter(id);
  const had = places.get(keyOf(way));
  if (had) { Object.assign(ed.timeline, had); changed('view'); } else if (way.length) requestAnimationFrame(fitAll);
  return true;
}
export const tabCount = () => tabs.length;
export function step(by) {
  const ways = [[], ...tabs], n = ways.findIndex((w) => keyOf(w) === keyOf(ed.inside));
  return go(ways[(n + by + ways.length) % ways.length]);
}
// Closes a tab; the one on the timeline gives way to the tab before it.
export function shut(way) {
  const n = tabs.findIndex((w) => keyOf(w) === keyOf(way));
  if (n < 0) return;
  if (keyOf(way) === keyOf(ed.inside)) go(tabs[n - 1] || []);
  tabs.splice(n, 1); places.delete(keyOf(way)); draw();
}
// Out of the pre-comp that is open, to what it is in.
export function back() {
  const way = ed.inside; if (!way.length) return false;
  go(way.slice(0, -1)); tabs = tabs.filter((w) => keyOf(w) !== keyOf(way)); places.delete(keyOf(way)); draw();
  return true;
}

function rename(way, tab) {
  const what = () => (way.length ? at(way) : ed.whole), name = tab.querySelector('.pc-name'), was = what().name, field = el('input', 'pc-field');
  let done = false;
  field.value = was; field.maxLength = 200; field.spellcheck = false; field.setAttribute('aria-label', 'Composition Name');
  const end = (keepIt) => {
    if (done) return; done = true; editing = false;
    const to = field.value.trim(); field.replaceWith(name);
    if (keepIt && to && to !== was && what()) { checkpoint('Rename Composition'); what().name = to; changed('doc'); }
    draw();
  };
  field.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(e.key === 'Enter'); } });
  field.addEventListener('blur', () => end(true));
  editing = true; name.replaceWith(field); field.focus(); field.select();
}
function tabOf(way, name) {
  const tab = el('div', 'pc-tab'), label = el('button', 'pc-name', name);
  tab.dataset.way = keyOf(way); label.type = 'button';
  // What it is in, for two of the same name.
  label.title = [ed.whole.name, ...way.map((_id, i) => at(way.slice(0, i + 1)).name)].join(' › ');
  label.addEventListener('click', () => go(way)); label.addEventListener('dblclick', () => rename(way, tab));
  tab.append(label);
  if (way.length) { const x = el('button', 'pc-x', '×'); x.type = 'button'; x.title = 'Close'; x.setAttribute('aria-label', `Close ${name}`); x.addEventListener('click', () => shut(way)); tab.append(x); }
  tab.addEventListener('auxclick', (e) => { if (e.button === 1 && way.length) shut(way); });
  tab.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const others = tabs.filter((w) => keyOf(w) !== keyOf(way));
    popup(e.clientX, e.clientY, [['Rename', () => rename(way, tab)], null, ['Close', way.length ? () => shut(way) : null], ['Close Others', others.length ? () => { go(way); tabs = tabs.filter((w) => keyOf(w) === keyOf(way)); draw(); } : null]]);
  });
  return tab;
}
function draw() {
  if (editing) return;
  tabs = tabs.filter(at);
  if (ed.inside.length && at(ed.inside) && !tabs.some((w) => keyOf(w) === keyOf(ed.inside))) tabs.push([...ed.inside]);
  const tl = document.querySelector('.tl'), any = tabs.length || all().length;
  if (!tl || !any) { bar?.remove(); bar = null; return; }
  if (!bar?.isConnected) { bar = el('div', 'pc-tabs'); tl.before(bar); shown = ''; }
  const list = [[[], ed.whole.name], ...tabs.map((w) => [w, at(w).name])], now = JSON.stringify([list, tabs.map((w) => w.map((_id, i) => at(w.slice(0, i + 1)).name))]);
  // Kept as they are while nothing about them changed, so a double-click finds the same tab twice.
  if (now !== shown) {
    shown = now;
    const more = el('button', 'pc-more', '+'); more.type = 'button'; more.title = 'Open a Composition';
    more.addEventListener('click', () => {
      const r = more.getBoundingClientRect(), closed = all().filter(({ way }) => !tabs.some((w) => keyOf(w) === keyOf(way)));
      popup(r.left, r.bottom, closed.length ? closed.map(({ way, c }) => [`${'   '.repeat(way.length - 1)}${c.name}`, () => go(way)]) : [['All Open', null]]);
    });
    bar.replaceChildren(...list.map(([w, name]) => tabOf(w, name)), more);
  }
  for (const t of bar.querySelectorAll('.pc-tab')) { const on = t.dataset.way === keyOf(ed.inside); if (on && !t.classList.contains('on')) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); t.classList.toggle('on', on); }
}

export function bindTabs(api) {
  keep('pre-comps', { save: () => ({ tabs }), restore: (s) => { if (Array.isArray(s?.tabs)) { tabs = s.tabs.filter((w) => Array.isArray(w) && w.length); kept = performance.now(); draw(); } } });
  api.onChange((k) => {
    // Another project: its clips may have the same ids. Not the one a reload has just brought back.
    if (k.has('open') && performance.now() - kept > 1000) { tabs = []; places.clear(); }
    if (['inside', 'open', 'doc', 'style'].some((x) => k.has(x))) draw();
  });
  api.onDispose(() => { bar?.remove(); bar = null; });
}
