// Taking a chapter from Narrative Studio. It writes narrative-flow.json beside the
// project, and opens the project; what is new there is taken in once.

import { ed, asOne, changed } from '/js/editor.js';
import { flash } from '/js/app.js';
import { run } from '/js/commands.js';
import { notify } from '/js/dialog.js';
import { working } from '/js/loading.js';
import { importFiles, relink } from '/js/media.js';
import { KEY } from './chapter.js';
import { everyTrack, newClip } from '/js/model.js';
import { canListen, heard, wordsIn } from '/js/hearing.js';
import { ticks } from '/js/time.js';
import { follow, layOut } from './layout.js';
import { fitted } from '/js/fitted-words.js';
import * as designs from './designs.js';

const str = (v) => (typeof v === 'string' ? v : ''), num = (v) => (Number.isFinite(v) ? v : 0), arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
function read(text) {
  const v = obj(JSON.parse(text));
  if (v.format !== KEY || v.version !== 1) throw new Error('This chapter was sent by another version of Narrative Studio.');
  return {
    stamp: str(v.stamp), book: str(v.book), title: str(v.title), totalSec: Math.max(0.1, num(v.totalSec)),
    characters: arr(v.characters).map((c) => ({ id: str(c?.id), name: str(c?.name) })).filter((c) => c.id),
    lines: arr(v.lines).map((l) => ({
      index: num(l?.index), speaker: str(l?.speaker), text: str(l?.text), start: num(l?.start), end: num(l?.end), measured: !!l?.measured, method: str(l?.method), silent: !!l?.silent,
      segs: arr(l?.segs).map((s) => ({ start: num(s?.start), dur: num(s?.dur) })),
      words: arr(l?.words).map((w) => ({ word: str(w?.word), start: num(w?.start), end: num(w?.end), ...(w?.italic && { italic: true }), ...(w?.bold && { bold: true }) })),
    })),
    design: v.design ? obj(v.design) : null, files: obj(v.files), fonts: arr(v.fonts).map(str).filter(Boolean), flows: arr(v.flows),
    sounds: arr(v.sounds).map((s) => ({ id: str(s?.id), path: str(s?.path), name: str(s?.name) || 'Sound', voice: !!s?.voice })).filter((s) => s.id && s.path),
  };
}
const mediaAt = async (paths) => {
  const granted = (await window.bridge.media.grant(paths)).filter((g) => g?.url);
  return granted.length ? importFiles(granted) : [];
};

// Puts a chapter's words where its voice says them. False if it can't be done, or was stopped.
export async function listenTo(p, pack, job) {
  const v = pack.sounds.find((s) => s.voice); if (!v || !p.media.some((m) => m.id === v.media)) return false;
  const only = { ...p, master: 1, tracks: [{ id: 'voice', kind: 'sound', muted: false, solo: false, gain: 1, pan: 0, clips: [{ ...newClip({ id: 'voice', kind: 'audio', media: v.media, at: 0, length: v.length }) }] }] };
  const x = await heard(0, ticks(pack.totalSec), { project: only, job: { cancelled: job.cancelled, progress: (k) => job.progress(k * 0.1, 'Lining Up the Words') } }), got = x && await wordsIn(x, job, 0.1);
  if (got?.error) console.error('The voice was not understood:', got.error);
  if (!got?.words?.length) return false;
  pack.lines = fitted(pack.lines, got.words); return true;
}
async function takeIn(sent, job) {
  const p = ed.whole, before = p.ext[KEY] ? structuredClone(p.ext[KEY]) : null;
  const pack = { ...(before || { design: sent.design || {}, files: {} }) };
  for (const k of ['stamp', 'book', 'title', 'totalSec', 'characters', 'lines']) pack[k] = sent[k];
  pack.files = { ...pack.files };
  for (const [file, path] of Object.entries(sent.files)) {
    if (pack.files[file]) continue;
    const [m] = await mediaAt([str(path)]);
    if (m) pack.files[file] = m.id;
  }
  pack.sounds = [];
  for (const s of sent.sounds) {
    const old = before?.sounds.find((x) => x.id === s.id), m = old && ed.whole.media.find((x) => x.id === old.media);
    let media = m;
    if (m && m.path !== s.path) { const [g] = await window.bridge.media.grant([s.path]); if (g?.url) await relink(m, g); } else if (!m) [media] = await mediaAt([s.path]);
    if (media) pack.sounds.push({ id: s.id, media: media.id, name: s.name, voice: s.voice, length: media.length });
  }
  // A track that has left the chapter leaves the timeline.
  for (const s of before?.sounds || []) if (!pack.sounds.some((x) => x.id === s.id)) for (const t of everyTrack(p)) t.clips = t.clips.filter((c) => c.media !== s.media);
  if (await canListen().catch(() => false)) await listenTo(p, pack, job);
  p.ext[KEY] = pack;
  if (before) follow(p, before, pack); else { p.name = pack.title || p.name; layOut(p, pack); }
  changed('doc');
  return !before;
}

let busy = false;
// opened(): called for a chapter that has just arrived for the first time.
export async function receive(opened) {
  const path = ed.path;
  if (busy || !path || !window.bridge.project.beside) return;
  busy = true;
  try {
    const text = await window.bridge.project.beside(path, `${KEY}.json`);
    if (!text) return;
    const sent = read(text);
    designs.arrived(sent);
    if (!sent.stamp || ed.path !== path || ed.whole.ext[KEY]?.stamp === sent.stamp) return;
    const first = await working('Opening the Chapter', (job) => asOne('Chapter from Narrative Studio', () => takeIn(sent, job)));
    if (first) { await run('file.save'); opened(); } else flash('The chapter is up to date with Narrative Studio.');
  } catch (err) {
    console.error('The chapter could not be opened:', err);
    notify('The chapter from Narrative Studio could not be opened.', err.message);
  } finally { busy = false; }
}
