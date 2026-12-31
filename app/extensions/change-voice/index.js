// Change Voice: a clip's speech said again in another voice, with the same words,
// timing and acting (speech to speech). It goes on a track of its own and the
// original is kept, silent.

import { ed, asOne, changed, checkpoint, select, selectedClips } from '/js/editor.js';
import { addTrack, endOf, findClip, hasSound, mediaOf, newClip, nextId, placeClip } from '/js/model.js';
import { secs } from '/js/time.js';
import { heard } from '/js/hearing.js';
import { importFiles } from '/js/media.js';
import { working } from '/js/loading.js';
import { flash } from '/js/app.js';
import { notify } from '/js/dialog.js';
import { settings } from '/js/setting-rows.js';
import { ID } from '/js/brand.js';
import { el } from '/js/controls.js';
import { button, priced, ready, refused, report, sheet, spend, spendAll, spendForAgent } from '../elevenlabs/index.js';

const RATE = 48000, LONGEST = 300, KEY = `${ID}.change-voice`;
const byId = (id) => findClip(ed.project, id)?.clip || null;
// The clip that was recorded, for one already changed.
const recorded = (c) => (c?.ext.voice && byId(c.ext.voice.of)) || c;
const changedOf = (c) => ed.project.tracks.flatMap((t) => t.clips).find((x) => x.ext.voice?.of === c.id) || null;
const speaks = (c) => !!c && hasSound(ed.project, c);

// As it was recorded: its own level, fades and transitions are the new clip's.
async function soundOf(c, job) {
  const p = ed.project, bare = { ...c, gain: 1, pan: 0, fadeIn: 0, fadeOut: 0, transIn: undefined, transOut: undefined }, s = await heard(c.at, endOf(c), { clips: [bare], rate: RATE, job, project: { ...p, tracks: [{ ...p.tracks[0], clips: [bare] }] } }); if (!s) return null;
  const out = new Int16Array(s.length); for (let i = 0; i < s.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(s[i] * 32767))); return new Uint8Array(out.buffer);
}
function place(c, m, voice) {
  const p = ed.project, long = secs(c.length), got = secs(m.length), off = got - long, old = changedOf(c), was = c.ext.voiceWas || { gain: c.gain, fadeIn: c.fadeIn, fadeOut: c.fadeOut };
  // A little out, it is run a touch faster or slower so it ends together; more is said.
  const speed = Math.abs(off) > 0.02 && Math.abs(off) / long <= 0.03 ? got / long : 1;
  checkpoint('Change Voice');
  const n = newClip({ id: nextId(p, 'c'), kind: 'audio', name: `${c.name} (${voice.name})`, media: m.id, at: c.at, length: Math.max(1, Math.min(c.length, Math.floor(m.length / speed))), speed, pan: structuredClone(c.pan), ...structuredClone(was), ext: { voice: { of: c.id, id: voice.id, name: voice.name } } });
  if (old) { const t = findClip(p, old.id).track; t.clips.splice(t.clips.indexOf(old), 1); }
  c.ext.voiceWas = was; c.gain = 0; c.fadeIn = c.fadeOut = 0;
  let t = p.tracks.find((x) => x.kind === 'sound' && !x.locked && x.name === 'Voice' && !x.clips.some((o) => o.at < endOf(n) && endOf(o) > n.at)); if (!t) { t = addTrack(p, 'sound'); t.name = 'Voice'; }
  placeClip(p, t, n); select([n.id]); changed('doc'); return { clip: n, off: speed === 1 && Math.abs(off) > 0.05 ? off : 0 };
}
// What is asked of ElevenLabs for one clip, or { error }.
function wanted(clip, voice, { stability = 0.5, similarity = 0.75, again = false } = {}) {
  const c = recorded(clip), long = secs(c.length); if (!speaks(c)) return { error: 'That clip has no sound.' }; if (long > LONGEST) return { error: 'ElevenLabs takes 5 minutes at most at a time. Split the clip first.' };
  const same = JSON.stringify([mediaOf(ed.project, c)?.path, c.in, c.length, c.speed, c.time, c.effects, c.comp]);
  return { kind: 'voice', seconds: long, label: c.name, voice: voice.id, settings: { stability, similarity }, same, again };
}
// t: what was said of it, if it was asked about in a list.
export async function changeVoice(clip, voice, how = {}, t = null) {
  const c = recorded(clip), spec = wanted(clip, voice, how); if (spec.error) return spec;
  const r = await spend(spec, () => working('Listening', (job) => soundOf(c, job)), t); if (!r.made) return r;
  if (!byId(c.id)) return { error: 'The clip has gone. The new voice is kept in Generated Sounds.' };
  let out; await asOne('Change Voice', async () => { const [m] = await importFiles([r.made]); if (m) out = place(c, m, voice); }); return out ? { ...r, ...out } : { error: 'The new voice couldn’t be opened.' };
}
export function original(clip) {
  const c = recorded(clip), n = changedOf(c); if (!n || !c.ext.voiceWas) return; checkpoint('Original Voice');
  const t = findClip(ed.project, n.id).track; t.clips.splice(t.clips.indexOf(n), 1); Object.assign(c, c.ext.voiceWas); delete c.ext.voiceWas; select([c.id]); changed('doc');
}

