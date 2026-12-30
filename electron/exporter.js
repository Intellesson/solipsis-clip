// The export window: a second page of the app that is never seen, with a process
// of its own, which does the exporting (app/js/exporter.js), so the user carries
// on working at full speed meanwhile. The page in front keeps the queue and says
// what is to be made; here it is only passed on. The window is made when it is
// first needed, and goes a while after the last export.

const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');

const START_IN = 30000, REST = 60000;
// What has no part in a picture or a sound: not started there, nor what needs them.
const NOT_THERE = new Set(['autosave', 'burn-ward', 'updates', 'versions', 'extension-sharing', 'write-extensions', 'elevenlabs', 'credit-cap', 'themes']);

let hidden = null, ready = null, resting = null, made = () => {};
const jobs = new Map();   // id -> { done, fail }
const alive = () => !!hidden && !hidden.isDestroyed();
const ours = (e) => alive() && e.sender === hidden.webContents;
const busy = () => jobs.size > 0;

function there(list) {
  const out = new Set(NOT_THERE);
  for (let n = -1; n !== out.size;) { n = out.size; for (const e of list) if ((e.requires || []).some((r) => out.has(r))) out.add(e.id); }
  return list.filter((e) => !out.has(e.id));
}

function open(brand) {
  clearTimeout(resting);
  if (alive()) return ready;
  const w = hidden = new BrowserWindow({ width: 1200, height: 800, show: false, skipTaskbar: true, title: `${brand.name} Export`, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  const log = process.argv.includes('--log');
  w.webContents.on('console-message', (e) => { if (log || e.level === 'error') console.log(`[export:${e.level}] ${e.message}`); });
  ready = new Promise((ok, no) => {
    const late = setTimeout(() => { no(new Error('The export window did not start.')); close(); }, START_IN);
    made = () => { clearTimeout(late); ok(); };
    w.webContents.on('render-process-gone', (_e, d) => { clearTimeout(late); no(new Error('The export window stopped.')); fail(`The export stopped (${d?.reason || 'it crashed'}).`); if (hidden === w) close(); });
  });
  ready.catch(() => {});
  w.loadURL(`app://${brand.id}/index.html?exports`);
  return ready;
}
function fail(why) { for (const [id, j] of [...jobs]) { jobs.delete(id); j.fail(new Error(why)); } }
function close() { clearTimeout(resting); const w = hidden; hidden = null; fail('The export was stopped.'); if (w && !w.isDestroyed()) w.destroy(); }

// o: { fromPage(event), brand, send(channel, …) to the page in front }.
function register({ fromPage, brand, send }) {
  ipcMain.handle('exporter:run', async (e, id, kind, what) => {
    if (!fromPage(e) || typeof id !== 'string' || typeof kind !== 'string') throw new Error('Not this window.');
    const over = new Promise((done, no) => jobs.set(id, { done, fail: no }));
    over.catch(() => {});
    try { await open(brand); } catch (err) { jobs.delete(id); return { absent: err.message }; }
    if (jobs.has(id)) hidden.webContents.send('exporter:job', id, kind, what);
    try { return await over; } finally { if (!busy()) { clearTimeout(resting); resting = setTimeout(() => { if (!busy()) close(); }, REST); } }
  });
  ipcMain.on('exporter:stop', (e, id) => { if (fromPage(e) && alive() && jobs.has(id)) hidden.webContents.send('exporter:stop', id); });
  ipcMain.on('exporter:ready', (e) => { if (ours(e)) made(); });
  ipcMain.on('exporter:progress', (e, id, v, text) => { if (ours(e) && jobs.has(id)) send('exporter:progress', id, v, text); });
  ipcMain.on('exporter:done', (e, id, r) => { const j = ours(e) && jobs.get(id); if (!j) return; jobs.delete(id); if (r?.error) j.fail(new Error(r.error)); else j.done({ ok: !!r?.ok, path: r?.path }); });
}

module.exports = { register, ours, there, busy, close };
