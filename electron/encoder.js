// Runs FFmpeg: exports the page can't write itself (encoder-formats.js), and
// light copies of media the page can't read. FFmpeg is a program of its own,
// beside the app or installed; without one there is simply none of it.
//
// The page never says a command or a file: it picks a format and its choices,
// the place comes from the save window, and it is given a token to send
// pictures to (raw RGBA) and sound (raw 32-bit samples).

const { app, ipcMain } = require('electron');
const { spawn, execFile } = require('child_process');
const fs = require('fs'), fsp = require('fs/promises'), path = require('path'), crypto = require('crypto');
const F = require('./encoder-formats');
const savePlace = require('./save-place');

const EXE = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
function find() {
  const all = [process.resourcesPath && path.join(process.resourcesPath, 'ffmpeg'), path.join(__dirname, '..', 'native', 'ffmpeg'), ...(process.platform === 'win32' ? [path.join(process.env.ChocolateyInstall || 'C:\\ProgramData\\chocolatey', 'lib', 'ffmpeg', 'tools', 'ffmpeg', 'bin')] : []), ...(process.env.PATH || '').split(path.delimiter)];
  if (process.argv.includes('--no-ffmpeg')) return null;
  for (const f of all) { const p = f && path.join(f, EXE); try { if (p && fs.statSync(p).isFile()) return p; } catch { /* the next */ } }
  return null;
}
let asked = null;
const tool = () => (asked ||= new Promise((done) => {
  const exe = find(); if (!exe) { done(null); return; }
  execFile(exe, ['-hide_banner', '-encoders'], { windowsHide: true, maxBuffer: 1 << 22, timeout: 20000 }, (err, out) => { if (err) { done(null); return; } const set = new Set([...out.matchAll(/^ [VAS][A-Z.]{5} (\S+)/gm)].map((m) => m[1])); done({ exe, has: (n) => set.has(n) }); });
}));
const jobs = new Map(), running = new Set();
const clip = (s) => String(s).trim().split('\n').slice(-3).join(' ').slice(0, 400);
const start = (exe, args, cwd) => { const p = spawn(exe, args, { cwd, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }); running.add(p); p.said = ''; p.stderr.on('data', (d) => { p.said = (p.said + d).slice(-4000); }); p.stdin.on('error', () => {}); p.over = new Promise((ok) => { p.on('error', (e) => { p.said += e.message; ok(-1); }); p.on('exit', (c) => { running.delete(p); ok(c); }); }); return p; };
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f%]/g, '-').replace(/[. ]+$/, '').slice(0, 150);

