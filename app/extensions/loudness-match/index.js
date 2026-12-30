// Loudness Match: Clip > Match Loudness…. Each clip is measured as it is heard,
// sound effects, level and all, and its level moved by the difference.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { hasSound, isAnimated, nextId, findClip } from '/js/model.js';
import { Mix, dbOf, gainOf } from '/js/mixer.js';
import { RATE } from '/js/media.js';
import { secs } from '/js/time.js';
import { ask } from '/js/dialog.js';
import { working } from '/js/loading.js';
import { flash } from '/js/app.js';
import { audioEffects } from '/js/registry.js';
import { Loudness } from './loudness.js';

const PEAK = -1, MOST = 8;   // dB; the highest a level goes
const heard = (clips) => clips.filter((c) => hasSound(ed.project, c) && !findClip(ed.project, c.id).track.locked);
const times = (g, k) => (isAnimated(g) ? { k: g.k.map(([t, v, e]) => [t, Math.min(MOST, v * k), e]) } : Math.min(MOST, g * k));
const top = (g) => (isAnimated(g) ? Math.max(...g.k.map((e) => e[1])) : g);

// The clip on its own, from its start, without its fades, transitions and pan.
async function measure(clip, job, done) {
  const c = { ...structuredClone(clip), at: 0, fadeIn: 0, fadeOut: 0, pan: 0 };
  delete c.transIn; delete c.transOut;
  const p = { ...ed.project, master: 1, tracks: [{ ...findClip(ed.project, clip.id).track, gain: 1, pan: 0, muted: false, solo: false, clips: [c] }] };
  const mix = new Mix(p), all = Math.round(secs(c.length) * RATE), meter = new Loudness();
  for (let i = 0; i < all; i += RATE) {
    if (job.cancelled()) return null;
    meter.add(...await mix.take(i, Math.min(RATE, all - i)));
    done((i + RATE) / all);
  }
  return { lufs: meter.value(), peak: dbOf(meter.peak) };
}
// Returns { done, silent, held }, or null if it was cancelled.
export async function match(clips, target, limit) {
  const list = heard(clips);
  const found = await working('Measuring Loudness', async (job) => {
    const out = [];
    for (const [i, c] of list.entries()) {
      // A limiter from last time was set for that level.
      const bare = { ...c, effects: c.effects.filter((e) => e.id !== c.ext.loudness?.limiter) }, part = (v) => job.progress((i + Math.min(1, v)) / list.length, c.name);
      const got = await measure(bare, job, (v) => part(limit ? v * 0.6 : v));
      if (!got) return null;
      if (!(got.lufs > -Infinity)) { out.push({ c }); continue; }
      let k = gainOf(target - got.lufs), ceiling = null;
      if (limit && audioEffects.has('limiter') && got.peak + dbOf(k) > PEAK) {
        // Held peaks take some loudness with them: made up for, twice.
        for (let turn = 0; turn < 2; turn++) {
          ceiling = Math.max(-24, Math.min(0, PEAK - dbOf(Math.min(MOST, top(c.gain) * k))));
          const again = await measure({ ...bare, gain: times(c.gain, k), effects: [...bare.effects, { id: 'e0', kind: 'limiter', on: true, params: { ceiling, gain: 0 } }] }, job, (v) => part(0.6 + 0.2 * (turn + Math.min(1, v))));
          if (!again) return null;
          k *= gainOf(Math.min(3, target - again.lufs));
        }
        ceiling = Math.max(-24, Math.min(0, PEAK - dbOf(Math.min(MOST, top(c.gain) * k))));
      }
      out.push({ c, k, ceiling });
    }
    return out;
  });
  if (!found) return null;
  const live = found.filter((x) => x.k);
  if (live.length) {
    checkpoint('Match Loudness');
    for (const { c, k, ceiling } of live) {
      c.effects = c.effects.filter((e) => e.id !== c.ext.loudness?.limiter);
      delete c.ext.loudness;
      c.gain = times(c.gain, k);
      if (ceiling !== null) { const id = nextId(ed.project, 'e'); c.effects.push({ id, kind: 'limiter', on: true, params: { ceiling: Math.round(ceiling * 10) / 10, gain: 0 } }); c.ext.loudness = { limiter: id }; }
    }
    changed('doc');
  }
  return { done: live.length, silent: found.length - live.length, held: live.filter((x) => x.ceiling !== null).length };
}
const said = (r, target) => `${r.done} ${r.done === 1 ? 'clip' : 'clips'} set to ${target} LUFS${r.silent ? `, ${r.silent} silent` : ''}`;
async function dialog() {
  const clips = heard(selectedClips());
  if (!clips.length) return;
  const r = await ask('Match Loudness', [
    { key: 'to', label: 'Target', options: [['-14', 'Online Video (-14 LUFS)'], ['-16', 'Podcast (-16 LUFS)'], ['-23', 'Television (-23 LUFS)'], ['own', 'Custom']], value: '-14' },
    { key: 'own', label: 'Custom (LUFS)', value: -18, min: -40, max: -8, step: 0.5 }, { key: 'limit', label: 'Limit Peaks', check: true, value: true },
  ]);
  if (!r) return;
  const target = r.to === 'own' ? r.own : Number(r.to), got = await match(clips, target, r.limit);
  if (got) flash(said(got, target));
}
export function activate(api) {
  api.commands.add('clip.match-loudness', dialog, { label: 'Match &Loudness…', menu: 'Clip', after: 'clip.normalise', enabled: () => heard(selectedClips()).length > 0 });
  api.agent.tool({ name: 'match_loudness', kind: 'edit', description: 'Sets clips to the same loudness (LUFS) by their level. clips: their ids; target: -14 for online video if not given; limit: hold back peaks over -1 dB (true if not given).',
    input_schema: { type: 'object', properties: { clips: { type: 'array', items: { type: 'string' } }, target: { type: 'number' }, limit: { type: 'boolean' } }, required: ['clips'] },
    async run({ clips, target = -14, limit = true }) { const list = clips.map((id) => { const f = findClip(ed.project, id); if (!f) throw new Error(`There is no clip ${id}.`); return f.clip; }); if (!(target >= -40 && target <= -8)) throw new Error('target goes from -40 to -8.'); const r = await match(list, target, limit); return r ? said(r, target) : 'Cancelled.'; } });
  api.menus.add({ path: 'E&xtensions', label: '&Loudness Match…', command: 'clip.match-loudness' });
}
