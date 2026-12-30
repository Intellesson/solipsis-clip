// Pre-comps: clips grouped into one (clip.comp, /js/model.js), opened and closed
// (enter() and leave() in /js/editor.js), and shown on the timeline outside with
// what is in them (sheet.js). The app draws, plays and exports them itself, so a
// project keeps working with this off.

import { ed, changed, checkpoint, enter, leave, select, selectedClips } from '/js/editor.js';
import { findClip } from '/js/model.js';
import { pause } from '/js/player.js';
import { ask, choose } from '/js/dialog.js';
import { el } from '/js/controls.js';
import { fitAll } from '../timeline/index.js';
import { hasNests, layer, showing } from './sheet.js';
import { ownLook, precompose, release } from './work.js';

const DOWN = 'M3 4.5l3 3 3-3', UP = 'M3 7.5l3-3 3 3', PEN = 'M2 10l.6-2.6L8.2 1.9l1.9 1.9-5.6 5.6z', NESTS = 'M1.5 1.5h9v9h-9zM4 4h4v4H4z';
const track = (c) => findClip(ed.project, c.id)?.track;
const picked = () => selectedClips().filter((c) => c.comp);
const usable = () => selectedClips().filter((c) => !track(c).locked);

// How it is shown is no change to the video: no step of undo, but saved with it.
function show(clips, what, on) { for (const c of clips) c.ext.precomp = { ...c.ext.precomp, [what]: on }; changed('style'); }
const flip = (what) => () => { const list = picked(); if (list.length) show(list, what, !showing(list[0])[what]); };
async function make() {
  const list = usable();
  if (!list.length) return;
  const n = ed.project.tracks.flatMap((t) => t.clips).filter((c) => c.comp).length + 1, r = await ask('Pre-compose', [{ key: 'name', label: 'Name', text: true, value: `Pre-comp ${n}` }]);
  if (!r) return;
  const ids = list.map((c) => c.id);
  checkpoint('Pre-compose');
  const c = precompose(ed.project, ids, r.name || `Pre-comp ${n}`);
  select([c.id]); changed('doc');
}
export function open(c, sel = []) { if (!c?.comp) return false; if (ed.playing) pause(); const done = enter(c.id, sel); if (done) requestAnimationFrame(fitAll); return done; }
const close = (level) => { if (ed.playing) pause(); return leave(level); };
async function putBack() {
  const list = picked().filter((c) => !track(c).locked);
  if (!list.length) return;
  if (list.some(ownLook) && await choose('Release the pre-comp?', { detail: 'Its own effects, masks, position, levels, fades and transitions go. What is in it keeps its own.', buttons: ['Release', 'Cancel'], defaultId: 0, cancelId: 1 }) !== 0) return;
  checkpoint('Release Pre-comp');
  select(list.flatMap((c) => release(ed.project, c.id))); changed('doc');
}

// ---------- the way back, over the timeline while one is open ----------
let path = null;
function drawPath() {
  const names = ed.inside.length ? [ed.whole.name] : [];
  let p = ed.whole;
  for (const id of ed.inside) { const c = findClip(p, id)?.clip; if (!c) break; names.push(c.name); p = c.comp; }
  if (!names.length) { path?.remove(); path = null; return; }
  const tl = document.querySelector('.tl');
  if (!tl) return;
  if (!path?.isConnected) { path = el('div', 'pc-path'); tl.before(path); }
  path.replaceChildren(...names.flatMap((n, i) => {
    const b = el('button', '', n);
    b.type = 'button';
    if (i < names.length - 1) { b.title = 'Back to here (Shift+Esc goes back one)'; b.addEventListener('click', () => close(i)); }
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrow.setAttribute('viewBox', '0 0 10 10'); arrow.innerHTML = '<path d="M3.5 2l3 3-3 3"/>';
    return i ? [arrow, b] : [b];
  }));
}

