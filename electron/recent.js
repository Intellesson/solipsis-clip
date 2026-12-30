// Recently opened files. The list lives in the user data folder as
// recent.json, newest first. Every window is a program of its own, so
// the file is read afresh before each change and never held in memory.

const { app } = require('electron');
const path = require('path');
const fs = require('fs/promises');

const MAX = 100;
const store = () => path.join(app.getPath('userData'), 'recent.json');
// Windows paths differ only by case or slashes and are still the same file.
const key = (p) => (process.platform === 'win32' ? path.normalize(p).toLowerCase() : path.normalize(p));

// [{ path, opened }] with opened in milliseconds. A missing or damaged file
// is an empty list.
async function read() {
  try {
    const list = JSON.parse(await fs.readFile(store(), 'utf8'));
    if (!Array.isArray(list)) return [];
    return list
      .filter((e) => e && typeof e.path === 'string' && path.isAbsolute(e.path))
      .map((e) => ({ path: e.path, opened: Number(e.opened) || 0 }))
      .slice(0, MAX);
  } catch {
    return [];
  }
}

async function write(list) {
  const file = store(), tmp = `${file}.${process.pid}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(tmp, JSON.stringify(list.slice(0, MAX), null, 1));
  await fs.rename(tmp, file);
}

// Puts a file at the top of the list.
async function add(filePath) {
  const full = path.resolve(filePath);
  const list = (await read()).filter((e) => key(e.path) !== key(full));
  list.unshift({ path: full, opened: Date.now() });
  await write(list);
  // The taskbar's jump list.
  app.addRecentDocument(full);
}

async function remove(filePath) {
  await write((await read()).filter((e) => key(e.path) !== key(String(filePath))));
}

async function clear() {
  await write([]);
  app.clearRecentDocuments();
}

async function has(filePath) {
  return (await read()).some((e) => key(e.path) === key(String(filePath)));
}

// The list as the page shows it: [{ path, name, dir, opened, missing }].
async function list() {
  const entries = await read();
  return Promise.all(entries.map(async (e) => ({
    path: e.path,
    name: path.basename(e.path),
    dir: path.dirname(e.path),
    opened: e.opened,
    missing: await fs.access(e.path).then(() => false, () => true),
  })));
}

module.exports = { add, remove, clear, has, list, read };
