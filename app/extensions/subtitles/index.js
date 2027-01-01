// Subtitles: SRT and VTT in, as text clips on a track of their own; SRT out.

import { ed, changed, checkpoint, select, projectName } from '/js/editor.js';
import { addTrack, laidOut, newClip, nextId, valueAt } from '/js/model.js';
import { ticks, secs, snapFrame, frameTicks } from '/js/time.js';
import { notify } from '/js/dialog.js';

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
export function parse(text) {
  const out = [], at = (h, m, s, f) => (Number(h) || 0) * 3600 + Number(m) * 60 + Number(s) + Number(f.padEnd(3, '0')) / 1000;
  for (const part of text.replace(/\r/g, '').replace(/^\ufeff/, '').split(/\n{2,}/)) {
    const lines = part.split('\n'), i = lines.findIndex((l) => TIME.test(l));
    if (i < 0) continue;
    const m = TIME.exec(lines[i]), words = lines.slice(i + 1).join('\n').replace(/<[^>]+>|\{\\[^}]*\}/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    if (words) out.push({ from: at(m[1], m[2], m[3], m[4]), to: at(m[5], m[6], m[7], m[8]), text: words });
  }
  return out.sort((a, b) => a.from - b.from);
}
export function place(list) {
  const p = ed.project, H = p.size[1];
  checkpoint('Import Subtitles');
  const track = addTrack(p, 'picture'); track.name = 'Subtitles';
  let end = 0;
  for (const s of list) {
    const at = Math.max(end, snapFrame(ticks(s.from), p.rate)), stop = snapFrame(ticks(s.to), p.rate);
    if (stop <= at) continue;
    track.clips.push(newClip({ id: nextId(p, 'c'), kind: 'text', name: s.text.replace(/\n/g, ' ').slice(0, 60), at, length: Math.max(stop - at, Math.round(frameTicks(p.rate))), y: Math.round(H * 0.38), data: { text: s.text, size: Math.round(H / 20), strokeWidth: Math.max(2, Math.round(H / 270)), stroke: '#000000' }, ext: { subtitle: true } }));
    end = stop;
  }
  select([]); changed('doc');
  return track;
}
function open() {
  const f = document.createElement('input');
  f.type = 'file'; f.accept = '.srt,.vtt';
  f.addEventListener('change', async () => { const got = f.files[0]; if (!got) return; const list = parse(await got.text()); if (list.length) place(list); else notify('There are no subtitles in that file.'); });
  f.click();
}
const stamp = (t) => { const ms = Math.round(secs(t) * 1000), two = (n, k = 2) => String(n).padStart(k, '0'); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${two(ms % 1000, 3)}`; };
export const write = () => laidOut(ed.whole).filter(({ clip: c }) => c.kind === 'text' && c.ext.subtitle).sort((a, b) => a.at - b.at).map((c, i) => `${i + 1}\n${stamp(c.at)} --> ${stamp(c.at + c.length)}\n${valueAt(c.clip.data.text, 0)}\n`).join('\n');
async function save() {
  const text = write();
  if (!text) { notify('There are no subtitles on the timeline.'); return null; }
  const out = await window.bridge.exporting.begin({ name: projectName(), ext: 'srt', label: 'Subtitles' });
  if (!out) return null;
  await window.bridge.exporting.write(out.token, 0, new TextEncoder().encode(text));
  await window.bridge.exporting.end(out.token, true);
  return out.path;
}
export function activate(api) { api.formats.add({ id: 'srt', name: 'Subtitles', exts: ['srt'], import: { label: '&Subtitles…', run: open }, export: { label: 'S&ubtitles (SRT)…', run: save } }); for (const [label, command] of [['&Import…', 'file.import-srt'], ['&Export…', 'file.export-srt']]) api.menus.add({ path: 'E&xtensions/Su&btitles', label, command }); }
