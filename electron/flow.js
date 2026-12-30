// Google Flow, which has no way in for other apps and isn't driven by us: the
// prompt goes on the clipboard and its page opens in the user's own browser,
// where they paste and download. While shots are waited for, the Downloads
// folder is looked at for new videos; only those are given to the page, and one
// the system says came from another site is left alone.

const { app, clipboard, nativeImage, shell } = require('electron');
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { showTab, FLOW } = require('./browser-tab');

const PAGE = 'https://flow.google.com/', VIDEO = /\.(mp4|webm|mov|m4v)$/i;
const THEIRS = /(^|\.)(google\.com|google|googleapis\.com|googleusercontent\.com)$/i;

// What Windows notes beside a downloaded file: whether it says another site.
function elsewhere(note) {
  const hosts = [...String(note).matchAll(/^(?:ReferrerUrl|HostUrl)=(?:blob:)?https?:\/\/([^/:\s]+)/gmi)].map((m) => m[1]);
  return hosts.length > 0 && !hosts.some((h) => THEIRS.test(h));
}

function watch(dir, found, { every = 1200, noteOf = (f) => fsp.readFile(`${f}:Zone.Identifier`, 'utf8').catch(() => '') } = {}) {
  let timer = null, seen = null; const sizes = new Map();
  const list = async () => (await fsp.readdir(dir).catch(() => []));
  async function look() {
    const names = await list(), there = new Set(names);
    if (!seen) { seen = there; return; }
    for (const n of seen) if (!there.has(n)) seen.delete(n);
    for (const n of names) {
      if (seen.has(n) || !VIDEO.test(n)) continue;
      const file = path.join(dir, n), st = await fsp.stat(file).catch(() => null);
      // Whole once it has stopped growing; Firefox writes beside it in a .part.
      if (!st?.isFile() || !st.size || there.has(`${n}.part`) || sizes.get(n) !== st.size) { if (st) sizes.set(n, st.size); continue; }
      seen.add(n); sizes.delete(n);
      if (!elsewhere(await noteOf(file))) await found(file);
    }
  }
  const round = async () => { try { await look(); } catch (err) { console.warn('Downloads:', err.message); } if (timer) timer = setTimeout(round, every); };
  return {
    // What is there as it starts isn't new.
    async start() { if (timer) return; timer = 1; seen = null; await look(); if (timer) timer = setTimeout(round, every); },
    stop() { clearTimeout(timer); timer = null; },
  };
}

// The browsers Windows knows of, from what reg.exe prints: [{ id, name, exe }].
function browsersIn(said) {
  const got = new Map(); let id = '', open = false;
  for (const line of String(said).split(/\r?\n/)) {
    const key = /^HKEY.*\\StartMenuInternet\\([^\\]+)(\\.*)?$/i.exec(line.trim());
    if (key) { id = key[1]; open = /^\\shell\\open\\command$/i.test(key[2] || ''); if (!key[2] && !got.has(id)) got.set(id, { id, name: '', exe: '' }); if (key[2] && !open) id = ''; continue; }
    const value = /\sREG_(?:EXPAND_)?SZ\s+(.+)$/.exec(line), b = got.get(id); if (!value || !b) continue;
    if (open) b.exe ||= (/^"([^"]+\.exe)"/i.exec(value[1]) || /^(.+?\.exe)/i.exec(value[1]) || [])[1] || ''; else b.name ||= value[1].trim();
  }
  const names = new Set();
  return [...got.values()].filter((b) => b.exe && b.name && path.isAbsolute(b.exe) && !/iexplore\.exe$/i.test(b.exe) && !names.has(b.name) && names.add(b.name)).sort((a, b) => a.name.localeCompare(b.name));
}
// Asked afresh each time, so one just installed is there.
const browsers = () => (process.platform !== 'win32' ? Promise.resolve([]) : Promise.all(['HKLM', 'HKCU'].map((h) => new Promise((done) => {
  execFile('reg.exe', ['query', `${h}\\SOFTWARE\\Clients\\StartMenuInternet`, '/s', '/ve'], { windowsHide: true }, (_err, out) => done(out || ''));
}))).then((all) => browsersIn(all.join('\n')).filter((b) => fs.existsSync(b.exe))));
// The usual one's program, which Windows keeps by a name of its own.
const regValue = (key, ...what) => new Promise((done) => execFile('reg.exe', ['query', key, ...what], { windowsHide: true }, (_err, out) => done((/\sREG_(?:EXPAND_)?SZ\s+(.+)/.exec(String(out)) || [])[1]?.trim() || '')));
async function usual() {
  if (process.platform !== 'win32') return '';
  const id = await regValue('HKCU\\SOFTWARE\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', '/v', 'ProgId');
  if (!/^[\w.-]+$/.test(id)) return '';
  return (/^"([^"]+\.exe)"/i.exec(await regValue(`HKCR\\${id}\\shell\\open\\command`, '/ve')) || [])[1] || '';
}
// Forward with the tab Flow is already open in, if there is one.
async function reused(id) { const exe = id ? (await browsers()).find((x) => x.id === id)?.exe : await usual(); return !!exe && !!await showTab(exe, FLOW); }
// In the browser picked, which the page only names; the usual one if it has gone.
async function openIn(id) {
  const b = id && (await browsers()).find((x) => x.id === id);
  if (!b) return shell.openExternal(PAGE);
  return new Promise((done, fail) => { const p = spawn(b.exe, [PAGE], { detached: true, stdio: 'ignore' }); p.once('error', () => fail(new Error(`${b.name} could not be opened.`))); p.once('spawn', () => { p.unref(); done(); }); });
}

function register({ handle, send, grant, given = () => false, listen = () => {}, downloads = '', pretend = null }) {
  const eye = watch(downloads || app.getPath('downloads'), async (file) => { const f = await grant(file); if (f && !f.missing) send('flow:found', f); });
  handle('flow:browsers', async () => (await browsers()).map(({ id, name }) => ({ id, name })));
  // open: 'same' for the tab Flow is open in, else a new one; false, only the copy.
  handle('flow:send', async (text, browser = '', open = true) => {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Nothing to send.');
    await eye.start();
    if (pretend) { pretend(text.slice(0, 20000), open ? (open === 'same' ? `${PAGE} same tab` : PAGE) : 'copied', String(browser)); return; }
    clipboard.writeText(text.slice(0, 20000));
    if (open === 'same' && await reused(String(browser))) return;
    if (open) await openIn(String(browser));
  });
  // A picture on the clipboard, as the page drew it (a PNG).
  handle('flow:copy-picture', (png) => {
    if (!(png instanceof Uint8Array) || png.length > 60e6) throw new Error('Not a picture.');
    const im = nativeImage.createFromBuffer(Buffer.from(png)); if (im.isEmpty()) throw new Error('The picture could not be copied.');
    if (pretend) pretend(`${im.getSize().width}x${im.getSize().height}`, 'picture', ''); else clipboard.writeImage(im);
  });
  // Pictures dragged out of the window, into Flow's page as from a folder: only files the page was given.
  listen('flow:drag', (e, list) => {
    const files = (Array.isArray(list) ? list : []).slice(0, 20).filter((f) => given(f) && /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f)); if (!files.length) return;
    if (pretend) { pretend(files.join('\n'), 'drag', ''); return; }
    const icon = nativeImage.createFromPath(files[0]); e.sender.startDrag({ file: files[0], files, icon: icon.isEmpty() ? nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.ico')) : icon.resize({ height: 72 }) });
  });
  handle('flow:wait', () => eye.start());
  handle('flow:stop', () => eye.stop());
}

module.exports = { register, watch, elsewhere, browsersIn };
