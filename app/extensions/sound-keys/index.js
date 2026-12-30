// Sound to Keyframes: a clip's setting follows how loud it is, as keyframes.
import { effects } from '/js/registry.js';
import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { trackName } from '/js/track-names.js';
import { endOf, findClip, hasSound, valueAt } from '/js/model.js';
import { frameTicks, secs } from '/js/time.js';
import { heard, levels } from '/js/hearing.js';
import { working } from '/js/loading.js';
import { ask, notify } from '/js/dialog.js';
import { flash } from '/js/app.js';
import { band, fewest, follow } from './loud.js';

// Those with a unit of their own are moved by so much; the rest are so much of what they were.
const OWN = [['scale', 'Scale'], ['scaleX', 'Scale Width'], ['scaleY', 'Scale Height'], ['opacity', 'Opacity'], ['x', 'Position X (px)'], ['y', 'Position Y (px)'], ['rotation', 'Rotation (°)']], ADDED = new Set(['x', 'y', 'rotation']);
const BANDS = [['all', 'All of It'], ['bass', 'Bass'], ['voice', 'Voice'], ['treble', 'Treble']];
const listOf = (fx) => { const p = effects.get(fx.kind)?.params || {}; return Array.isArray(p) ? p : Object.entries(p).map(([key, o]) => ({ key, ...o })); };
const settingsOf = (c) => [...OWN, ...(c.effects || []).flatMap((f) => { const name = effects.get(f.kind)?.name || f.kind; return listOf(f).filter((o) => o.key && (!o.type || o.type === 'number') && typeof (valueAt(f.params[o.key] ?? o.value, 0)) === 'number' && o.moves !== false && !o.hidden).map((o) => [`${f.id}.${o.key}`, `${name}: ${o.label || o.key}`]); })];
const placesOf = (c, key) => { if (key === 'scale') return [[c, 'scaleX'], [c, 'scaleY']]; const [id, k] = key.split('.'); if (!k) return [[c, key]]; const f = c.effects.find((x) => x.id === id); return f ? [[f.params, k]] : []; };

// o: { setting, quiet, loud, sound: 'all' or a track's id, part, fall }. -> how many keyframes, null if cancelled.
export async function drive(clips, o) {
  const p = ed.project, from = Math.min(...clips.map((c) => c.at)), to = Math.max(...clips.map(endOf)), only = o.sound && o.sound !== 'all' ? p.tracks.find((t) => t.id === o.sound)?.clips.filter((c) => hasSound(p, c)) : null;
  const x = await working('Listening', (job) => heard(from, to, { clips: only, job })); if (!x) return null;
  const line = follow(levels(band(x, 16000, o.part || 'all'), 16000), { fall: o.fall ?? 0.12 }); if (!line.some((v) => v > 0)) return 0;
  checkpoint('Sound to Keyframes'); const f = frameTicks(p.rate); let n = 0;
  for (const c of clips) {
    const frames = Math.max(1, Math.round(c.length / f)), mine = Float32Array.from({ length: frames + 1 }, (_v, i) => { const s = secs(c.at + i * f - from) * 100, a = Math.floor(s), b = Math.min(line.length, Math.max(a + 1, Math.round(s + secs(f) * 100))); let m = 0; for (let k = a; k < b; k++) m = Math.max(m, line[k] || 0); return m; }), few = fewest(mine);
    for (const [where, key] of placesOf(c, o.setting)) { const was = valueAt(where[key], 0), plus = ADDED.has(key) && where === c, a = plus ? was + o.quiet : (was * o.quiet) / 100, b = plus ? was + o.loud : (was * o.loud) / 100; where[key] = { k: few.map(([i, v]) => [Math.round(i * f), Math.round((a + (b - a) * v) * 1000) / 1000, 'linear']) }; n += few.length; }
  }
  changed('doc'); return n;
}
const picked = () => selectedClips().filter((c) => c.kind !== 'audio');
let last = { setting: 'scale', quiet: 100, loud: 130, sound: 'all', part: 'all', fall: 0.12 };
export function activate(api) {
  const go = async () => {
    const clips = picked(), [c] = clips, p = ed.project; if (!c) return null; const list = settingsOf(c), tracks = p.tracks.filter((t) => t.clips.some((x) => hasSound(p, x))); if (!tracks.length) return notify('There is no sound on the timeline.');
    const has = (l, v, or) => (l.some(([k]) => k === v) ? v : or), sounds = [['all', 'Everything Heard'], ...tracks.map((t) => [t.id, trackName(ed.project, t)])];
    const o = await ask('Sound to Keyframes', [{ key: 'setting', label: 'Move', options: list, value: has(list, last.setting, 'scale') }, { key: 'quiet', label: 'When quiet (%, px or °)', value: last.quiet, step: 1 }, { key: 'loud', label: 'When loud (%, px or °)', value: last.loud, step: 1 }, { key: 'sound', label: 'Listen to', options: sounds, value: has(sounds, last.sound, 'all') }, { key: 'part', label: 'Of it', options: BANDS, value: last.part }, { key: 'fall', label: 'Settles over (seconds)', value: last.fall, min: 0.02, max: 3, step: 0.02 }], ['Make Keyframes']);
    if (!o || o.button === 'Cancel') return null; last = o; const n = await drive(clips, o); if (n === 0) notify('Nothing was heard there.'); else if (n) flash(`${n} keyframes`); return n;
  };
  api.commands.add('sound-keys.make', go, { label: 'Sound to &Keyframes…', menu: 'Clip', enabled: () => picked().length > 0, dialog: true });
  api.menus.add({ path: 'E&xtensions/Sound to &Keyframes', label: 'Sound to &Keyframes…', command: 'sound-keys.make' });
  api.agent.tool({
    name: 'sound_keys', kind: 'edit',
    description: 'Makes a clip follow how loud the sound over it is, as keyframes: a mouth to a voice, a logo to the beat. setting: scale, scaleX, scaleY, opacity (quiet and loud are percent of what it is now), x, y (pixels added), rotation (degrees added), or an effect\'s number as "<effect id>.<key>" (percent). track: only that track\'s sound. part: all, bass, voice or treble. fall: seconds it takes to settle.',
    input_schema: { type: 'object', properties: { clips: { type: 'array', items: { type: 'string' } }, setting: { type: 'string' }, quiet: { type: 'number' }, loud: { type: 'number' }, track: { type: 'string' }, part: { type: 'string', enum: BANDS.map(([k]) => k) }, fall: { type: 'number' } }, required: ['clips', 'setting', 'quiet', 'loud'] },
    async run(i) {
      const clips = i.clips.map((id) => { const c = findClip(ed.project, id)?.clip; if (!c) throw new Error(`There is no clip ${id}.`); if (!settingsOf(c).some(([k]) => k === i.setting)) throw new Error(`${id} has no setting ${i.setting}. It has: ${settingsOf(c).map(([k]) => k).join(', ')}.`); return c; });
      if (i.track && !ed.project.tracks.some((t) => t.id === i.track)) throw new Error(`There is no track ${i.track}.`);
      const n = await drive(clips, { ...i, sound: i.track || 'all' }); return n ? `${n} keyframes.` : 'Nothing was heard there.';
    },
  });
}
