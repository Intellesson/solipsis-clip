// Track Mattes: a clip cut out by another (clip.matte, drawn by render.js). The
// matte itself isn't shown.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { trackOf, endOf } from '/js/model.js';
import { control } from '/js/controls.js';

const seen = () => selectedClips().filter((c) => trackOf(ed.project, c)?.kind === 'picture');
const MODES = [['alpha', 'Alpha'], ['alpha-inverted', 'Alpha Inverted'], ['luma', 'Luma'], ['luma-inverted', 'Luma Inverted']];
const others = (c) => ed.project.tracks.filter((t) => t.kind === 'picture').flatMap((t) => t.clips).filter((o) => o !== c && o.at < endOf(c) && endOf(o) > c.at && o.matte?.id !== c.id);
// The clip in front of it at the same time, as After Effects takes it.
function above(c) { const l = ed.project.tracks.filter((t) => t.kind === 'picture'), i = l.findIndex((t) => t.clips.includes(c)); for (let n = i - 1; n >= 0; n--) { const o = l[n].clips.find((x) => others(c).includes(x)); if (o) return o; } return null; }
export function activate(api) {
  const clear = () => { for (const c of seen()) delete c.matte; };
  for (const [m, t] of MODES) {
    const id = `matte.${m}`;
    api.commands.add(id, () => { checkpoint('Track Matte'); for (const c of seen()) { const o = above(c); if (o) c.matte = { id: o.id, mode: m }; } changed('doc'); }, { label: `${t} of the Clip Above`, menu: 'Clip/Trac&k Matte', enabled: () => seen().some(above) });
    api.menus.add({ path: 'E&xtensions/Track &Mattes', label: `${t} of the Clip Above`, command: id });
  }
  api.commands.add('matte.none', () => { checkpoint('Remove Track Matte'); clear(); changed('doc'); }, { label: '&None', menu: 'Clip/Trac&k Matte', separator: true, enabled: () => seen().some((c) => c.matte) });
  const box = { get id() { return seen()[0]?.matte?.id || ''; }, set id(v) { for (const c of seen()) if (!v) delete c.matte; else if (v !== c.id) c.matte = { id: v, mode: c.matte?.mode || 'alpha' }; }, get mode() { return seen()[0]?.matte?.mode || 'alpha'; }, set mode(v) { for (const c of seen()) if (c.matte) c.matte = { ...c.matte, mode: v }; } };
  let rows = [];
  api.properties.add({
    id: 'track-mattes', title: 'Track Matte', order: 24, when: () => seen().length > 0, applied: () => seen().some((c) => c.matte), clear,
    mount(b) { const h = (k) => () => (seen().length ? [[box, k]] : []); rows = [control({ label: 'Matte', tip: 'The clip whose shape or brightness this one is shown through', type: 'choice', moves: false, value: '', options: () => [['', 'None'], ...(seen()[0] ? others(seen()[0]).map((c) => [c.id, c.name || c.kind]) : [])], holders: h('id') }), control({ label: 'Mode', type: 'choice', moves: false, value: 'alpha', options: MODES, holders: h('mode') })]; b.append(...rows.map((r) => r.el)); },
    render() { rows[1].el.hidden = !box.id; for (const r of rows) r.render(); },
  });
}
