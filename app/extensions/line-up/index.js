// Line Up by Sound: cameras and recorders of the same thing, put in step.
import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { addTrack, endOf, findClip, hasSound, placeClip } from '/js/model.js';
import { TICKS, secs, snapFrame } from '/js/time.js';
import { heard, levels } from '/js/hearing.js';
import { working } from '/js/loading.js';
import { notify } from '/js/dialog.js';
import { flash } from '/js/app.js';
import { offset, speakers } from './match.js';

const good = () => selectedClips().filter((c) => hasSound(ed.project, c)), alone = async (c, job) => { const x = await heard(c.at, endOf(c), { clips: [c], job }); return x && levels(x, 16000); };
const listen = (clips) => working('Listening', async (job) => { const out = []; for (const [i, c] of clips.entries()) { const l = await alone(c, { cancelled: job.cancelled, progress: (v) => job.progress((i + v) / clips.length, c.name) }); if (!l) return null; out.push(l); } return out; });
export async function lineUp(clips) {
  const p = ed.project, l = await listen(clips); if (!l) return null; const [first] = clips, moved = [], unsure = [];
  for (let i = 1; i < clips.length; i++) { const o = offset(l[0], l[i]); if (o.sure < 0.2) unsure.push(clips[i]); else moved.push([clips[i], first.at + Math.round((o.by * TICKS) / 100)]); }
  if (!moved.length) return { moved: 0, unsure };
  checkpoint('Line Up by Sound'); const early = Math.min(0, ...moved.map(([, at]) => at)); if (early < 0) moved.push([first, first.at]);
  for (const [c, at] of moved) { const { track } = findClip(p, c.id); track.clips = track.clips.filter((x) => x !== c); c.at = snapFrame(at - early, p.rate); const to = track.locked || track.clips.some((x) => x.at < endOf(c) && endOf(x) > c.at) ? addTrack(p, track.kind) : track; placeClip(p, to, c); }
  changed('doc'); return { moved: moved.length - (early < 0 ? 1 : 0), unsure };
}
// The pictures above whoever speaks are hidden while they do; every sound goes on.
export async function whoSpeaks(clips, hold = 1.5) {
  const p = ed.project, l = await listen(clips); if (!l) return null; const start = Math.min(...clips.map((c) => c.at)), pad = l.map((x, i) => { const n = Math.round(secs(clips[i].at - start) * 100), o = new Float32Array(n + x.length); o.set(x, n); return o; }), list = speakers(pad, Math.round(hold * 100));
  const order = clips.map((c) => p.tracks.findIndex((t) => t.clips.includes(c)));
  checkpoint('Cut to Who Speaks');
  clips.forEach((c, i) => { const k = []; for (const [s, who] of list) { const v = i !== who && order[i] < order[who] ? 0 : 100, t = Math.max(0, snapFrame(start + Math.round((s * TICKS) / 100), p.rate) - c.at); if (k.at(-1)?.[1] === v) continue; if (k.at(-1)?.[0] === t) k.pop(); k.push([t, v, 'hold']); } c.opacity = k.length > 1 ? { k } : k[0]?.[1] ?? 100; });
  changed('doc'); return list.length;
}
export function activate(api) {
  const many = { enabled: () => good().length > 1 };
  api.commands.add('line-up.go', async () => { const g = await lineUp(good()); if (g) { if (g.unsure.length) notify(`${g.unsure.map((c) => c.name).join(', ')}: nothing in common was heard.`); else flash(`${g.moved + 1} clips lined up`); } return g; }, { label: '&Line Up by Sound', menu: 'Clip', ...many });
  api.commands.add('line-up.speaks', async () => { const n = await whoSpeaks(good()); if (n) flash(`${n - 1} cuts`); return n; }, { label: 'Cut to Who &Speaks', ...many });
  for (const [label, command] of [['&Line Up by Sound', 'line-up.go'], ['Cut to Who &Speaks', 'line-up.speaks']]) api.menus.add({ path: 'E&xtensions/L&ine Up by Sound', label, command });
  api.agent.tool({ name: 'line_up', kind: 'edit', description: 'For several recordings of the same thing. action "sync" moves the clips so their sound lines up with the first one\'s; "speakers" shows whichever picture\'s person is speaking (each clip having a microphone of its own), as opacity keyframes.', input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['sync', 'speakers'] }, clips: { type: 'array', items: { type: 'string' } }, hold: { type: 'number', description: 'Shortest shot, seconds' } }, required: ['action', 'clips'] }, async run({ action, clips, hold }) { const list = clips.map((id) => { const c = findClip(ed.project, id)?.clip; if (!c || !hasSound(ed.project, c)) throw new Error(`${id} has no sound.`); return c; }); if (list.length < 2) throw new Error('It needs two clips or more.'); if (action === 'speakers') return `${await whoSpeaks(list, hold)} shots.`; const g = await lineUp(list); return `${g.moved} moved.${g.unsure.length ? ` Nothing in common was heard in ${g.unsure.map((c) => c.id).join(', ')}.` : ''} ${list.map((c) => `${c.id} starts at ${secs(c.at).toFixed(2)}`).join(', ')}.`; } });
}
