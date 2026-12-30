// The Effects & Presets menu, its list as a panel to search and drag from, and
// the Effects section in Properties, which makes its rows from each effect's own settings.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { effects, transitions, audioEffects } from '/js/registry.js';
import { addEffect, addTransition, whyNot } from '/js/apply.js';
import { nextId } from '/js/model.js';
import { control, el } from '/js/controls.js';
import { popup } from '/js/popup.js';
import { setPropertiesShown, showPanel } from '/js/dock.js';

let list, search, copied = null;
const shut = new Set();
const groups = () => {
  const out = new Map(), put = (g, kind, d) => { if (!out.has(g)) out.set(g, []); out.get(g).push([kind, d]); };
  for (const [k, d] of effects.entries()) put(d.category || 'Other', k, d);
  for (const [k, d] of transitions.entries()) put('Transitions', k, d);
  for (const [k, d] of audioEffects.entries()) put('Audio', k, d);
  return [...out].sort((a, b) => a[0].localeCompare(b[0])).map(([g, l]) => [g, l.sort((a, b) => a[1].name.localeCompare(b[1].name))]);
};
// A transition and an effect may share a kind (Glitch), so which it is goes along.
const give = (kind, move) => { if (move) { const c = selectedClips()[0]; addTransition(kind, c, c && ed.t > c.at + c.length / 2); } else addEffect(kind); };
// Expand All and Collapse All, in the panel and over a clip's effects. ids(): what they work on.
const ALL = [['Expand All', 'M6 8l4-4 4 4M6 12l4 4 4-4', false], ['Collapse All', 'M6 4l4 4 4-4M6 16l4-4 4 4', true]];
const allButtons = (ids, after) => ALL.map(([name, d, away]) => {
  const b = el('button', 'ic fx-all');
  b.type = 'button'; b.title = name; b.setAttribute('aria-label', name);
  b.innerHTML = `<svg viewBox="0 0 20 20"><path d="${d}"/></svg>`;
  b.addEventListener('click', () => { for (const id of ids()) if (away) shut.add(id); else shut.delete(id); after(); });
  return b;
});
// Why the one clicked didn't go on, beside it for a moment.
function tell(row, text) {
  list.querySelector('.fx-why')?.remove();
  const n = el('div', 'fx-why', text); n.setAttribute('role', 'status'); row.after(n); n.scrollIntoView({ block: 'nearest' });
  clearTimeout(tell.t); tell.t = setTimeout(() => n.remove(), 6000);
}
function click(row) {
  const { kind } = row.dataset, clips = selectedClips(), move = !!row.dataset.move;
  list.querySelector('.fx-why')?.remove();
  if (!clips.length) tell(row, 'Select a clip first.');
  else if (!move && clips.every((c) => whyNot(kind, c))) tell(row, whyNot(kind, clips[0]));
  give(kind, move);
}
function draw() {
  if (!list) return;
  const q = search.value.trim().toLowerCase();
  for (const b of list.parentElement?.querySelectorAll('.fx-all') || []) b.disabled = !!q;   // a search shows all it finds
  list.replaceChildren(...groups().flatMap(([g, items]) => {
    const some = items.filter(([, d]) => `${d.name} ${g}`.toLowerCase().includes(q));
    if (!some.length) return [];
    const box = el('details'), head = el('summary', '', g);
    box.open = !!q || !shut.has(g);
    box.addEventListener('toggle', () => { if (search.value) return; if (box.open) shut.delete(g); else shut.add(g); });
    box.append(head, ...some.map(([kind, d]) => { const r = el('div', 'fx-item', d.name); r.draggable = true; r.dataset.kind = kind; if (g === 'Transitions') r.dataset.move = 'yes'; if (d.tip) r.title = d.tip; return r; }));
    return [box];
  }));
}

