// Speed Ramps: a clip's time drawn as a curve of speeds, freeze frames, and
// playing backwards. The clip's `time` (model.js) is what plays; ramp.js makes it.

import { ed, changed, checkpoint, selectedClips, settle } from '/js/editor.js';
import { runsOn, findClip, endOf, splitClip, sourceTime, freshIds, ripple, mediaOf } from '/js/model.js';
import { frameTicks, snapFrame, TICKS } from '/js/time.js';
import { control, el } from '/js/controls.js';
import { showRegion } from '/js/regions.js';
import { cleanCurve } from '/js/ramps.js';
import { RAMPS, plain, backwards, rampTime } from './ramp.js';

const FLAT = [[0, 0.5], [1, 0.5]];
const picked = () => selectedClips().filter((c) => runsOn(ed.project, c)).map((c) => findClip(ed.project, c.id)).filter((f) => f && !f.track.locked).sort((a, b) => b.clip.at - a.clip.at);
// Longer or shorter, what follows on the track moving along.
function resize({ track, clip }, length) { const end = endOf(clip), d = length - clip.length; clip.length = length; for (const x of track.clips) if (x !== clip && x.at >= end) x.at += d; }
export function ramp(found, curve) {
  const { clip } = found, r = clip.ext.ramp, t = plain(clip), from = r?.from ?? t.k[0][1], to = r?.to ?? t.k.at(-1)[1], got = rampTime(curve, from, to), f = frameTicks(ed.project.rate);
  clip.time = got.time; clip.ext.ramp = { curve: cleanCurve(curve), from, to };
  resize(found, Math.max(Math.round(f), Math.round(Math.floor(got.length / f + 1e-6) * f)));
}
function reverse({ clip }) { const m = mediaOf(ed.project, clip), f = m?.fps ? TICKS / m.fps : frameTicks(ed.project.rate); clip.time = backwards(plain(clip), clip.length, Math.round(clip.time === undefined ? f : 0)); const r = clip.ext.ramp; if (r) clip.ext.ramp = { curve: r.curve.map(([x, y]) => [1 - x, y]).reverse(), from: r.to, to: r.from }; }
function straight(found) {
  const { clip } = found, r = clip.ext.ramp, t = plain(clip), a = Math.min(...t.k.map((k) => k[1])), b = Math.max(...t.k.map((k) => k[1]));
  delete clip.time; delete clip.ext.ramp;
  if (r) resize(found, Math.max(1, snapFrame(Math.round(Math.abs(r.to - r.from) / clip.speed), ed.project.rate)));
  clip.in = Math.max(0, Math.round(r ? Math.min(r.from, r.to) : b > a ? a : clip.in));
}
export function freeze(found, at, length = 2 * TICKS) {
  const { track, clip } = found, spot = Math.round(sourceTime(clip, at)), right = splitClip(ed.project, track, clip, at), hold = structuredClone(clip);
  freshIds(ed.project, hold);
  ripple(track, at, length);
  Object.assign(hold, { at, length, time: spot, fadeIn: 0, fadeOut: 0 }); delete hold.transIn; delete hold.transOut; delete hold.ext.ramp;
  if (!right && at <= clip.at) hold.at = at;
  track.clips.push(hold); track.clips.sort((a, b) => a.at - b.at);
  return hold;
}
export function activate(api) {
  const some = () => picked().length > 0, here = () => picked().filter(({ clip }) => ed.t >= clip.at && ed.t < endOf(clip)), act = (label, fn) => () => { const l = picked(); if (!l.length) return; checkpoint(label); l.forEach(fn); changed('doc'); };
  const add = (id, label, fn, o = {}) => api.commands.add(`time.${id}`, fn, { label, menu: 'Clip/T&ime', enabled: some, ...o });
  add('reverse', '&Reverse', act('Reverse', reverse), { accelerator: 'CmdOrCtrl+Alt+R' });
  add('freeze', '&Freeze Frame', () => { const l = here(); if (!l.length) return; checkpoint('Freeze Frame'); const got = l.map((f) => freeze(f, snapFrame(ed.t, ed.project.rate)).id); ed.sel = new Set(got); changed('doc'); }, { enabled: () => here().length > 0 });
  add('remap', '&Time Remapping', act('Time Remapping', ({ clip }) => { if (clip.time === undefined) clip.time = plain(clip); }), { accelerator: 'CmdOrCtrl+Alt+T' });
  add('plain', '&Normal Time', act('Normal Time', straight), { separator: true, enabled: () => picked().some(({ clip }) => clip.time !== undefined) });
  for (const [id, name, curve] of RAMPS) api.commands.add(`time.ramp-${id}`, act(name, (f) => ramp(f, curve)), { label: name, menu: 'Clip/T&ime/Ra&mp', enabled: some });
  api.menus.add({ path: 'E&xtensions/Speed &Ramps', label: '&Reverse', command: 'time.reverse' }); api.menus.add({ path: 'E&xtensions/Speed &Ramps', label: '&Freeze Frame', command: 'time.freeze' }); api.menus.add({ path: 'E&xtensions/Speed &Ramps', label: '&Time Remapping', command: 'time.remap' });
  // The curve is written through ramp(), which works the time out again.
  const line = { get curve() { return picked().at(-1)?.clip.ext.ramp?.curve ?? FLAT; }, set curve(v) { for (const f of picked()) ramp(f, v); } };
  let rows = [], kind, buttons;
  api.properties.add({
    id: 'speed-ramps', title: 'Speed Ramp', order: 36, when: (clips) => clips.some((c) => runsOn(ed.project, c)),
    applied: (clips) => clips.some((c) => c.time !== undefined), clear: () => picked().forEach(straight),
    mount(b) {
      kind = el('select'); kind.setAttribute('aria-label', 'Ramp'); kind.append(new Option('Choose…', ''), ...RAMPS.map(([v, t]) => new Option(t, v)));
      kind.addEventListener('change', () => { const r = RAMPS.find((x) => x[0] === kind.value); if (r) api.commands.run(`time.ramp-${r[0]}`); });
      const row = el('div', 'prop-row ctl'); row.append(el('span', 'no-watch'), el('span', 'ctl-name', 'Ramp'), kind);
      rows = [control({ label: 'Speed', tip: 'The speed along the clip: the middle is as recorded, the bottom a tenth of it, the top ten times', type: 'curve', value: FLAT, holders: () => (picked().length ? [[line, 'curve']] : []) }),
        control({ label: 'Time', tip: 'Where in the media it is at the playhead, in seconds', unit: 's', step: 0.01, value: 0, show: (v) => v / TICKS, read: (v) => Math.max(0, Math.round(v * TICKS)), holders: () => picked().filter(({ clip }) => clip.time !== undefined).map(({ clip }) => [clip, 'time', clip]) })];
      buttons = el('div', 'prop-row'); for (const [t, c] of [['Reverse', 'time.reverse'], ['Freeze Frame', 'time.freeze'], ['Graph', null]]) { const x = el('button', 'btn', t); x.type = 'button'; x.addEventListener('click', () => { if (c) api.commands.run(c); else { api.commands.run('time.remap'); showRegion('graph'); } }); buttons.append(x); }
      b.append(row, ...rows.map((r) => r.el), buttons);
    },
    render(clips) { const c = clips.at(-1)?.ext.ramp?.curve, same = c && RAMPS.find(([, , k]) => JSON.stringify(k) === JSON.stringify(c)); kind.value = same ? same[0] : ''; rows[1].el.hidden = !clips.some((x) => x.time !== undefined); for (const r of rows) r.render(); },
  });
  api.agent.tool({
    name: 'speed_ramp', kind: 'edit', description: `Bends a clip's time. do: "ramp" with curve [[place 0..1, speed e.g. 0.25 or 4], …] or preset (${RAMPS.map((r) => r[0]).join(', ')}); "reverse"; "freeze" at a time (seconds) for length seconds; "normal" takes it all off. What follows on the track moves along.`,
    input_schema: { type: 'object', properties: { clip: { type: 'string' }, do: { type: 'string', enum: ['ramp', 'reverse', 'freeze', 'normal'] }, preset: { type: 'string' }, curve: { type: 'array' }, at: { type: 'number' }, length: { type: 'number' } }, required: ['clip', 'do'] },
    run(a) {
      const f = findClip(ed.project, a.clip);
      if (!f || !runsOn(ed.project, f.clip)) throw new Error('That clip has no time of its own that runs.');
      if (a.do === 'ramp') { const c = a.curve ? a.curve.map(([x, s]) => [x, 0.5 + Math.log10(Math.max(0.1, Math.min(10, s))) / 2]) : RAMPS.find((r) => r[0] === a.preset)?.[2]; if (!c) throw new Error('It needs a curve or a preset.'); ramp(f, c); } else if (a.do === 'reverse') reverse(f); else if (a.do === 'normal') straight(f);
      else { const at = snapFrame(Math.round(a.at * TICKS), ed.project.rate); if (!(at >= f.clip.at && at < endOf(f.clip))) throw new Error('That time is outside the clip.'); const h = freeze(f, at, snapFrame(Math.round((a.length || 2) * TICKS), ed.project.rate)); changed('doc'); return `${h.id} holds the picture.`; }
      changed('doc');
      return `${f.clip.id} now lasts ${(f.clip.length / TICKS).toFixed(2)} s.`;
    },
  });
  void settle;
}
