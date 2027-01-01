// Auto-Duck: Clip > Auto-Duck…. Everything but the chosen clips is listened to,
// and where it can be heard their level goes down, in ordinary keyframes. The
// level from before is kept in clip.ext.duck, so it can be run again or undone.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { hasSound, isAnimated, valueAt, findClip, endOf } from '/js/model.js';
import { Mix, gainOf } from '/js/mixer.js';
import { RATE } from '/js/media.js';
import { secs, ticks, snapFrame } from '/js/time.js';
import { ask } from '/js/dialog.js';
import { working } from '/js/loading.js';
import { flash } from '/js/app.js';

const WINDOW = 960, LEAST = 0.12;   // samples in one look (20 ms); seconds of sound that count
const heard = (clips) => clips.filter((c) => hasSound(ed.project, c) && !findClip(ed.project, c.id).track.locked);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The level before ducking, unless it has been changed by hand since.
const before = (c) => (c.ext.duck && same(c.gain, c.ext.duck.made) ? c.ext.duck.base : c.gain);

// [[from, to]] in seconds: where the rest of the project can be heard.
async function voices(clips, o, job) {
  const from = Math.min(...clips.map((c) => c.at)), to = Math.max(...clips.map(endOf)), a = Math.floor((secs(from) * RATE) / WINDOW) * WINDOW, b = Math.ceil(secs(to) * RATE);
  const p = { ...ed.project, master: 1, tracks: ed.project.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => !clips.includes(c)) })) };
  const mix = new Mix(p), out = [], over = gainOf(o.above), block = WINDOW * 50;
  for (let i = a; i < b; i += block) {
    if (job.cancelled()) return null;
    const [L, R] = await mix.take(i, block);
    for (let w = 0; w < block; w += WINDOW) {
      let sum = 0;
      for (let k = w; k < w + WINDOW; k++) sum += Math.max(L[k] * L[k], R[k] * R[k]);
      if (Math.sqrt(sum / WINDOW) < over) continue;
      const s = (i + w) / RATE, e = s + WINDOW / RATE, last = out.at(-1);
      if (last && s - last[1] < 0.1) last[1] = e; else out.push([s, e]);
    }
    job.progress((i + block - a) / (b - a));
  }
  // Clicks don't count, and a short gap stays down.
  const gap = Math.max(o.gap, 2 * o.fade + 0.02), kept = [];
  for (const [s, e] of out) { if (e - s < LEAST) continue; const last = kept.at(-1); if (last && s - last[1] < gap) last[1] = e; else kept.push([s, e]); }
  return kept;
}
function level(clip, spans, o) {
  const base = structuredClone(before(clip)), low = gainOf(-o.by), at = secs(clip.at), dip = { k: [] };
  for (const [s, e] of spans) for (const [t, v] of [[s - o.fade, 1], [s, low], [e, low], [e + o.fade, 1]]) dip.k.push([snapFrame(ticks(t), ed.project.rate) - clip.at, v, 'linear']);
  const L = clip.length, spots = new Set([0, L, ...dip.k.map((e) => e[0]), ...(isAnimated(base) ? base.k.map((e) => e[0]) : [])]);
  const k = [...spots].filter((t) => t >= 0 && t <= L).sort((x, y) => x - y).map((t) => [t, valueAt(base, t) * valueAt(dip, t), 'linear']);
  // Points in the middle of a level stretch say nothing.
  return { base, made: { k: k.filter((e, i) => !i || i === k.length - 1 || !(k[i - 1][1] === e[1] && k[i + 1][1] === e[1])) } };
}
// Returns how many stretches of speech there were over the clips, or null if it was cancelled.
export async function duck(clips, o) {
  const list = heard(clips);
  if (!list.length) return 0;
  const spans = await working('Listening for Speech', (job) => voices(list, o, job));
  if (!spans) return null;
  const work = list.map((c) => ({ c, mine: spans.filter(([s, e]) => e + o.fade > secs(c.at) && s - o.fade < secs(endOf(c))) }));
  if (work.some((w) => w.mine.length || w.c.ext.duck)) {
    checkpoint('Auto-Duck');
    for (const { c, mine } of work) {
      if (!mine.length) { c.gain = structuredClone(before(c)); delete c.ext.duck; continue; }
      const { base, made } = level(c, mine, o);
      c.gain = made; c.ext.duck = { base, made: structuredClone(made), by: o.by, fade: o.fade, gap: o.gap, above: o.above };
    }
    changed('doc');
  }
  return spans.length;
}
const USUAL = { by: 12, fade: 0.3, gap: 1, above: -40 };
const said = (n) => (n ? `Lowered under ${n} ${n === 1 ? 'stretch' : 'stretches'} of sound` : 'Nothing else can be heard there');
async function dialog() {
  const clips = heard(selectedClips());
  if (!clips.length) return;
  const was = { ...USUAL, ...clips.find((c) => c.ext.duck)?.ext.duck };
  const r = await ask('Auto-Duck', [
    { key: 'by', label: 'Lower By (dB)', value: was.by, min: 1, max: 60, step: 0.5 }, { key: 'fade', label: 'Fade (s)', value: was.fade, min: 0.05, max: 3, step: 0.05 },
    { key: 'gap', label: 'Shortest Gap (s)', value: was.gap, min: 0, max: 10, step: 0.1 }, { key: 'above', label: 'Speech Above (dB)', value: was.above, min: -70, max: -10, step: 1 },
  ]);
  if (!r) return;
  const n = await duck(clips, r);
  if (n !== null) flash(said(n));
}
const ducked = () => heard(selectedClips()).filter((c) => c.ext.duck);
function remove() {
  const list = ducked();
  if (!list.length) return;
  checkpoint('Remove Ducking');
  // Keyframes changed by hand since are the user's: only the note goes.
  for (const c of list) { c.gain = structuredClone(before(c)); delete c.ext.duck; }
  changed('doc');
}
export function activate(api) {
  api.commands.add('clip.remove-duck', remove, { label: 'Remove Duc&king', menu: 'Clip', after: 'clip.normalise', enabled: () => ducked().length > 0 });
  api.commands.add('clip.auto-duck', dialog, { label: 'A&uto-Duck…', menu: 'Clip', after: 'clip.normalise', enabled: () => heard(selectedClips()).length > 0 });
  api.agent.tool({ name: 'duck_sound', kind: 'edit', description: 'Lowers clips (music) with level keyframes while the rest of the project can be heard. clips: their ids; by: dB (12); fade: seconds (0.3); gap: the shortest gap to come back up in, seconds (1); above: dB that counts as speech (-40).',
    input_schema: { type: 'object', properties: { clips: { type: 'array', items: { type: 'string' } }, by: { type: 'number' }, fade: { type: 'number' }, gap: { type: 'number' }, above: { type: 'number' } }, required: ['clips'] },
    async run({ clips, ...o }) { const list = clips.map((id) => { const f = findClip(ed.project, id); if (!f) throw new Error(`There is no clip ${id}.`); return f.clip; }), v = { ...USUAL, ...o }; for (const [k, lo, hi] of [['by', 1, 60], ['fade', 0.05, 3], ['gap', 0, 10], ['above', -70, -10]]) if (!(v[k] >= lo && v[k] <= hi)) throw new Error(`${k} goes from ${lo} to ${hi}.`); const n = await duck(list, v); return n === null ? 'Cancelled.' : `${said(n)}.`; } });
  api.menus.add({ path: 'E&xtensions/Auto-Duck', label: 'A&uto-Duck…', command: 'clip.auto-duck' });
  api.menus.add({ path: 'E&xtensions/Auto-Duck', label: '&Remove Ducking', command: 'clip.remove-duck' });
}
