// Motion Blur: the switch and the shutter angle (clip.motionBlur; render.js draws it).

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { trackOf } from '/js/model.js';
import { control } from '/js/controls.js';

const seen = () => selectedClips().filter((c) => trackOf(ed.project, c)?.kind === 'picture');
export function activate(api) {
  const put = (list, v) => { for (const c of list) if (v) c.motionBlur = v; else delete c.motionBlur; };
  api.commands.add('motion-blur.toggle', () => { const l = seen(), on = !l.every((c) => c.motionBlur); checkpoint('Motion Blur'); put(l, on ? 180 : 0); changed('doc'); }, { label: 'Motion &Blur', menu: 'Clip', enabled: () => seen().length > 0, checked: () => seen().length > 0 && seen().every((c) => c.motionBlur) });
  api.commands.add('motion-blur.all', () => { checkpoint('Motion Blur'); put(ed.project.tracks.filter((t) => t.kind === 'picture').flatMap((t) => t.clips), 180); changed('doc'); }, { label: 'For &Every Clip', menu: 'E&xtensions/Motion &Blur' });
  api.commands.add('motion-blur.none', () => { checkpoint('Motion Blur'); put(ed.project.tracks.flatMap((t) => t.clips), 0); changed('doc'); }, { label: 'For &None', menu: 'E&xtensions/Motion &Blur' });
  const box = { get on() { return !!seen()[0]?.motionBlur; }, set on(v) { put(seen(), v ? 180 : 0); }, get angle() { return Number(seen()[0]?.motionBlur) || 180; }, set angle(v) { put(seen(), v); } };
  let rows = [];
  api.properties.add({
    id: 'motion-blur', title: 'Motion Blur', order: 26, when: () => seen().length > 0, applied: () => seen().some((c) => c.motionBlur), clear: () => put(seen(), 0),
    mount(b) { const h = (k) => () => (seen().length ? [[box, k]] : []); rows = [control({ label: 'On', type: 'check', moves: false, value: false, holders: h('on') }), control({ label: 'Shutter Angle', tip: '180° is film; 360° is the whole frame', unit: '°', min: 2, max: 720, step: 5, moves: false, value: 180, holders: h('angle') })]; b.append(...rows.map((r) => r.el)); },
    render() { rows[1].el.hidden = !box.on; for (const r of rows) r.render(); },
  });
}
