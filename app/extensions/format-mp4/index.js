// Export to MP4 on the computer's own encoder.

import { ed } from '/js/editor.js';
import { fpsOf } from '/js/time.js';
import { ask, choose, notify } from '/js/dialog.js';
import { supportedVideo, snapshot } from '/js/export.js';
import { sendExport, waysToExport } from '/js/background.js';
import { pause } from '/js/player.js';
import { endTime, projectName } from '/js/editor.js';

const even = (n) => Math.max(16, Math.round(n / 2) * 2);
export async function save(given = null) {
  if (!endTime()) { notify('There is nothing on the timeline to export.'); return null; }
  pause();
  const p = ed.whole, [w, h] = p.size, fps = fpsOf(p.rate), kinds = await supportedVideo(even(w), even(h), fps, 12e6);
  if (!kinds.length) { notify('This computer has no encoder for a picture of this size.'); return null; }
  const sizes = [['1', `Full: ${even(w)} × ${even(h)}`], ...[[2160, '2160p'], [1440, '1440p'], [1080, '1080p'], [720, '720p'], [480, '480p']].filter(([n]) => n < Math.min(w, h)).map(([n, t]) => [String(n / Math.min(w, h)), `${t}: ${even((w * n) / Math.min(w, h))} × ${even((h * n) / Math.min(w, h))}`])];
  const r = given || await ask('Export MP4', [
    { key: 'codec', label: 'Format', options: kinds.map((k) => [k.id, k.label]), value: 'h264' }, { key: 'size', label: 'Size', options: sizes, value: '1' },
    { key: 'quality', label: 'Quality', options: [['0.05', 'Small File'], ['0.1', 'Good'], ['0.18', 'High'], ['0.32', 'Highest']], value: '0.18' }, { key: 'sound', label: 'Audio', check: true, value: true },
  ], waysToExport());
  if (!r) return null;
  const width = even(w * Number(r.size)), height = even(h * Number(r.size)), bitrate = Math.round(Math.min(120e6, Math.max(8e5, width * height * fps * Number(r.quality) * (r.codec === 'h264' ? 1 : 0.65))));
  const codec = (await supportedVideo(width, height, fps, bitrate)).find((k) => k.id === r.codec);
  if (!codec) { notify('This computer cannot encode that format at that size.'); return null; }
  const out = await window.bridge.exporting.begin({ name: projectName(), ext: 'mp4', label: 'MP4 Video' });
  if (!out) return null;
  const { ok, queued } = await sendExport({ later: r.button === 'Add to Queue', name: projectName(), path: out.path, kind: 'mp4', what: { ...snapshot(), codec, width, height, bitrate, sound: r.sound, token: out.token }, end: (done) => window.bridge.exporting.end(out.token, done) });
  if (ok && !given && !queued && (await choose('Exported.', { detail: out.path, buttons: ['Show in Folder', 'OK'], defaultId: 1, cancelId: 1 })) === 0) window.bridge.exporting.show(out.path);
  return ok ? out.path : null;
}
export function activate(api) { api.formats.add({ id: 'mp4', name: 'MP4', exts: ['mp4'], export: { label: '&MP4 Video…', accelerator: 'CmdOrCtrl+M', run: () => save() } }); }