async function open(clip) {
  if (!speaks(recorded(clip)) || !(await ready())) return; const { eleven } = window.bridge, c = recorded(clip), long = secs(c.length), got = await eleven.voices(true); if (got.error) { notify(got.error); return; } if (!got.voices.length) { notify('There are no voices in your ElevenLabs account.'); return; }
  let last = ''; try { last = localStorage.getItem(KEY) || ''; } catch { /* the first */ } const now = changedOf(c)?.ext.voice.id || last, say = new Audio(); let url = '';
  const r = await sheet('eleven', 'Change Voice', async (dlg, close) => {
    const l = el('label', '', 'Voice'), w = el('div', 'el-with'), pick = el('select'), hear = button('▶', async () => { if (!say.paused) { say.pause(); return; } const b = await eleven.sample(pick.value); if (!b || !dlg.isConnected) return; URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob([b])); say.src = url; say.play().catch(() => {}); }); hear.title = 'Hear the voice';
    for (const v of got.voices.toSorted((a, b) => a.name.localeCompare(b.name))) { const o = new Option(v.name, v.id, false, v.id === now); o.title = v.about; pick.add(o); }
    const mark = () => { const v = got.voices.find((x) => x.id === pick.value); hear.disabled = !v?.sample; pick.title = v?.about || ''; say.pause(); }; pick.addEventListener('change', mark); mark(); w.append(pick, hear); l.append(w);
    const s = settings(`${KEY}.settings`, [{ key: 'stability', label: 'Stability', kind: 'range', value: 0.5, min: 0, max: 100, step: 1, scale: 100, title: 'Lower follows the acting more, higher is steadier' }, { key: 'similarity', label: 'Similarity', kind: 'range', value: 0.75, min: 0, max: 100, step: 1, scale: 100, title: 'How closely it keeps to the chosen voice' }]), body = el('div'), row = el('div', 'buttons');
    const go = button('Change Voice', () => close({ voice: got.voices.find((v) => v.id === pick.value), ...s.values }), 'default'); dlg.append(l, body); s.mount(body); row.append(button('Cancel', () => close()), go); dlg.append(row); priced('Change Voice', 'voice', long).then((t) => { go.textContent = t; });
  });
  say.pause(); URL.revokeObjectURL(url); if (!r) return; localStorage.setItem(KEY, r.voice.id);
  const busy = changeVoice(c, r.voice, r); flash('Changing the voice…'); const out = await busy; refused(out); if (!out.clip) { flash(''); return; }
  if (out.off) notify(`The new voice is ${Math.abs(out.off).toFixed(2)} s ${out.off > 0 ? 'longer' : 'shorter'} than the original.`); else flash(out.credits ? `Voice changed, ${out.credits.toLocaleString('en-GB')} credits` : 'Voice changed, made before so nothing spent');
}

