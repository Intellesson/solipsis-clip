// WAV: the sound of the project on its own.

import { ed, endTime, projectName } from '/js/editor.js';
import { notify } from '/js/dialog.js';
import { snapshot } from '/js/export.js';
import { sendExport } from '/js/background.js';
import { pause } from '/js/player.js';

export async function save() {
  if (!endTime()) { notify('There is nothing on the timeline to export.'); return null; }
  pause();
  const out = await window.bridge.exporting.begin({ name: projectName(), ext: 'wav', label: 'WAV Audio' });
  if (!out) return null;
  const { ok } = await sendExport({ name: projectName(), path: out.path, kind: 'wav', what: { ...snapshot(), token: out.token }, end: (done) => window.bridge.exporting.end(out.token, done) });
  return ok ? out.path : null;
}
export function activate(api) { api.formats.add({ id: 'wav', exts: ['wav'], name: 'WAV', export: { label: '&WAV Audio…', run: save } }); }
