// Beat Markers: marks the music's beats; and cuts clips so each change is on one.
import { ed, changed, checkpoint, select, selectedClips } from '/js/editor.js';
import { endOf, findClip, hasSound, mediaOf, runsOn } from '/js/model.js';
import { secs, snapFrame, ticks } from '/js/time.js';
import { heard } from '/js/hearing.js';
import { working } from '/js/loading.js';
import { ask, notify } from '/js/dialog.js';
import { beatsIn } from './beats.js';

const NAME = /^Beat \d+/, sounding = () => { const p = ed.project, s = selectedClips().filter((c) => hasSound(p, c)); return s.length ? s : p.tracks.filter((t) => t.kind === 'sound' && !t.muted).flatMap((t) => t.clips); };
export async function find(clips, every = 1, first = 0) {
  if (!clips.length) return null; const a = Math.min(...clips.map((c) => c.at)), x = await working('Finding the Beats', (job) => heard(a, Math.max(...clips.map(endOf)), { clips, job })); if (!x) return null;
  const got = beatsIn(x); return { bpm: got.bpm, at: got.beats.filter((_b, i) => i % every === first % every).map((b) => snapFrame(a + ticks(b), ed.project.rate)) };
}
export function mark(at) { checkpoint('Beat Markers'); const p = ed.project; p.markers = [...p.markers.filter((m) => !NAME.test(m.name)), ...at.map((t, i) => ({ at: t, name: `Beat ${i + 1}` }))].sort((a, b) => a.at - b.at); changed('doc'); }
const beats = () => ed.project.markers.filter((m) => NAME.test(m.name)).map((m) => m.at);
// Each of the clips lasts from one beat to the next (or `span` beats on), one after another.
export function cutTo(clips, at, span = 1) {
  const p = ed.project, list = clips.map((c) => findClip(p, c.id)).filter((f) => f && f.track.kind === 'picture' && !f.track.locked).sort((a, b) => a.clip.at - b.clip.at); if (!list.length) return 0;
  const from = Math.max(0, at.findIndex((t) => t >= list[0].clip.at - ticks(0.1))), marks = at.slice(from).filter((_t, i) => i % span === 0); if (marks.length < 2) return 0;
  checkpoint('Cut to Beats'); const track = list[0].track, ids = new Set(list.map((f) => f.clip.id)); let n = 0;
  for (const { clip, track: t } of list) t.clips = t.clips.filter((c) => c !== clip);
  const end = marks.at(Math.min(list.length, marks.length - 1)); track.clips = track.clips.filter((c) => endOf(c) <= marks[0] || c.at >= end);
  for (const { clip } of list) { if (n >= marks.length - 1) break; const m = mediaOf(p, clip), most = m && runsOn(p, clip) && !clip.time ? (m.length - clip.in) / clip.speed : Infinity; clip.at = marks[n]; clip.length = Math.max(1, Math.min(marks[n + 1] - marks[n], Math.floor(most))); track.clips.push(clip); n++; }
  track.clips.sort((a, b) => a.at - b.at); select([...ids]); changed('doc'); return n;
}
const EVERY = [['1', 'Every Beat'], ['2', 'Every 2nd'], ['4', 'Every 4th'], ['8', 'Every 8th']];
export function activate(api) {
  api.commands.add('beats.mark', async () => { const clips = sounding(); if (!clips.length) return notify('Select the music first.'); const o = await ask('Mark the Beats', [{ key: 'every', label: 'Mark', options: EVERY, value: '1' }], ['Mark']); if (!o || o.button === 'Cancel') return null; const got = await find(clips, Number(o.every)); if (!got) return null; if (!got.at.length) return notify('No steady beat was found.'); mark(got.at); return got.at.length; }, { label: 'Mark the &Beats…', menu: 'Playback' });
  api.commands.add('beats.cut', async () => { if (!beats().length) return notify('Mark the beats first.'); const o = await ask('Cut to the Beats', [{ key: 'span', label: 'Each Clip Lasts', options: [['1', '1 Marker'], ['2', '2 Markers'], ['4', '4 Markers']], value: '1' }], ['Cut']); if (o && o.button !== 'Cancel') cutTo(selectedClips(), beats(), Number(o.span)); return null; }, { label: '&Cut Clips to the Beats…', enabled: () => selectedClips().length > 0 });
  for (const [label, command] of [['&Mark the Beats…', 'beats.mark'], ['&Cut Clips to the Beats…', 'beats.cut']]) api.menus.add({ path: 'E&xtensions/&Beat Markers', label, command });
  api.agent.tool({ name: 'beats', kind: 'edit', description: 'The beats of the music. action "find" gives the tempo and the time of every beat in seconds and changes nothing; "mark" puts markers on them; "cut" makes each of the clips last from one beat to the next, one after another from the first one\'s place. music: clips to listen to (all sound tracks if left out). every: 2 is every second beat.', input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['find', 'mark', 'cut'] }, music: { type: 'array', items: { type: 'string' } }, clips: { type: 'array', items: { type: 'string' } }, every: { type: 'number' } }, required: ['action'] },
    async run({ action, music, clips = [], every = 1 }) { const of = (l) => l.map((id) => { const c = findClip(ed.project, id)?.clip; if (!c) throw new Error(`There is no clip ${id}.`); return c; }), list = music ? of(music) : ed.project.tracks.filter((t) => t.kind === 'sound').flatMap((t) => t.clips), got = await find(list, every); if (!got?.at.length) throw new Error('No steady beat was found.'); if (action === 'mark') mark(got.at); const n = action === 'cut' ? cutTo(of(clips), got.at) : 0; return `${got.bpm} beats a minute.${n ? ` ${n} clips cut.` : ''}\n${got.at.map((t) => secs(t).toFixed(2)).join(' ')}`; } });
}