// ---------- on the clip ----------
let body, made = [], key = '', seen = null;
// Properties open, at the effect with this id.
function toView(id) {
  setPropertiesShown(true);
  setTimeout(() => { const el_ = body.querySelector(`.fx[data-id="${id}"]`), box = document.getElementById('properties'); if (!el_) return; shut.delete(`fx:${id}`); el_.classList.remove('shut'); box.scrollTop += el_.getBoundingClientRect().top - box.getBoundingClientRect().top - (box.querySelector('.props-tab')?.offsetHeight || 0); });
}
const defOf = (e) => effects.get(e.kind) || audioEffects.get(e.kind);
function rebuild(clip) {
  made = [];
  const bar = el('div', 'fx-bar');
  bar.append(...allButtons(() => clip.effects.map((e) => `fx:${e.id}`), () => { for (const f of body.querySelectorAll('.fx')) f.classList.toggle('shut', shut.has(`fx:${f.dataset.id}`)); }));
  body.replaceChildren(...(clip.effects.length > 1 ? [bar] : []), ...clip.effects.map((e, i) => {
    const def = defOf(e), box = el('div', 'fx'), head = el('div', 'fx-head'), on = el('button', `fx-on${e.on ? ' on' : ''}`, 'fx'), name = el('button', 'fx-name', def?.name || `${e.kind} (missing)`), more = el('button', 'ic', '⋯');
    const at = () => selectedClips()[0]?.effects.find((x) => x.id === e.id), act = (label, fn) => () => { const c = selectedClips()[0], x = at(); if (!x) return; checkpoint(label); fn(c, x); changed('doc'); };
    on.title = e.on ? 'Turn Off' : 'Turn On'; on.addEventListener('click', act(e.on ? 'Turn Off Effect' : 'Turn On Effect', (_c, x) => { x.on = !x.on; }));
    name.addEventListener('click', () => { const k = `fx:${e.id}`; if (shut.has(k)) shut.delete(k); else shut.add(k); box.classList.toggle('shut'); });
    more.title = 'Effect Options';
    more.addEventListener('click', () => { const r = more.getBoundingClientRect(); popup(r.left, r.bottom, [
      ['Reset', def ? act('Reset Effect', (_c, x) => { x.params = Object.fromEntries(Object.entries(def.params || {}).map(([k, d]) => [k, structuredClone(d.value)])); }) : null], ['Copy', () => { copied = structuredClone(at()); }], ['Duplicate', act('Duplicate Effect', (c, x) => { const n = structuredClone(x); n.id = nextId(ed.project, 'e'); c.effects.splice(i + 1, 0, n); })], null,
      ['Move Up', i ? act('Move Effect', (c) => { c.effects.splice(i - 1, 0, ...c.effects.splice(i, 1)); }) : null], ['Move Down', i < clip.effects.length - 1 ? act('Move Effect', (c) => { c.effects.splice(i + 1, 0, ...c.effects.splice(i, 1)); }) : null], null, ['Remove', act('Remove Effect', (c) => { c.effects.splice(i, 1); })]]); });
    head.append(on, name, more); box.append(head);
    if (shut.has(`fx:${e.id}`)) box.classList.add('shut');
    const rows = el('div', 'fx-rows');
    for (const [k, d] of Object.entries(def?.params || {})) {
      if (d.hidden) continue;
      const row = control({ ...d, holders: () => { const c = selectedClips()[0], x = at(); return x ? [[x.params, k, c]] : []; }, original: true, pick: d.pick });
      if (d.when) { const draw = row.render; row.render = (force) => { const x = at(); row.el.hidden = !!x && !d.when(x.params); draw(force); }; }
      rows.append(row.el); made.push(row);
    }
    box.dataset.id = e.id;
    box.append(rows);
    return box;
  }));
}
export function activate(api) {
  api.css('effects.css');
  api.panels.add({
    id: 'effects', name: 'Effects & Presets', label: 'E&ffects && Presets', fill: true,
    icon: '<path d="M10 4l1.6 4.400L16 10l-4.400 1.600L10 16l-1.600-4.400L4 10l4.400-1.600z"/><path d="M18 14l.9 2.100L21 17l-2.100.9L18 20l-.9-2.100L15 17l2.100-.9z"/>',
    mount(b) {
      const top = el('div', 'pp-top'); search = el('input', 'search'); search.type = 'search'; search.placeholder = 'Search'; search.setAttribute('aria-label', 'Search');
      top.append(search, ...allButtons(() => groups().map(([g]) => g), draw)); list = el('div', 'fx-list'); b.append(top, list);
      search.addEventListener('input', draw);
      // A double-click is one click too, not two effects.
      list.addEventListener('click', (e) => { const r = e.target.closest('.fx-item'); if (r && e.detail < 2) click(r); });
      list.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-effect', `${e.target.dataset.move ? 'transition/' : ''}${e.target.dataset.kind}`); e.dataTransfer.effectAllowed = 'copy'; });
      draw();
    },
  });
  api.commands.add('effects.search', () => { showPanel('effects'); search?.focus(); search?.select(); }, { label: '&Search…', menu: 'Effects && Presets', top: true });
  api.properties.add({
    // First, since it is what was just added or is being worked on.
    id: 'effects', group: 'effects', order: 10, when: (clips) => clips.length === 1,
    applied: ([c]) => c.effects.length > 0,
    // What Add offers.
    adds: () => [...(copied ? [['Paste Effect', () => { checkpoint('Paste Effect'); for (const c of selectedClips()) c.effects.push({ ...structuredClone(copied), id: nextId(ed.project, 'e') }); changed('doc'); }], null] : []), ...groups().filter(([g]) => g !== 'Transitions').map(([g, items]) => [g, null, items.map(([kind, d]) => [d.name, () => addEffect(kind)])])],
    mount(b) { body = b; key = ''; },
    render([clip]) {
      const now = JSON.stringify([clip.id, clip.effects.map((e) => [e.id, e.kind, e.on, !!defOf(e)])]);
      if (now !== key) { key = now; rebuild(clip); }
      for (const r of made) r.render();
    },
  });
  // One just added comes into sight with its settings open.
  api.onChange(() => {
    const [clip, more] = selectedClips();
    if (!clip || more) { seen = null; return; }
    const ids = clip.effects.map((e) => e.id), fresh = seen?.clip === clip.id ? ids.findLast((id) => !seen.ids.includes(id)) : null;
    seen = { clip: clip.id, ids };
    if (fresh) toView(fresh);
  });
  api.commands.add('effect.controls', () => { const c = selectedClips()[0]; if (c?.effects.length) toView(c.effects[0].id); else setPropertiesShown(true); }, { label: 'Effect Controls', menu: 'Window', accelerator: 'F3', enabled: () => ed.sel.size === 1 });
  // Every effect and transition is in the menu, under its kind.
  const offs = new Map();
  const menus = () => {
    for (const [k, d] of [...effects.entries(), ...audioEffects.entries()]) if (!offs.has(k)) offs.set(k, api.commands.add(`effect.${k}`, () => addEffect(k), { label: `${d.name}`.replace(/&/g, '&&'), menu: `Effects && Presets/${(audioEffects.has(k) ? 'Audio' : d.category || 'Other').replace(/&/g, '&&')}`, enabled: () => ed.sel.size > 0 }));
    for (const [k, d] of transitions.entries()) if (!offs.has(`transition/${k}`)) offs.set(`transition/${k}`, api.commands.add(`transition.${k}`, () => give(k, true), { label: `${d.name}`.replace(/&/g, '&&'), menu: 'Effects && Presets/Transitions', enabled: () => ed.sel.size === 1 }));
    for (const [k, off] of offs) if (k.startsWith('transition/') ? !transitions.has(k.slice(11)) : !effects.has(k) && !audioEffects.has(k)) { off(); offs.delete(k); }
  };
  menus();
  let later = 0;
  for (const r of [effects, audioEffects, transitions]) api.onDispose(r.onChange(() => { clearTimeout(later); later = setTimeout(() => { menus(); draw(); }, 20); }));
}
