// Clip Speed: Clip > Speed…, and Speed in Properties. The rules are in
// setSpeed() in /js/model.js, which the agents' tools use too.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { runsOn, findClip, setSpeed } from '/js/model.js';
import { frameTicks } from '/js/time.js';
import { ask } from '/js/dialog.js';
import { control, altered } from '/js/controls.js';

const LOW = 5, HIGH = 2000;
const runs = (clips) => clips.filter((c) => runsOn(ed.project, c));
// From the last on a track to the first, so each moves only what follows it.
const picked = () => runs(selectedClips()).map((c) => findClip(ed.project, c.id)).filter((f) => !f.track.locked).sort((a, b) => b.clip.at - a.clip.at);
let along = true;
const apply = (k) => { for (const { clip, track } of picked()) setSpeed(ed.project, track, clip, k, { ripple: along, frame: frameTicks(ed.project.rate) }); };
async function dialog() {
  const list = picked();
  if (!list.length) return;
  const r = await ask('Clip Speed', [{ key: 'speed', label: 'Speed (%)', value: Math.round(list.at(-1).clip.speed * 1000) / 10, min: LOW, max: HIGH, step: 'any' }, { key: 'ripple', label: 'Ripple', check: true, value: along }]);
  if (!r) return;
  along = r.ripple;
  checkpoint('Clip Speed'); apply(r.speed / 100); changed('doc');
}
export function activate(api) {
  api.commands.add('clip.speed', dialog, { label: 'S&peed…', menu: 'Clip', after: 'clip.move-out', enabled: () => picked().length > 0 });
  // The speed as Properties reads and writes it: writing goes through the rules.
  const speed = { get speed() { return picked().at(-1)?.clip.speed ?? 1; }, set speed(v) { apply(v); } }, ripple = { get on() { return along; }, set on(v) { along = v; } };
  let rows = [];
  api.properties.add({
    id: 'clip-speed', title: 'Speed', order: 35, when: (clips) => runs(clips).length > 0,
    applied: (clips) => runs(clips).some((c) => altered(c.speed, 1)), clear: () => apply(1),
    mount(b) {
      rows = [
        control({ label: 'Speed', unit: '%', min: LOW / 100, max: HIGH / 100, step: 1, slider: false, moves: false, value: 1, show: (v) => v * 100, read: (v) => v / 100, holders: () => (picked().length ? [[speed, 'speed']] : []) }),
        control({ label: 'Ripple', tip: 'Later clips on the track move along when the length changes', type: 'check', moves: false, kind: 'style', value: true, holders: () => [[ripple, 'on']] }),
      ];
      b.append(...rows.map((r) => r.el));
    },
    render() { for (const r of rows) r.render(); },
  });
  api.menus.add({ path: 'E&xtensions', label: '&Clip Speed…', command: 'clip.speed' });
}
