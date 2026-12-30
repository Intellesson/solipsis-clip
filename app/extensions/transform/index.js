// Transform in Properties, and the Clip > Transform commands.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { trackOf, valueAt, withValue, isAnimated, eachValue, EASES } from '/js/model.js';
import { control, clipTime, altered, el } from '/js/controls.js';
import { sizeOf, BLENDS } from '/js/render.js';

const seen = (clips) => clips.filter((c) => trackOf(ed.project, c)?.kind === 'picture');
const EASE = [['linear', 'Linear'], ['ease', 'Easy Ease'], ['in', 'Easy Ease In'], ['out', 'Easy Ease Out'], ['hold', 'Hold']];
function each(label, fn) { return () => { const list = seen(selectedClips()); if (!list.length) return; checkpoint(label); for (const c of list) fn(c, clipTime(c)); changed('doc'); }; }
const put = (c, k, t, v) => { c[k] = withValue(c[k], t, v); };
const fitTo = (how) => (c, t) => { if (how === 'stretch') c.ext.uniform = false; const [w, h] = sizeOf(ed.project, c, t), [W, H] = ed.project.size, s = 100 * (how === 'width' ? W / w : how === 'height' ? H / h : how === 'fit' ? Math.min(W / w, H / h) : Math.max(W / w, H / h)); put(c, 'scaleX', t, how === 'stretch' ? (100 * W) / w : s); put(c, 'scaleY', t, how === 'stretch' ? (100 * H) / h : s); put(c, 'x', t, 0); put(c, 'y', t, 0); };
// The keyframe at the playhead, in every value that has one there.
const keysHere = (c) => { const out = []; eachValue(c, (o, k) => { if (isAnimated(o[k])) { const e = o[k].k.find((x) => x[0] === clipTime(c)); if (e) out.push([o, k, e]); } }); return out; };
const START = { x: 0, y: 0, scaleX: 100, scaleY: 100, rotation: 0, anchorX: 0, anchorY: 0, opacity: 100, blend: 'normal' };
export function activate(api) {
  const some = () => seen(selectedClips()).length > 0, add = (id, label, fn, o = {}) => api.commands.add(`transform.${id}`, fn, { label, menu: 'Clip/Trans&form', enabled: some, ...o });
  add('reset', '&Reset', each('Reset Transform', (c) => { Object.assign(c, { x: 0, y: 0, scaleX: 100, scaleY: 100, rotation: 0, anchorX: 0, anchorY: 0, opacity: 100 }); }));
  add('stretch', '&Fit to Comp', each('Fit to Comp', fitTo('stretch')), { accelerator: 'CmdOrCtrl+Alt+F', separator: true });
  add('fit-width', 'Fit to Comp &Width', each('Fit to Comp Width', fitTo('width')), { accelerator: 'CmdOrCtrl+Alt+Shift+H' });
  add('fit-height', 'Fit to Comp Hei&ght', each('Fit to Comp Height', fitTo('height')), { accelerator: 'CmdOrCtrl+Alt+Shift+G' });
  add('fit', 'Fit &Inside Comp', each('Fit Inside Comp', fitTo('fit')));
  add('fill', 'Fi&ll Comp', each('Fill Comp', fitTo('fill')));
  add('centre', '&Centre in Comp', each('Centre in Comp', (c, t) => { put(c, 'x', t, 0); put(c, 'y', t, 0); }), { accelerator: 'CmdOrCtrl+Home' });
  add('flip-h', 'Flip &Horizontal', each('Flip Horizontal', (c, t) => { c.ext.uniform = false; put(c, 'scaleX', t, -valueAt(c.scaleX, t)); }), { separator: true });
  add('flip-v', 'Flip &Vertical', each('Flip Vertical', (c, t) => { c.ext.uniform = false; put(c, 'scaleY', t, -valueAt(c.scaleY, t)); }));
  const turn = (d) => (c, t) => put(c, 'rotation', t, valueAt(c.rotation, t) + d);
  add('turn-right', 'Rotate 90° C&W', each('Rotate 90° CW', turn(90)), { separator: true });
  add('turn-left', 'Rotate 90° CC&W', each('Rotate 90° CCW', turn(-90)));
  add('turn-over', 'Rotate 1&80°', each('Rotate 180°', turn(180)));
  for (const [ease, name] of EASE) api.commands.add(`keys.${ease}`, () => { checkpoint('Keyframe Interpolation'); for (const c of selectedClips()) for (const [, , e] of keysHere(c)) e[2] = ease; changed('doc'); }, { label: name, menu: 'Clip/&Keyframe Interpolation', ...(ease === 'ease' && { accelerator: 'F9' }), enabled: () => selectedClips().some((c) => keysHere(c).length) });
  const linked = (c) => c.ext.uniform !== false, holders = (k) => () => seen(selectedClips()).map((c) => [c, k, c]);
  let rows = [], one, two, ease, easeRow;
  api.properties.add({
    id: 'transform', title: 'Transform', order: 20, when: (clips) => seen(clips).length > 0,
    applied: (clips) => seen(clips).some((c) => c.ext.uniform === false || Object.entries(START).some(([k, v]) => altered(c[k], v))),
    clear: (clips) => { for (const c of seen(clips)) { Object.assign(c, START); delete c.ext.uniform; } },
    mount(b) {
      const half = (i) => ed.project.size[i] / 2, add_ = (o) => { const r = control(o); rows.push(r); b.append(r.el); return r; };
      rows = [];
      add_({ label: 'Position X', holders: holders('x'), show: (v) => v + half(0), read: (v) => v - half(0), step: 1, value: 0 });
      add_({ label: 'Position Y', holders: holders('y'), show: (v) => v + half(1), read: (v) => v - half(1), step: 1, value: 0 });
      one = add_({ label: 'Scale', unit: '%', step: 0.5, value: 100, holders: () => seen(selectedClips()).flatMap((c) => [[c, 'scaleX', c], [c, 'scaleY', c]]) });
      two = [add_({ label: 'Scale Width', unit: '%', step: 0.5, holders: holders('scaleX'), value: 100 }), add_({ label: 'Scale Height', unit: '%', step: 0.5, holders: holders('scaleY'), value: 100 })];
      add_({ label: 'Uniform Scale', type: 'check', moves: false, value: true, holders: () => seen(selectedClips()).map((c) => [c.ext, 'uniform']) });
      add_({ label: 'Rotation', unit: '°', step: 0.5, holders: holders('rotation'), value: 0 });
      add_({ label: 'Anchor X', holders: holders('anchorX'), value: 0 }); add_({ label: 'Anchor Y', holders: holders('anchorY'), value: 0 });
      add_({ label: 'Opacity', unit: '%', min: 0, max: 100, holders: holders('opacity'), value: 100 });
      add_({ label: 'Mode', type: 'choice', options: BLENDS, moves: false, value: 'normal', holders: () => seen(selectedClips()).map((c) => [c, 'blend']) });
      easeRow = el('div', 'prop-row ctl'); ease = el('select'); ease.setAttribute('aria-label', 'Keyframe Interpolation');
      for (const [v, t] of EASE) ease.add(new Option(t, v));
      ease.addEventListener('change', () => api.commands.run(`keys.${ease.value}`));
      const n = el('span', 'ctl-name', 'Keyframe'); n.title = 'How the values at this keyframe move to the next'; easeRow.append(el('span', 'no-watch'), n, ease); b.append(easeRow);
    },
    render(clips) {
      const uniform = seen(clips).every(linked);
      one.el.hidden = !uniform; for (const r of two) r.el.hidden = uniform;
      for (const r of rows) r.render();
      const keys = clips.flatMap(keysHere); easeRow.hidden = !keys.length; if (keys.length) ease.value = keys[0][2][2];
    },
  });
}
void EASES;
