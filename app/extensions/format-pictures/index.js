// PNG: one frame, or all of them in a folder.

import { ed, endTime, projectName } from '/js/editor.js';
import { ask, choose, notify } from '/js/dialog.js';
import { snapshot } from '/js/export.js';
import { frameCanvas, waitReady } from '/js/render.js';
import { Pictures } from '/js/media.js';
import { sendExport, waysToExport } from '/js/background.js';
import { pause } from '/js/player.js';
import { timecode } from '/js/time.js';

export async function frame(clear = false) {
  pause();
  const own = new Pictures(10);
  try {
    await waitReady(ed.project);
    const c = await frameCanvas(ed.project, ed.t, own, { clear }), bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    const out = await window.bridge.exporting.begin({ name: `${ed.inside.length ? ed.project.name : projectName()} ${timecode(ed.t, ed.project.rate).replace(/:/g, '.')}`, ext: 'png', label: 'PNG Picture' });
    if (!out) return null;
    await window.bridge.exporting.write(out.token, 0, bytes);
    await window.bridge.exporting.end(out.token, true);
    return out.path;
  } finally { own.close(); }
}
async function all() {
  if (!endTime()) { notify('There is nothing on the timeline to export.'); return; }
  pause();
  const r = await ask('Export PNG Sequence', [{ key: 'width', label: 'Width', value: ed.whole.size[0], min: 16, max: 8192, step: 2 }, { key: 'clear', label: 'Transparent', check: true, value: false }], waysToExport());
  if (!r) return;
  const out = await window.bridge.exporting.folder();
  if (!out) return;
  const { ok, queued } = await sendExport({ later: r.button === 'Add to Queue', name: projectName(), path: out.path, kind: 'pictures', what: { ...snapshot(), name: projectName(), width: r.width, clear: r.clear, token: out.token }, end: () => window.bridge.exporting.end(out.token, true) });
  if (ok && !queued && (await choose('Exported.', { detail: out.path, buttons: ['Show in Folder', 'OK'], defaultId: 1, cancelId: 1 })) === 0) window.bridge.exporting.show(out.path);
}
export function activate(api) {
  api.formats.add({ id: 'frame', name: 'PNG Frame', exts: ['png'], export: { label: 'Current &Frame (PNG)…', accelerator: 'CmdOrCtrl+Alt+S', run: () => frame() } });
  api.formats.add({ id: 'png-sequence', name: 'PNG Sequence', export: { label: 'PNG &Sequence…', run: all } });
}
