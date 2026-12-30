// Autosave: copies of the project in the app's own data (electron/autosave.js),
// and the offer of unsaved work at the next start after a crash.

import { ID } from '/js/brand.js';
import { ed, changed, openProject } from '/js/editor.js';
import { readProject, writeProject } from '/js/model.js';
import { ask, choose, notify } from '/js/dialog.js';
import { grantMedia } from '/js/media.js';
import { busy } from '/js/loading.js';
import { mayLeave, flash } from '/js/app.js';

const KEY = `${ID}.autosave`, files = window.bridge.autosave;
const prefs = { on: true, minutes: 2 };
try { const v = JSON.parse(localStorage.getItem(KEY)); if (typeof v?.on === 'boolean') prefs.on = v.on; if (v?.minutes >= 1 && v.minutes <= 60) prefs.minutes = v.minutes; } catch { /* the usual */ }

// What is open: its key (its file, or one of its own until it has one), the
// change last kept, when unsaved work began, and whether a copy waits.
let now = null, writing = false;
const fresh = () => ({ key: ed.path || `new-${crypto.randomUUID()}`, revision: ed.revision, since: 0, waits: false });
const when = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export async function keep() {
  if (writing || !ed.dirty) return;
  writing = true;
  const mine = now, revision = ed.revision;
  try {
    await files.keep({ key: mine.key, file: ed.path, name: ed.whole.name, text: writeProject(ed.whole) });
    mine.revision = revision; mine.since = 0; mine.waits = true;
    // Saved, or another project opened, while it was being written.
    if (mine !== now || !ed.dirty) { await files.settle(mine.key); mine.waits = false; }
  } catch (err) { mine.since = performance.now(); console.warn('Autosave:', err); flash('Autosave could not write its copy'); } finally { writing = false; }
}
function tick() {
  if (!now || !prefs.on || !ed.dirty || ed.revision === now.revision) return;
  if (!now.since) now.since = performance.now();
  if (performance.now() - now.since >= prefs.minutes * 60000 && !busy()) keep();
}
const letGo = (x) => { if (x?.waits) { x.waits = false; files.settle(x.key).catch((err) => console.warn('Autosave:', err)); } };

async function bringBack(e) {
  const got = await files.open(e.file);
  if (!got) { notify('That copy is no longer there.'); return; }
  openProject(readProject(got.text), got.path);
  changed('doc');
  await grantMedia();
}
async function offer() {
  const e = (await files.list()).find((x) => x.pending);
  if (!e) return;
  const n = await choose('Recover unsaved work?', { detail: `${e.name}\n${when(e.at)}`, buttons: ['Recover', "Don't Recover"], defaultId: 0, cancelId: 1 });
  if (n === 0) { await bringBack(e); await new Promise((r) => setTimeout(r)); await keep(); if (now.key !== e.key) await files.settle(e.key); } else await files.settle();
}
async function restore() {
  const list = await files.list();
  if (!list.length) { notify('There are no autosaved copies yet.'); return; }
  const r = await ask('Restore Autosave', [{ key: 'file', label: 'Copy', options: list.map((e) => [e.file, `${e.name} (${when(e.at)})`]), value: list[0].file }], ['Restore']);
  if (r && await mayLeave()) await bringBack(list.find((e) => e.file === r.file));
}
async function settings() {
  const r = await ask('Autosave', [{ key: 'on', label: 'Autosave', check: true, value: prefs.on }, { key: 'minutes', label: 'Every (minutes)', value: prefs.minutes, min: 1, max: 60, step: 1 }]);
  if (!r) return;
  prefs.on = r.on; prefs.minutes = r.minutes;
  localStorage.setItem(KEY, JSON.stringify(prefs));
}
export function activate(api) {
  api.commands.add('autosave.restore', restore, { label: 'Restore Autosave…', menu: 'File', after: 'file.save-as' });
  api.commands.add('autosave.settings', settings, { label: 'Autosave…', menu: 'File', after: 'file.save-as' });
  // Once the app has started: unsaved work from last time is offered, unless a
  // reload has brought what was open back. Turned on later, there is nothing to offer.
  const cover = document.getElementById('loading'), starting = () => cover.classList.contains('starting');
  const begin = async () => { now ||= fresh(); if (ed.dirty) { await files.settle(); await keep(); } else await offer(); };
  const seen = new MutationObserver(() => { if (starting()) return; seen.disconnect(); begin().catch((err) => console.error('Autosave:', err)); });
  if (starting()) seen.observe(cover, { attributes: true }); else now = fresh();
  api.onChange((k) => {
    if (k.has('open')) {
      const was = now; now = fresh();
      if (was && was.key !== now.key) letGo(was);
    } else if (now && k.has('style') && !ed.dirty && now.waits) letGo(now);
    // Saved under a name for the first time, or another one.
    if (now && ed.path && now.key !== ed.path) { letGo(now); now = { ...fresh(), revision: ed.revision }; }
  });
  const timer = setInterval(tick, 2000);
  api.onDispose(() => { clearInterval(timer); seen.disconnect(); });
  api.menus.add({ path: 'E&xtensions/Autosave', label: '&Settings…', command: 'autosave.settings' });
  api.menus.add({ path: 'E&xtensions/Autosave', label: '&Restore…', command: 'autosave.restore' });
}
