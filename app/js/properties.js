// The Properties panel: a section for each thing the selected clips have, in
// the order extensions added them (api.properties), in three groups: Effects (group:
// 'effects': keys, blurs), Properties (all else: the clip's own place, speed,
// sound, masks) and Transitions (group: 'transitions').
//
// Only what is applied shows. A section with applied(clips) is there when that
// is true, or once it is put there with Add, and then stays until something
// else is selected, so a value going back to its start doesn't take the section
// away from under the pointer. Its × takes it off the clips with clear(clips).
// One without applied() always shows: it is what the clip is (Text, a shape).
// adds(clips) gives its group's Add more to offer (the effects, the transitions).

import { sections } from './registry.js';
import { selectedClips, onChange, ed, checkpoint, changed } from './editor.js';
import { popup } from './popup.js';
import { mark, onReview } from './review.js';

const box = document.getElementById('properties'), made = new Map();
let shown = new Set(), shownFor = '', shownIn = null;
const ask = (def, what, clips, or) => { try { return def[what](clips); } catch (err) { console.error(`${def.title}:`, err); return or; } };
function sync() {
  for (const [id, m] of made) if (sections.get(id) !== m.def) { m.el.remove(); made.delete(id); }
  for (const [id, def] of sections.entries().sort((a, b) => (a[1].order ?? 50) - (b[1].order ?? 50))) {
    let m = made.get(id);
    if (!m) {
      const el = document.createElement('div');
      el.className = 'psec'; el.hidden = true;
      if (def.title) el.innerHTML = '<h3></h3>'; if (def.title) el.firstChild.textContent = def.title;
      if (def.title && def.applied && def.clear) {
        const x = Object.assign(document.createElement('button'), { type: 'button', className: 'ic psec-off', title: `Remove ${def.title}`, textContent: '×' });
        x.addEventListener('click', () => { const clips = selectedClips(), had = def.applied(clips); shown.delete(id); if (had) { checkpoint(`Remove ${def.title}`); def.clear(clips); } changed(had ? 'doc' : 'selection'); });
        el.firstChild.append(x);
      }
      const body = document.createElement('div');
      el.append(body);
      try { def.mount?.(body); } catch (err) { console.error(`${def.title}:`, err); }
      made.set(id, m = { def, el, body });
    }
    groups[groupOf(def)].el.append(m.el);
    mark(m.el, sections.ownerOf(id));
  }
  draw(new Set(['selection']));
}
const NAMES = { video: 'Video', image: 'Picture', audio: 'Sound' };
function draw(kinds) {
  const clips = selectedClips();
  document.getElementById('props-kind').textContent = !clips.length ? ed.project.name : clips.length > 1 ? `${clips.length} Clips` : clips[0].name || NAMES[clips[0].kind] || clips[0].kind;
  const now = clips.map((c) => c.id).join();
  if (now !== shownFor || ed.project !== shownIn) { shown = new Set(); shownFor = now; shownIn = ed.project; }
  for (const g of Object.values(groups)) g.el.hidden = !clips.length;
  for (const [id, { def, el }] of made) {
    let on = false;
    try { on = !!def.when(clips); if (on && def.applied) { if (def.applied(clips)) shown.add(id); else if (def.adds) shown.delete(id); on = shown.has(id); } if (on) def.render?.(clips, kinds); } catch (err) { console.error(`${def.title}:`, err); }
    el.hidden = !on;
  }
}
// Puts a section there with nothing applied yet, and brings it into sight.
export function showSection(id) {
  shown.add(id); draw(new Set(['selection']));
  const m = made.get(id);
  if (m && !m.el.hidden) m.el.scrollIntoView({ block: 'nearest' });
}
// The groups, each with its name and an Add of its own.
const group = (id, name, tip) => {
  const el = document.createElement('div'), head = document.createElement('div'), add = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: 'Add', title: tip });
  el.className = 'pgroup'; el.dataset.group = id; el.hidden = true;
  head.className = 'pgroup-head'; head.append(Object.assign(document.createElement('h3'), { textContent: name }), add); el.append(head);
  add.setAttribute('aria-haspopup', 'menu'); add.setAttribute('aria-label', tip);
  add.addEventListener('click', () => {
    const clips = selectedClips(), r = add.getBoundingClientRect(), mine = [...made].filter(([, { def }]) => groupOf(def) === id && def.applied);
    const rows = mine.filter(([k, { def }]) => !def.adds && !shown.has(k) && ask(def, 'when', clips, false)).sort((a, b) => (a[1].def.order ?? 50) - (b[1].def.order ?? 50)).map(([k, { def }]) => [def.title, () => showSection(k)]);
    const more = mine.flatMap(([, { def }]) => (def.adds ? ask(def, 'adds', clips, []) : []));
    if (rows.length || more.length) popup(r.left, r.bottom, [...more, ...(rows.length && more.length ? [null] : []), ...rows]); else popup(r.left, r.bottom, [['Nothing More to Add', null]]);
  });
  return { el };
};
const groups = { effects: group('effects', 'Effects', 'Add an effect'), properties: group('properties', 'Properties', 'Add a property'), transitions: group('transitions', 'Transitions', 'Add a transition') };
const groupOf = (def) => (groups[def.group] ? def.group : 'properties');
export function bindProperties() {
  box.append(...Object.values(groups).map((g) => g.el));
  let queued = false;
  sections.onChange(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; sync(); }); });
  onReview(sync);
  let later = 0;
  // While playing, a few times a second is enough.
  onChange((k) => { if (k.has('time') && k.size === 1 && ed.playing) { later ||= setTimeout(() => { later = 0; draw(k); }, 200); return; } draw(k); });
  sync();
}