export function activate(api) {
  const one = () => { const l = selectedClips(); return l.length === 1 && speaks(recorded(l[0])) ? l[0] : null; }, back = () => { const c = one(); return c && changedOf(recorded(c)) ? c : null; };
  api.commands.add('voice.change', () => { const c = one(); return c && open(c); }, { label: 'Change &Voice…', menu: 'Clip', enabled: () => !!one() });
  api.commands.add('voice.original', () => { const c = back(); if (c) original(c); }, { label: 'Original Voice', enabled: () => !!back() });
  api.menus.add({ path: 'E&xtensions/&ElevenLabs', label: 'Change &Voice…', command: 'voice.change' }); api.menus.add({ path: 'E&xtensions/&ElevenLabs', label: '&Original Voice', command: 'voice.original' });
  api.timeline.layer({ id: 'voices', name: 'Changed Voices', items: () => [], clipMenuEnd: (c) => (speaks(recorded(c)) ? [['Change Voice…', () => open(c)], ...(changedOf(recorded(c)) ? [['Original Voice', () => original(c)]] : [])] : []) });
  api.agent.tool({ name: 'list_voices', kind: 'read', description: 'The voices in the user\'s ElevenLabs account, for change_voice. Free.', input_schema: { type: 'object', properties: {} }, async run() { const r = await window.bridge.eleven.voices(true); if (r.error) throw new Error(r.error); return r.voices.map((v) => `${v.id}: ${v.name}${v.about ? ` (${v.about})` : ''}`).join('\n') || 'There are none.'; } });
  api.agent.tool({
    name: 'change_voice', kind: 'edit', description: 'Says a clip\'s speech again in another voice, keeping the words, timing and acting (ElevenLabs speech to speech). The new voice goes on a track of its own and the original is kept, silent. It SPENDS THE USER\'S CREDITS, about 1,000 a minute: only when they asked for it, once for each clip they asked for. The same clip and voice again costs nothing; never set again: true (a new version, paid for) unless they ask for another. Give every clip in one call: the user is asked about them all at once. At most 5 minutes a clip. There is no text to speech.',
    input_schema: { type: 'object', properties: { clips: { type: 'array', minItems: 1, maxItems: 60, items: { type: 'string' } }, voice: { type: 'string', description: 'an id from list_voices' }, stability: { type: 'number', description: '0 to 1; 0.5' }, similarity: { type: 'number', description: '0 to 1; 0.75' }, again: { type: 'boolean' } }, required: ['clips', 'voice'] },
    async run(a) {
      const list = [...new Set(Array.isArray(a.clips) ? a.clips : [a.clip])].map((id) => { const c = byId(id); if (!c) throw new Error(`There is no clip ${id}.`); return c; }); if (!list.length || list.length > 60) throw new Error('clips is a list of 1 to 60.');
      const l = await window.bridge.eleven.voices(), v = l.voices?.find((x) => x.id === a.voice); if (l.error) return spendForAgent(() => l); if (!v) throw new Error('That voice isn’t in the user’s account. list_voices has those that are.');
      const specs = list.map((c) => { const s = wanted(c, v, a); if (s.error) throw new Error(`${c.id}: ${s.error}`); return s; });
      return report(await spendAll(specs, (i, t) => changeVoice(list[i], v, a, t)), (r) => `Added ${r.clip.id} in ${v.name}’s voice; the original is silent under it.${r.off ? ` It is ${Math.abs(r.off).toFixed(2)} s ${r.off > 0 ? 'longer' : 'shorter'} than the original.` : ''}`);
    },
  });
}
