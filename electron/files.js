// Everything the page does with files: projects, media and exports. The page
// never names a file it wasn't given: it reads media through a token
// (app://<id>/media/<token>, with byte ranges, so a big file is never read
// whole), writes a project only where the user chose, and writes an export only
// to a file or folder chosen for it. Originals are only ever read.

const { app, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const brand = require('./brand');
const recent = require('./recent');
const { writeAtomic } = require('./write-file');
const autosave = require('./autosave');
const savePlace = require('./save-place');
const encoder = require('./encoder');
const exporter = require('./exporter');
const { readMatroska } = require('./matroska');

const TYPES = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml',
};
// What the page can't read itself: read through a light copy (encoder.js).
const FOREIGN = 'avi wmv asf mpg mpeg m2v vob mts m2ts ts flv f4v 3gp 3g2 mxf dv rm rmvb divx y4m aif aiff aifc wma ac3 eac3 amr caf mka mp2 tif tiff tga dpx exr psd jp2 heic heif'.split(' ');
const extOf = (f) => path.extname(f).slice(1).toLowerCase();
const isMedia = (f) => Object.hasOwn(TYPES, extOf(f)) || FOREIGN.includes(extOf(f));
const isProject = (f) => brand.exts.includes(extOf(f));
const MAX_PROJECT = 64 * 1024 * 1024;

const tokens = new Map();     // token -> path
const byPath = new Map();     // path -> token
const writable = new Set();   // projects the page may write
const jobs = new Map();       // token -> an export under way
const exported = new Set();   // what it may show in the folder

// For the tests: exports go straight into this folder, no dialog.
const autoDir = process.argv.find((a) => a.startsWith('--export-dir='))?.slice('--export-dir='.length);

async function grant(file) {
  const full = path.resolve(file);
  if (!isMedia(full)) return null;
  const st = await fsp.stat(full).catch(() => null);
  if (!st?.isFile()) return { path: full, name: path.basename(full), missing: true };
  const about = { path: full, name: path.basename(full), bytes: st.size, modified: Math.round(st.mtimeMs) };
  const copy = await encoder.copyOf(full, st);
  if (!copy && FOREIGN.includes(extOf(full))) return { ...about, foreign: true };
  let token = byPath.get(full);
  if (!token) { token = crypto.randomUUID(); byPath.set(full, token); }
  tokens.set(token, copy || full);
  return { ...about, url: `/media/${token}`, type: TYPES[extOf(copy || full)], size: copy ? (await fsp.stat(copy)).size : st.size, ...(copy && { copy: true }) };
}

// Answers app://<id>/media/<token>, whole or the range asked for.
async function serveMedia(token, req) {
  const file = tokens.get(token);
  if (!file) return new Response('Not found', { status: 404 });
  let size;
  try { size = (await fsp.stat(file)).size; } catch { return new Response('Gone', { status: 404 }); }
  const headers = { 'Content-Type': TYPES[extOf(file)], 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  let from = 0, to = size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { from = Number(m[1]); if (m[2]) to = Math.min(to, Number(m[2])); } else from = Math.max(0, size - Number(m[2]));
    if (from > to || from >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    status = 206;
    headers['Content-Range'] = `bytes ${from}-${to}/${size}`;
  }
  headers['Content-Length'] = String(Math.max(0, to - from + 1));
  if (!size) return new Response('', { status: 200, headers });
  const stream = fs.createReadStream(file, { start: from, end: to, highWaterMark: 1 << 20 });
  req.signal?.addEventListener('abort', () => stream.destroy(), { once: true });
  return new Response(Readable.toWeb(stream), { status, headers });
}

async function readProject(file) {
  const st = await fsp.stat(file);
  if (st.size > MAX_PROJECT) throw new Error('That project file is too big to be one of ours.');
  const text = await fsp.readFile(file, 'utf8');
  writable.add(file);
  await remember(file);
  return { path: file, text };
}
// What was chosen to open: a project, or media for the project there is, or both.
async function opened(list) {
  const file = list.find(isProject), media = (await Promise.all(list.map(grant))).filter(Boolean);
  if (!file && !media.length) return null;
  return { ...(file && await readProject(file)), media };
}
let onRecent = () => {};
async function remember(file) { try { await recent.add(file); await onRecent(); } catch (err) { console.error('Could not update the recent files:', err); } }

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/, '').slice(0, 150);

