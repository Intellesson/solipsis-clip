// Auto-saved copies of projects (the Autosave extension). They go in a folder
// of their own in the app's data, never over the project. index.json says what
// each is: [{ file, key, path, name, at, pending }], newest first; pending means
// it holds work that was neither saved nor let go, so the next start offers it.

const { app } = require('electron');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { writeAtomic } = require('./write-file');

const EACH = 10, ALL = 60, MAX = 64 * 1024 * 1024;
const dir = () => path.join(app.getPath('userData'), 'autosaves'), index = () => path.join(dir(), 'index.json');
const NAME = /^[0-9a-f-]{36}\.json$/;
async function read() {
  try {
    const v = JSON.parse(await fsp.readFile(index(), 'utf8'));
    return Array.isArray(v) ? v.filter((e) => e && NAME.test(e.file) && typeof e.key === 'string') : [];
  } catch { return []; }
}
// One change at a time: the list is read, changed and written back.
let last = Promise.resolve();
const inTurn = (fn) => { const p = last.then(fn); last = p.catch(() => {}); return p; };
const write = (list) => writeAtomic(index(), JSON.stringify(list, null, 1));

const keep = ({ key, file = '', name = '', text } = {}) => inTurn(async () => {
  if (typeof key !== 'string' || !key || typeof text !== 'string' || text.length > MAX) throw new Error('Not a project.');
  await fsp.mkdir(dir(), { recursive: true });
  const e = { file: `${crypto.randomUUID()}.json`, key: key.slice(0, 1000), path: file, name: String(name).slice(0, 200), at: Date.now(), pending: true };
  await writeAtomic(path.join(dir(), e.file), text);
  const list = [e, ...(await read()).map((x) => (x.key === e.key ? { ...x, pending: false } : x))], seen = new Map();
  const stay = list.filter((x) => { const n = (seen.get(x.key) || 0) + 1; seen.set(x.key, n); return n <= EACH; }).slice(0, ALL);
  await write(stay);
  for (const x of list) if (!stay.includes(x)) await fsp.rm(path.join(dir(), x.file), { force: true });
  return e.at;
});
// The work under key (or all of it) was saved, or the user let it go.
const settle = (key = null) => inTurn(async () => {
  const list = await read();
  if (list.some((x) => x.pending && (key === null || x.key === key))) await write(list.map((x) => (key === null || x.key === key ? { ...x, pending: false } : x)));
});
const list = () => inTurn(read);
const open = (file) => inTurn(async () => {
  const e = (await read()).find((x) => x.file === file);
  return e ? { ...e, text: await fsp.readFile(path.join(dir(), e.file), 'utf8') } : null;
});
module.exports = { keep, settle, list, open };
