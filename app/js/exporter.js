// The page in the export window (electron/exporter.js), which nobody sees: the app
// with the extensions that make pictures and sound, and no document of its own.
// It is told what to make, and says how far it has got.

import { openProject } from './editor.js';
import { grantMedia } from './media.js';
import { DO } from './background.js';

export const isExporter = () => new URLSearchParams(location.search).has('exports');
const stopped = new Set();

export function startExporter() {
  const b = window.bridge.exporter;
  b.onStop((id) => stopped.add(id));
  let turn = Promise.resolve();
  b.onJob((id, kind, what) => {
    turn = turn.then(async () => {
      let last = 0;
      const job = { cancelled: () => stopped.has(id), progress(v, text) { const now = performance.now(); if (now - last < 100 && v < 1) return; last = now; b.progress(id, v, text); } };
      try {
        openProject(what.project);
        await grantMedia();
        b.done(id, await DO[kind](what, job));
      } catch (err) { b.done(id, { error: err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') || 'It could not be exported.' }); }
      stopped.delete(id);
    });
  });
  b.ready();
}