// deps: ours(event), exporter(event) (the export window's), win(), used(file) (media in the project), autoDir, shown(file).
function register(deps) {
  const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => { if (!deps.ours(e)) throw new Error('Not this window.'); return fn(...args); });
  const shared = (name, fn) => ipcMain.handle(name, async (e, ...args) => { if (!deps.ours(e) && !deps.exporter?.(e)) throw new Error('Not this window.'); return fn(...args); });   // the export window's too
  const places = new Map();   // token -> file or folder chosen
  shared('encoder:formats', async () => { const t = await tool(); return t ? F.listed(t.has) : []; });
  // Where one goes: asked for as it is put in the queue. beside: in the folder of one chosen before.
  handle('encoder:place', async ({ format, options, name, beside } = {}) => {
    const f = F.byId.get(format); if (!f) throw new Error('There is no such format.');
    const ext = F.extOf(f, F.clean(f, options)), base = safeName(name) || 'Export'; let file;
    const dir = beside && places.has(beside) ? path.dirname(places.get(beside)) : deps.autoDir;
    if (dir) { file = path.join(path.resolve(dir), `${base}.${ext}`); if (beside) for (let i = 2; fs.existsSync(file) || [...places.values()].includes(file); i++) file = path.join(path.resolve(dir), `${base} ${i}.${ext}`); }
    else {
      const r = await savePlace.save(deps.win(), { title: 'Export', defaultPath: `${base}.${ext}`, filters: [{ name: f.name, extensions: [ext] }] });
      if (r.canceled || !r.filePath) return null;
      file = r.filePath; if (path.extname(file).slice(1).toLowerCase() !== ext) file += `.${ext}`;
    }
    if (deps.used(path.resolve(file))) throw new Error('That file is used in the project. Choose another name.');
    const token = crypto.randomUUID(); places.set(token, path.resolve(file)); return { token, path: path.resolve(file) };
  });
  shared('encoder:begin', async ({ place, format, options, width, height, fps, sound } = {}) => {
    const t = await tool(), f = F.byId.get(format), file = places.get(place);
    if (!t || !f || !file) throw new Error('That export has nowhere to go.');
    const n = (v, lo, hi) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new Error('That size or frame rate is out of range.'); return v; };
    const o = F.clean(f, options), ext = F.extOf(f, o), dir = await fsp.mkdtemp(path.join(app.getPath('temp'), 'export-'));
    // One exported again in another format keeps its place under its new ending.
    const out = path.extname(file).slice(1).toLowerCase() === ext ? file : `${file.replace(/\.[^.\\/]*$/, '')}.${ext}`;
    const job = { t, f, o, out, dir, width: f.soundOnly ? 0 : n(width, 2, 16384), height: f.soundOnly ? 0 : n(height, 2, 16384), fps: f.soundOnly ? [25, 1] : [n(fps?.[0], 1, 240000), n(fps?.[1], 1, 1001)], sound: sound && !f.silent ? path.join(dir, 'sound.raw') : null, passes: F.passesOf(format, o), id: format };
    if (job.sound) job.wave = await fsp.open(job.sound, 'w');
    const token = crypto.randomUUID(); jobs.set(token, job);
    return { token, passes: job.passes, clear: F.clearOf(f, o) };
  });
  const of = (token) => { const j = jobs.get(token); if (!j) throw new Error('That export is no longer under way.'); return j; };
  shared('encoder:sound', async (token, bytes) => { const j = of(token); if (!j.wave || !(bytes instanceof Uint8Array)) throw new Error('That export has no sound.'); await j.wave.write(bytes); });
  // The sound is all there: FFmpeg starts, for this pass.
  shared('encoder:pass', async (token, pass) => {
    const j = of(token); await j.wave?.close(); j.wave = null;
    const ext = path.extname(j.out), part = j.f.pictures ? path.join(j.dir, `p_%05d${ext}`) : path.join(j.dir, `out${ext}`); j.part = part;
    j.p = start(j.t.exe, F.command(j.id, j.o, { width: j.width, height: j.height, fps: j.fps, sound: j.sound, pass: j.passes > 1 ? pass : 0, log: path.join(j.dir, 'pass'), out: part }, j.t.has), j.dir);
  });
  shared('encoder:picture', async (token, bytes) => {
    const j = of(token);
    if (!(bytes instanceof Uint8Array) || bytes.length !== j.width * j.height * 4) throw new Error('Not a picture of the right size.');
    if (j.p.exitCode !== null) throw new Error(clip(j.p.said) || 'The encoder stopped.');
    if (!j.p.stdin.write(bytes)) await Promise.race([new Promise((r) => j.p.stdin.once('drain', r)), j.p.over]);
  });
  shared('encoder:passed', async (token) => { const j = of(token); j.p.stdin.end(); const c = await j.p.over; if (c) throw new Error(clip(j.p.said) || 'The encoder stopped.'); });
  shared('encoder:end', async (token, ok) => {
    const j = jobs.get(token); if (!j) return null; jobs.delete(token);
    try {
      await j.wave?.close(); if (j.p && j.p.exitCode === null && !ok) { j.p.kill(); await j.p.over; }
      if (!ok) return null;
      await fsp.mkdir(path.dirname(j.out), { recursive: true });
      const move = async (a, b) => fsp.rename(a, b).catch(async (e) => { if (e.code !== 'EXDEV') throw e; const part = `${b}.${process.pid}.part`; await fsp.copyFile(a, part); await fsp.rename(part, b); });
      if (j.f.pictures) {
        // A folder of its own beside the name given, never over pictures that are there.
        const base = path.basename(j.out, path.extname(j.out)); let to = j.out.slice(0, -path.extname(j.out).length); for (let i = 2; fs.existsSync(to); i++) to = `${j.out.slice(0, -path.extname(j.out).length)} ${i}`;
        await fsp.mkdir(to); for (const f of (await fsp.readdir(j.dir)).filter((x) => /^p_\d+\./.test(x))) await move(path.join(j.dir, f), path.join(to, f.replace(/^p/, base)));
        deps.shown(to); return to;
      }
      await move(j.part, j.out); deps.shown(j.out); return j.out;
    } finally { await fsp.rm(j.dir, { recursive: true, force: true }).catch(() => {}); }
  });
  app.on('will-quit', () => { for (const p of running) p.kill(); for (const j of jobs.values()) try { fs.rmSync(j.dir, { recursive: true, force: true }); } catch { /* in use */ } });

  // ---------- watched folders ----------
  // Media put in a folder the user chose is told to the page once it has stopped growing.
  const watched = new Map();
  handle('encoder:watch', async (dir) => {
    if (!dir) { const r = await savePlace.folder(deps.win(), { title: 'Watch Folder', properties: ['openDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; dir = r.filePaths[0]; allowed.add(dir); }
    if (!allowed.has(dir) || watched.has(dir)) return dir;
    const seen = new Set(await fsp.readdir(dir).catch(() => [])), sizes = new Map();
    watched.set(dir, setInterval(async () => { for (const n of await fsp.readdir(dir).catch(() => [])) { if (seen.has(n) || !deps.media(n)) continue; const st = await fsp.stat(path.join(dir, n)).catch(() => null); if (!st?.isFile()) continue; if (st.size && sizes.get(n) === st.size) { seen.add(n); const out = path.join(dir, 'Output'); await fsp.mkdir(out, { recursive: true }); const token = crypto.randomUUID(); places.set(token, path.join(out, 'x')); deps.win()?.webContents.send('encoder:found', { dir, file: path.join(dir, n), beside: token }); } else sizes.set(n, st.size); } }, 2000));
    return dir;
  });
  const allowed = new Set(deps.autoDir ? [path.join(path.resolve(deps.autoDir), 'watch')] : []);
  handle('encoder:unwatch', (dir) => { clearInterval(watched.get(dir)); watched.delete(dir); });
}

// ---------- light copies ----------
// What the page can't read is read through a copy it can, made once, kept by
// the file's place, size and date. The original is only ever read.
const store = () => path.join(app.getPath('userData'), 'media-copies'), making = new Map(), KEEP = 40 * 1024 ** 3;
const nameOf = (file, st) => crypto.createHash('sha256').update(`${path.resolve(file)}|${st.size}|${Math.round(st.mtimeMs)}`).digest('hex').slice(0, 32);
async function copyOf(file, st) { const at = path.join(store(), nameOf(file, st)); for (const e of ['mp4', 'webm', 'm4a', 'flac', 'png']) { const f = `${at}.${e}`; if (await fsp.stat(f).catch(() => null)) return f; } return null; }
function probe(exe, file) {
  return new Promise((done) => execFile(exe, ['-hide_banner', '-i', file], { windowsHide: true, timeout: 30000 }, (_e, _o, err) => {
    const v = [.../Stream #[^\n]*Video: [^\n]*/g[Symbol.matchAll](err)].map((m) => m[0]).filter((l) => !/attached pic/.test(l))[0] || '', a = /Stream #[^\n]*Audio:/.test(err), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
    done({ video: !!v, audio: a, clear: /yuva|rgba|bgra|argb|abgr|gbrap|ya8|ya16|pal8/.test(v), length: d ? d[1] * 3600 + d[2] * 60 + Number(d[3]) : 0, still: !d || /Video: (tiff|targa|dpx|exr|bmp|psd|jpeg2000|sgi|pcx)/.test(v) });
  }));
}
async function lighten(file, progress = () => {}) {
  const t = await tool(); if (!t) return null;
  const st = await fsp.stat(file), had = await copyOf(file, st); if (had) return had;
  const key = nameOf(file, st);
  if (!making.has(key)) making.set(key, (async () => {
    await fsp.mkdir(store(), { recursive: true });
    const i = await probe(t.exe, file); if (!i.video && !i.audio) throw new Error("This file can't be read here.");
    const ext = !i.video ? 'flac' : i.still ? 'png' : i.clear ? 'webm' : 'mp4', part = path.join(store(), `${key}.part.${ext}`);
    // Nearly as good as the original, and quick to move about in: a whole picture every half second.
    const video = i.still ? ['-frames:v', '1', '-c:v', 'png'] : i.clear ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-deadline', 'realtime', '-cpu-used', '6', '-row-mt', '1', '-crf', '16', '-b:v', '0', '-g', '12', '-c:a', 'libopus', '-b:a', '256k'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-vf', 'yadif=deint=interlaced,scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1', '-g', '12', '-bf', '0', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart'];
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-progress', 'pipe:2', '-y', '-protocol_whitelist', 'file', '-i', file, ...(i.video ? ['-map', '0:v:0', ...(i.still ? [] : ['-map', '0:a:0?']), ...video] : ['-map', '0:a:0', '-c:a', 'flac', '-sample_fmt', 's32']), part];
    const p = start(t.exe, args, store()); p.stderr.on('data', (d) => { const m = /out_time_us=(\d+)/.exec(d); if (m && i.length) progress(Math.min(1, m[1] / 1e6 / i.length)); });
    const c = await p.over; if (c) { await fsp.rm(part, { force: true }); throw new Error(clip(p.said.replace(/^\w+=.*$/gm, '')) || "This file can't be read here."); }
    const out = path.join(store(), `${key}.${ext}`); await fsp.rename(part, out); await tidy(out); return out;
  })().finally(() => making.delete(key)));
  return making.get(key);
}
// Past 40 GB the ones used longest ago go; they are made again if need be.
async function tidy(keep) { const l = await Promise.all((await fsp.readdir(store())).map(async (n) => { const f = path.join(store(), n), s = await fsp.stat(f).catch(() => null); return { f, size: s?.size || 0, at: Math.max(s?.atimeMs || 0, s?.mtimeMs || 0) }; })); let all = l.reduce((n, x) => n + x.size, 0); for (const x of l.sort((a, b) => a.at - b.at)) { if (all <= KEEP) break; if (x.f !== keep && !x.f.includes('.part.')) { await fsp.rm(x.f, { force: true }).catch(() => {}); all -= x.size; } } }

module.exports = { register, lighten, copyOf, tool };