export function activate(api) {
  api.css('pre-comps.css');
  api.clips.add({ kind: 'precomp', name: 'Pre-comp', made: false, size: (c, t, p) => c.comp?.size || p.size, draw() {} });
  api.timeline.layer({
    ...layer,
    buttons(c) {
      if (!c.comp) return [];
      const s = showing(c), set = (k) => () => show([c], k, !s[k]);
      return [{ icon: s.open ? UP : DOWN, on: false, tip: s.open ? 'Collapse' : 'Expand', run: set('open') }, { icon: PEN, on: s.edit, tip: 'Edit in Place', run: () => show([c], 'edit', !s.edit) }, ...(hasNests(c) ? [{ icon: NESTS, on: s.nests, tip: 'Show Nests', run: set('nests') }] : [])];
    },
    clipMenu(c) {
      const row = (label, id) => [label, api.commands.has?.(id) === false ? null : () => api.commands.run(id)];
      if (!c.comp) return track(c)?.locked ? [] : [row('Pre-compose…', 'pre-comps.make')];
      const s = showing(c), tick = (on, label) => `${on ? '✓ ' : ''}${label}`;
      return [row('Open Pre-comp', 'pre-comps.open'), row(s.open ? 'Collapse' : 'Expand', 'pre-comps.expand'), row(tick(s.edit, 'Edit in Place'), 'pre-comps.edit'), ...(hasNests(c) ? [row(tick(s.nests, 'Show Nests'), 'pre-comps.nests')] : []), null, row('Pre-compose…', 'pre-comps.make'), row('Release Pre-comp', 'pre-comps.release')];
    },
    openClip: (c) => open(c),
    // A double-click on something inside goes to it.
    open({ key }) { const ids = key.split('/'); for (const [i, id] of ids.slice(0, -1).entries()) open(findClip(ed.project, id)?.clip, [ids[i + 1]]); },
  });

  const one = () => picked().length > 0, state = (k) => () => one() && showing(picked()[0])[k], sub = 'Clip/Pre-co&mps';
  const add = (id, label, fn, o) => api.commands.add(`pre-comps.${id}`, fn, { label, ...o });
  add('make', 'Pre-&compose…', make, { menu: 'Clip', accelerator: 'CmdOrCtrl+Shift+C', separator: true, enabled: () => usable().length > 0 });
  add('open', '&Open Pre-comp', () => open(picked()[0]), { menu: sub, enabled: one });
  add('close', '&Close Pre-comp', () => close(), { menu: sub, accelerator: 'Shift+Escape', enabled: () => ed.inside.length > 0 });
  add('expand', '&Expand', flip('open'), { menu: sub, separator: true, enabled: one, checked: state('open') });
  add('edit', 'Edit in &Place', flip('edit'), { menu: sub, enabled: one, checked: state('edit') });
  add('nests', 'Show &Nests', flip('nests'), { menu: sub, enabled: () => picked().some(hasNests), checked: state('nests') });
  add('release', '&Release Pre-comp', putBack, { menu: sub, separator: true, enabled: one });
  for (const [label, id] of [['Pre-&compose…', 'make'], ['&Open Pre-comp', 'open'], ['&Close Pre-comp', 'close'], ['&Expand', 'expand'], ['Edit in &Place', 'edit'], ['Show &Nests', 'nests'], ['&Release Pre-comp', 'release']]) api.menus.add({ path: 'E&xtensions/&Pre-comps', label, command: `pre-comps.${id}` });

  const checks = [];
  api.properties.add({
    id: 'pre-comps', title: 'Pre-comp', order: 10, when: (clips) => clips.some((c) => c.comp),
    mount(b) {
      checks.length = 0;
      for (const [k, label] of [['open', 'Expand'], ['edit', 'Edit in Place'], ['nests', 'Show Nests']]) {
        const row = el('label', 'pc-row'), f = el('input');
        f.type = 'checkbox'; f.addEventListener('change', () => show(picked(), k, f.checked));
        row.append(f, el('span', '', label)); b.append(row); checks.push({ k, f, row });
      }
      const go = el('button', 'pc-open', 'Open'); go.type = 'button'; go.addEventListener('click', () => open(picked()[0])); b.append(go);
    },
    render() { const [c] = picked(); if (c) for (const { k, f, row } of checks) { f.checked = !!showing(c)[k]; row.hidden = k === 'nests' && !hasNests(c); } },
  });

  api.agent.tool({
    name: 'pre_comps', kind: 'edit',
    description: 'Pre-comps: clips grouped into one, with tracks of their own inside. action: "make" (clips: their ids, name), "open" (id: what is on the timeline is then its contents, for every other tool too, in its own time), "close" (back out one level), "release" (id: puts its contents back on the timeline), "show" (id, with expand, edit_in_place, nests: how it is shown on the timeline outside). The size of the project never changes.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['make', 'open', 'close', 'release', 'show'] }, clips: { type: 'array', items: { type: 'string' } }, id: { type: 'string' }, name: { type: 'string' }, expand: { type: 'boolean' }, edit_in_place: { type: 'boolean' }, nests: { type: 'boolean' } }, required: ['action'] },
    run({ action, clips = [], id, name, ...o }) {
      if (action === 'close') { if (!close()) throw new Error('No pre-comp is open.'); return 'Closed.'; }
      if (action === 'make') {
        const missing = clips.find((k) => !findClip(ed.project, k) || findClip(ed.project, k).track.locked);
        if (missing || !clips.length) throw new Error(missing ? `${missing} isn't there, or its track is locked.` : 'Which clips?');
        const c = precompose(ed.project, clips, name || 'Pre-comp');
        select([c.id]); changed('doc');
        return `Made ${c.id} "${c.name}".`;
      }
      const f = findClip(ed.project, id);
      if (!f?.clip.comp) throw new Error(`${id} isn't a pre-comp on the timeline.`);
      if (action === 'open') { open(f.clip); return `Opened ${id}.`; }
      if (action === 'release') { if (f.track.locked) throw new Error('Its track is locked.'); const ids = release(ed.project, id); select(ids); changed('doc'); return `Put back ${ids.join(', ')}.`; }
      if (action === 'show') { for (const [k, v] of [['open', o.expand], ['edit', o.edit_in_place], ['nests', o.nests]]) if (typeof v === 'boolean') show([f.clip], k, v); return JSON.stringify(showing(f.clip)); }
      throw new Error(`"${action}" isn't an action.`);
    },
  });

  api.onChange((k) => { if (['inside', 'open', 'doc', 'style'].some((x) => k.has(x))) drawPath(); });
  api.onDispose(() => { path?.remove(); path = null; });
}
