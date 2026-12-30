// Cut Silence: where the chosen clips say nothing is taken out of the timeline.
import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { clearRange, endOf, findClip, hasSound, ripple } from '/js/model.js';
import { secs, snapFrame, ticks } from '/js/time.js';
import { heard, levels } from '/js/hearing.js';
import { working } from '/js/loading.js';
import { ask, notify } from '/js/dialog.js';
import { flash } from '/js/app.js';

// The quiet stretches, [[from, to]] in seconds. level: how loud, every 10 ms.
export function quiet(level, { least = 0.5, keep = 0.12, over = 0 } = {}) {
  const s = Float32Array.from(level).sort(), floor = s[Math.floor(s.length * 0.08)] || 0, loud = s[Math.floor(s.length * 0.95)] || 0, line = over ? 10 ** (over / 20) : Math.max(floor * 2.2, Math.min(loud * 0.07, floor + (loud - floor) * 0.12), 0.0008), out = [];
  let from = 0, up = 0; const end = (i) => { if (i - from >= least * 100) { const a = from ? from / 100 + keep : 0, b = i >= level.length ? i / 100 : i / 100 - keep; if (b - a > 0.05) out.push([a, b]); } };
  // A click shorter than 50 ms doesn't end a silence.
  for (let i = 0; i <= level.length; i++) { const on = i < level.length && level[i] > line; if (on) { up++; if (up === 5) { end(i - 4); from = Infinity; } } else { if (up >= 5 || i === 0) from = i; up = 0; } }
  if (from !== Infinity) end(level.length);
  return out;
}
export async function cut(clips, opts = {}) {
  const p = ed.project, talk = clips.filter((c) => hasSound(p, c)); if (!talk.length) return null;
  const a = Math.min(...talk.map((c) => c.at)), b = Math.max(...talk.map(endOf)), x = await working('Listening', (job) => heard(a, b, { clips: talk, job })); if (!x) return null;
  const list = quiet(levels(x, 16000), opts).map(([f, t]) => [snapFrame(a + ticks(f), p.rate), Math.min(b, snapFrame(a + ticks(t), p.rate))]).filter(([f, t]) => t > f); if (!list.length) return { cuts: 0, saved: 0 };
  checkpoint('Cut Silence'); const tracks = p.tracks.filter((t) => !t.locked && (opts.all !== false || talk.some((c) => t.clips.includes(c)))); let saved = 0;
  for (const [f, t] of list.toReversed()) { for (const k of tracks) { clearRange(p, k, f, t); ripple(k, t, f - t); } if (opts.all !== false) for (const m of p.markers) if (m.at >= t) m.at += f - t; else if (m.at > f) m.at = f; saved += t - f; }
  changed('doc'); return { cuts: list.length, saved };
}
export function activate(api) {
  api.commands.add('silence.cut', async () => {
    const clips = selectedClips(); if (!clips.some((c) => hasSound(ed.project, c))) return notify('Select the clips with the talking first.');
    const o = await ask('Cut Silence', [{ key: 'least', label: 'Pauses Longer Than', value: 0.5, min: 0.1, max: 10, step: 0.1, unit: 's' }, { key: 'keep', label: 'Leave Either Side', value: 0.12, min: 0, max: 2, step: 0.02, unit: 's' }, { key: 'all', label: 'Every track moves up', check: true, value: true }], ['Cut']); if (!o || o.button === 'Cancel') return null;
    const got = await cut(clips, o); if (got) flash(got.cuts ? `${got.cuts} pauses cut, ${secs(got.saved).toFixed(1)} s saved` : 'No pauses that long'); return got;
  }, { label: 'Cut S&ilence…', menu: 'Clip', enabled: () => selectedClips().length > 0 });
  api.menus.add({ path: 'E&xtensions/Cut Si&lence', label: '&Cut Silence…', command: 'silence.cut' });
  api.agent.tool({ name: 'cut_silence', kind: 'edit', description: 'Takes the pauses out of clips with talking and closes the gaps, every track in step. least: the shortest pause that goes, seconds; keep: what is left either side of the words; all: false moves only those clips\' own tracks.', input_schema: { type: 'object', properties: { clips: { type: 'array', items: { type: 'string' } }, least: { type: 'number' }, keep: { type: 'number' }, all: { type: 'boolean' } }, required: ['clips'] }, async run({ clips, ...o }) { const got = await cut(clips.map((id) => { const c = findClip(ed.project, id)?.clip; if (!c) throw new Error(`There is no clip ${id}.`); return c; }), o); if (!got) throw new Error('There is no sound in those clips.'); return `${got.cuts} pauses cut, ${secs(got.saved).toFixed(2)} s saved.`; } });
}