// { ticks, end, tracks: each picture track's clips as [at, length, 'comp', 'media' or 'made'] }.
const TICKS = 705600000, MAX_PEEK = 30 * 1048576;   // app/js/time.js; a bigger file would hold the window up
async function peek(file) {
  if ((await fsp.stat(file)).size > MAX_PEEK) return null;
  const { tracks } = JSON.parse(await fsp.readFile(file, 'utf8')), all = tracks.map((t) => (t.clips || []).filter((c) => Number.isFinite(c?.at) && Number.isFinite(c.length)));
  return {
    ticks: TICKS, end: all.flat().reduce((n, c) => Math.max(n, c.at + c.length), 0),
    tracks: all.filter((_, i) => tracks[i].kind === 'picture').map((list) => list.map((c) => [c.at, c.length, c.comp ? 'comp' : c.media ? 'media' : 'made'])),
  };
}

function register(getWin, hooks = {}) {
  onRecent = hooks.onRecent || onRecent;
  const ours = (e) => { const w = getWin(); return !!w && !w.isDestroyed() && e.sender === w.webContents; };
  const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => { if (!ours(e)) throw new Error('Not this window.'); return fn(...args); });
  // What the export window may do too: read the media, and write what it was given a token for.
  const shared = (name, fn) => ipcMain.handle(name, async (e, ...args) => { if (!ours(e) && !exporter.ours(e)) throw new Error('Not this window.'); return fn(...args); });

  // ---------- projects ----------
  handle('project:open', async () => {
    const media = [...Object.keys(TYPES), ...FOREIGN];
    const r = await dialog.showOpenDialog(getWin(), { title: 'Open', filters: [{ name: 'Projects and Media', extensions: [...brand.exts, ...media] }, { name: `${brand.name} Project`, extensions: brand.exts }, { name: 'Media', extensions: media }], properties: ['openFile', 'multiSelections'] });
    return r.canceled ? null : opened(r.filePaths);
  });
  handle('project:open-recent', async (file) => {
    if (!(await recent.has(file))) return null;
    try { return await readProject(file); } catch (err) { if (err.code === 'ENOENT') return { missing: true }; throw err; }
  });
  handle('project:start', async () => {
    const file = hooks.startFile?.();
    return file ? opened([file]).catch(() => null) : null;
  });
  // What another program left beside a project that is open: <folder>/<name>.json.
  handle('project:beside', async (file, name) => {
    if (!writable.has(file) || !/^[a-z][a-z-]{1,40}\.json$/.test(String(name))) return '';
    const at = path.join(path.dirname(file), name), st = await fsp.stat(at).catch(() => null);
    return st?.isFile() && st.size <= MAX_PROJECT ? fsp.readFile(at, 'utf8') : '';
  });
  handle('project:write', async (file, text) => {
    if (!writable.has(file) || typeof text !== 'string') throw new Error(`${brand.name} has no permission to write ${file}`);
    await writeAtomic(file, text);
    return file;
  });
  handle('project:save-as', async (name, text) => {
    if (typeof text !== 'string') throw new Error('Not a project.');
    const r = await savePlace.save(getWin(), { title: 'Save Project As', defaultPath: `${safeName(name) || 'Untitled'}.${brand.ext}`, filters: [{ name: `${brand.name} Project`, extensions: [brand.ext] }] });
    if (r.canceled || !r.filePath) return '';
    let file = r.filePath;
    if (extOf(file) !== brand.ext) file += `.${brand.ext}`;
    await writeAtomic(file, text);
    writable.add(file);
    await remember(file);
    return file;
  });
  // ---------- auto-saved copies ----------
  handle('autosave:keep', (o) => autosave.keep({ ...o, file: writable.has(o?.file) ? o.file : '' }));
  handle('autosave:settle', (key) => autosave.settle(typeof key === 'string' ? key : null));
  handle('autosave:list', () => autosave.list());
  // Its project's own file may be written again: the list says which that was.
  handle('autosave:open', async (file) => { const e = await autosave.open(file); if (e?.path) writable.add(e.path); return e; });

  handle('recent:list', (beside) => recent.list(beside));
  handle('recent:remove', async (file) => { await recent.remove(file); await onRecent(); });
  // What a project on the list has, without opening it, for its card; null if it can't be told.
  handle('recent:peek', async (file) => (isProject(String(file)) && await recent.has(file) ? peek(file).catch(() => null) : null));
  handle('recent:clear', async () => { await recent.clear(); await onRecent(); });

  // ---------- media ----------
  handle('media:choose', async (one) => {
    const kinds = [...Object.keys(TYPES), ...FOREIGN];
    const r = await dialog.showOpenDialog(getWin(), { title: one ? 'Find Media' : 'Import', filters: [{ name: 'Media', extensions: kinds }], properties: one ? ['openFile'] : ['openFile', 'multiSelections'] });
    return r.canceled ? [] : (await Promise.all(r.filePaths.map(grant))).filter(Boolean);
  });
  // The media a project lists, and files dropped on the window. Only media
  // files, and only to read.
  shared('media:grant', async (list) => Promise.all((Array.isArray(list) ? list : []).slice(0, 5000).map((p) => (typeof p === 'string' && path.isAbsolute(p) ? grant(p) : null))));

  // Where the pictures and sound of a Matroska or WebM file are.
  shared('media:index', async (file) => {
    if (typeof file !== 'string' || !byPath.has(path.resolve(file))) return null;
    const at = tokens.get(byPath.get(path.resolve(file)));
    return /\.(mkv|webm)$/i.test(at) ? readMatroska(at) : null;
  });
  // A copy the page can read of a file it was given (a project's or the user's).
  shared('media:lighten', async (file) => {
    if (typeof file !== 'string' || !path.isAbsolute(file) || !isMedia(file)) return null;
    const copy = await encoder.lighten(path.resolve(file), (v) => getWin()?.webContents.send('media:lightening', file, v));
    return copy ? grant(file) : null;
  });
  encoder.register({ ours, exporter: exporter.ours, win: getWin, used: (f) => byPath.has(f), autoDir, shown: (f) => exported.add(f), media: isMedia });

  // ---------- exports ----------
  // Written to a file beside the one chosen and moved over it when finished, so
  // an export that is stopped leaves what was there alone.
  handle('export:begin', async ({ name, ext, label } = {}) => {
    if (!/^[a-z0-9]{1,8}$/.test(String(ext))) throw new Error('Not a kind of file to export.');
    let file;
    if (autoDir) file = path.join(path.resolve(autoDir), `${safeName(name) || 'Export'}.${ext}`);
    else {
      const r = await savePlace.save(getWin(), { title: 'Export', defaultPath: `${safeName(name) || 'Export'}.${ext}`, filters: [{ name: String(label || ext.toUpperCase()).slice(0, 60), extensions: [ext] }] });
      if (r.canceled || !r.filePath) return null;
      file = r.filePath;
      if (extOf(file) !== ext) file += `.${ext}`;
    }
    // Never over media in use: originals are only read.
    if (byPath.has(path.resolve(file))) throw new Error('That file is used in the project. Choose another name.');
    const token = crypto.randomUUID(), part = `${file}.${process.pid}.part`;
    jobs.set(token, { file, part, handle: await fsp.open(part, 'w') });
    return { token, path: file };
  });
  shared('export:write', async (token, position, bytes) => {
    const job = jobs.get(token);
    if (!job?.handle || !(bytes instanceof Uint8Array) || !Number.isSafeInteger(position) || position < 0) throw new Error('That export is no longer under way.');
    let at = 0;
    while (at < bytes.length) at += (await job.handle.write(bytes, at, bytes.length - at, position + at)).bytesWritten;
  });
  handle('export:end', async (token, ok) => {
    const job = jobs.get(token);
    if (!job) return null;
    jobs.delete(token);
    if (job.dir) return job.dir;
    await job.handle.close();
    if (!ok) { await fsp.rm(job.part, { force: true }); return null; }
    await fsp.rename(job.part, job.file);
    exported.add(job.file);
    return job.file;
  });
  // A folder for a picture sequence.
  handle('export:folder', async () => {
    let dir;
    if (autoDir) dir = path.resolve(autoDir);
    else {
      const r = await savePlace.folder(getWin(), { title: 'Export To', properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return null;
      dir = r.filePaths[0];
    }
    const token = crypto.randomUUID();
    jobs.set(token, { dir });
    return { token, path: dir };
  });
  shared('export:file', async (token, name, bytes) => {
    const job = jobs.get(token);
    if (!job?.dir || !(bytes instanceof Uint8Array)) throw new Error('That export is no longer under way.');
    // Never over a file that is there.
    await fsp.writeFile(path.join(job.dir, safeName(name)), bytes, { flag: 'wx' });
  });
  handle('export:show', (file) => { if (exported.has(file)) shell.showItemInFolder(file); });

  app.on('will-quit', () => { for (const j of jobs.values()) if (j.part) try { fs.rmSync(j.part, { force: true }); } catch { /* in use */ } });
}

module.exports = { given: (f) => typeof f === 'string' && byPath.has(path.resolve(f)), register, serveMedia, isProject, isMedia, readProject, grant, mayWrite: (f) => typeof f === 'string' && writable.has(f) };
