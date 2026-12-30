// The user's changes to the app, for the page: versions, review, extensions and
// mods after an update. Taken from Solipsis's main.js. create(ctx) registers
// the calls; ctx is main.js's { win(), reloadPage, showMenu, send, readyInfo() }.
const { ipcMain, shell } = require('electron');
const path = require('path');
const fsSync = require('fs');
const fs = require('fs/promises');
const extensions = require('./extensions');
const workspace = require('./workspace');
const modCheck = require('./mod-check');
const modChecker = require('./mod-checker');
const backdoor = require('./backdoor');

function create({ APP_DIR, APP_SOURCE, userData, getWin, reloadPage, showMenu, send, readyInfo }) {
// The Versions panel (app/extensions/versions) and the Help menu.
ipcMain.handle('workspace:info', async () => ({
  dir: workspace.dir(), safe: workspace.isSafe(), head: await workspace.head(), good: workspace.lastGood(),
}));
ipcMain.handle('workspace:log', (_e, limit) => workspace.log(Math.min(500, Math.max(1, Number(limit) || 100))));
ipcMain.handle('workspace:restore', async (_e, id) => {
  if (typeof id !== 'string' || !/^[0-9a-f]{4,40}$/.test(id)) throw new Error('That is not a version.');
  const made = await workspace.restore(id);
  // The user chose this version: what it holds counts as accepted.
  await workspace.accept();
  reloadPage(true);
  return made;
});
// The review (phase 3): changes waiting for the user, accepting and undoing them.
const UNIT = /^(extensions\/[a-z][a-z0-9-]{1,40}|app\/[\w\-./]{1,200})$/;
ipcMain.handle('workspace:review', () => workspace.review());
ipcMain.handle('workspace:accept', async (_e, units) => {
  const list = Array.isArray(units) ? units.filter((u) => typeof u === 'string' && UNIT.test(u)) : null;
  await workspace.accept(list);
  showMenu().catch(() => {});
  return workspace.review();
});
ipcMain.handle('workspace:reject', async (_e, unit) => {
  if (typeof unit !== 'string' || !UNIT.test(unit)) throw new Error('That is not a change.');
  await workspace.reject(unit);
  reloadPage(true);
});
ipcMain.handle('workspace:open-folder', () => shell.openPath(workspace.dir()));

// The extensions, for agents (the backdoor's extensions tool) and, later, the
// Extensions panel: where each comes from, and whether it is off or a copy.
// Core is what core-extensions.json names, not whatever lies in the app's
// folder: an extension put there by hand ('added') is the user's own. A modded
// core one keeps the name it shipped with, so nothing else can pass as core.
const CORE = new Set(JSON.parse(fsSync.readFileSync(path.join(__dirname, 'core-extensions.json'), 'utf8')));
function extensionList() {
  const base = new Map(extensions.scan([{ dir: extensions.BASE, source: 'base' }]).filter((e) => CORE.has(e.id)).map((e) => [e.id, e]));
  const off = new Set(workspace.disabled()), forks = workspace.forksOf(), imports = workspace.importsOf();
  return extensions.categorised(extensions.scan(workspace.extensionRoots(extensions.BASE))).map((e) => ({
    id: e.id, name: (e.source === 'workspace' && base.get(e.id)?.name) || e.name, version: e.version || '', description: e.description || '',
    source: e.source === 'base' && !CORE.has(e.id) ? 'added' : e.source,
    disabled: off.has(e.id), forked: e.source === 'workspace' && base.has(e.id), bugFix: e.source === 'workspace' && base.has(e.id) && forks[e.id]?.fix === true, error: e.error || null,
    author: e.author || '', requires: e.requires || [], features: e.features || [], category: e.category, icon: iconOf(e),
    imported: e.source === 'workspace' && Object.hasOwn(imports, e.id) ? { checked: String(imports[e.id]?.checked || 'none') } : null,
  }));
}
// An extension's picture as a data URL, so it shows while the extension is
// off too (only extensions that are on are served at /ext/).
const ICON_TYPES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
function iconOf(e) {
  if (!e.icon || !e.dir) return '';
  const file = path.join(e.dir, e.icon);
  if (!file.startsWith(e.dir + path.sep)) return '';
  try {
    return extensions.kept(file, (bytes) => (bytes.length > 256 * 1024 ? '' : `data:${ICON_TYPES[path.extname(file).slice(1).toLowerCase()]};base64,${bytes.toString('base64')}`));
  } catch { return ''; }
}
ipcMain.handle('workspace:extensions', () => extensionList());
// ---------- keeping the user's mods working (mod-check.js) ----------
// After every start and every change to the workspace, what each mod leans
// on is looked at again; what the app took away or changed under one is
// written where the user's agent reads (the guide, .updates/) and shown in
// the Changes panel.
let mods = null, modsTimer = null, modsSeen = '';
function checkMods(info = {}) {
  if (!workspace.dir() || workspace.isSafe()) return;
  mods ||= modChecker.create({ workspaceDir: workspace.dir(), appDir: APP_DIR, userData: userData });
  clearTimeout(modsTimer);
  modsTimer = setTimeout(async () => {
    try {
      const issues = await mods.run({ failed: readyInfo().failed, ...info });
      const seen = JSON.stringify(issues.map(({ unit, problems }) => [unit, problems.map((p) => [p.dep, p.change, p.now, p.error, p.merge?.mine])]));
      if (seen === modsSeen) return;
      modsSeen = seen;
      workspace.pause();
      try { await mods.writeUpdates(APP_SOURCE); } finally { workspace.resume(); }
      await workspace.writeGuide(APP_SOURCE, modCheck.guideSection(issues));
      send('workspace:mods', modsSummary());
    } catch (err) {
      console.error('Could not check the workspace\'s mods:', err);
    }
  }, info.apiKeys ? 0 : 300);
}
// A copy (of a shipped extension, or a replaced file) whose original changed.
const originalChange = (unit) => mods?.issues().find((i) => i.unit === unit)?.problems.find((p) => /^(fork|file):/.test(p.dep || '') && p.change === 'changed') || null;
// For the page and the agent tools: [{ unit, name, lines: [..], original }],
// original (for such a copy): { merge: 'clean' | 'conflicts' | null }.
const modsSummary = () => (mods ? mods.issues().map(({ unit, problems }) => {
  const p = problems.find((x) => /^(fork|file):/.test(x.dep || '') && x.change === 'changed');
  return {
    unit, name: modCheck.unitName(unit).replace(/`/g, ''), lines: problems.map(modCheck.sentence),
    original: p ? { merge: p.merge ? (p.merge.clean ? 'clean' : 'conflicts') : null } : null,
  };
}) : []);
ipcMain.handle('workspace:mods', () => modsSummary());
// An extension's id or a replaced file's path (with or without app/) as a unit.
const unitOf = (which) => {
  const s = String(which || '');
  return UNIT.test(s) ? s : /^[a-z][a-z0-9-]{1,40}$/.test(s) ? `extensions/${s}` : UNIT.test(`app/${s}`) ? `app/${s}` : null;
};
// A mod brought up to date: by the agent (the extensions tool) or the user.
async function modUpdated(which) {
  const unit = unitOf(which);
  if (!unit || !mods || !await mods.updated(unit)) return false;
  modsSeen = '';
  checkMods();
  return true;
}
ipcMain.handle('workspace:mod-updated', (_e, which) => modUpdated(which));
// A copy whose original the update changed (phase 8): keep it as it is (the
// new original is what it is measured from now), take the app's new one in
// its place (the copy stays in the versions), or merge the update into it
// (by itself when nothing conflicts; otherwise .updates/ has the merge with
// the conflicts marked, for an agent). by: 'user' (the Changes panel), whose
// choice to take the new one counts as accepted, or 'agent', whose doesn't.
async function modChoice(which, choice, by) {
  const unit = unitOf(which);
  const p = unit && originalChange(unit);
  if (!p) return { ok: false, message: `${String(which).slice(0, 80)} isn't a copy of a shipped extension or a replaced file whose original has changed.` };
  const name = modCheck.unitName(unit).replace(/`/g, '');
  const id = /^extensions\/(.+)$/.exec(unit)?.[1];
  if (choice === 'keep') {
    await mods.updated(unit, [p.dep]);
    modsSeen = '';
    checkMods();
    return { ok: true, message: `Kept ${name} as it is.` };
  }
  if (choice === 'new') {
    await workspace.setUnit(unit, null, `Took the app's new ${id ? `${id} extension` : unit.slice(4)} in place of the copy`, null);
    if (by === 'user') await workspace.accept([unit]);
    modsSeen = '';
    reloadPage(true);
    return { ok: true, message: `Took the app's new ${id ? `${id} extension` : unit.slice(4)} in place of the copy; the page reloads.` };
  }
  if (choice === 'merge') {
    const m = await mods.mergeOf(unit);
    if (!m) return { ok: false, message: `The original ${name} was made from wasn't kept, so the update can't be merged into it by itself. .updates/ has the original now and the copy.` };
    if (m.conflicts.length) {
      return { ok: false, conflicts: m.conflicts.map((c) => c.file), message: `Merging the update into ${name} leaves ${m.conflicts.length} conflict${m.conflicts.length === 1 ? '' : 's'} (${m.conflicts.map((c) => `${c.file}: ${c.why}`).join('; ')}). .updates/ has the merge done as far as it goes, with the conflicts marked.` };
    }
    const version = id ? extensions.scan([{ dir: extensions.BASE, source: 'base' }]).find((x) => x.id === id)?.version : null;
    await workspace.setUnit(unit, m.files, `Merged the app's update into ${name}`, id ? { version: String(version || ''), merged: new Date().toISOString() } : undefined, by === 'agent' ? { name: 'Agent' } : undefined);
    await mods.updated(unit, [m.dep]);
    modsSeen = '';
    reloadPage(true);
    return { ok: true, message: `Merged the app's update into ${name}; the page reloads. It waits for the user to accept it, like any change.` };
  }
  return { ok: false, message: 'Unknown choice.' };
}
ipcMain.handle('workspace:mod-choice', (_e, which, choice) => modChoice(which, choice, 'user'));

ipcMain.handle('workspace:extension', async (_e, action, id) => {
  if (action === 'updated') {
    return await modUpdated(id)
      ? { ok: true, message: `Marked ${id} as up to date with this version of the app.` }
      : { ok: false, message: `${String(id).slice(0, 60)} isn't one of the workspace's mods (an extension's id, or a replaced file's path such as app/js/render.js).` };
  }
  if (action === 'merge') return modChoice(id, 'merge', 'agent');
  const e = extensionList().find((x) => x.id === id);
  if (!e) return { ok: false, message: `There is no extension called ${String(id).slice(0, 60)}.` };
  const label = `the ${e.name} extension`;
  if (action === 'disable' || action === 'enable') {
    const made = await workspace.setDisabled(id, action === 'disable', label);
    if (made) reloadPage(true);
    return { ok: true, message: made ? `${action === 'disable' ? 'Turned off' : 'Turned on'} ${label}; the page reloads.` : `${label} was already ${action === 'disable' ? 'off' : 'on'}.` };
  }
  // One of the user's own, taken out (the extensions tool): it stays in the
  // versions, and waits in Changes, where it can be put back.
  if (action === 'remove') {
    if (e.forked) return { ok: false, message: `${label} is a changed copy of one that comes with the app: the original action takes the change away.` };
    if (e.source !== 'workspace') return { ok: false, message: `${label} comes with the app, so it can be turned off but not removed.` };
    const needed = extensionList().filter((x) => x.id !== id && x.requires?.includes(id));
    if (needed.length) return { ok: false, message: `${needed.map((x) => x.name).join(', ')} need${needed.length === 1 ? 's' : ''} ${label}. Remove or change ${needed.length === 1 ? 'that' : 'those'} first.` };
    await workspace.removeExtension(id, label, { name: 'Agent' });
    modsSeen = '';
    reloadPage(true);
    return { ok: true, message: `Removed ${label}; the page reloads. It is kept in Versions, and the user can put it back from Changes.` };
  }
  // Back to the extension as shipped, from the user's modded one, at any
  // time (the library's Back to Original): the mod stays in the versions.
  if (action === 'original') {
    if (!e.forked) return { ok: false, message: `${label} isn't modded.` };
    const unit = `extensions/${id}`;
    await workspace.setUnit(unit, null, `Went back to the original ${id} extension`, null);
    await workspace.accept([unit]);
    modsSeen = '';
    reloadPage(true);
    return { ok: true, message: `Went back to the original of ${label}; the page reloads.` };
  }
  // Whether the copy repairs something: the library's Bug Fix tag, beside Modded.
  if (action === 'bug-fix' || action === 'not-bug-fix') {
    if (!e.forked) return { ok: false, message: `${label} isn't a changed core extension, so it has no Bug Fix tag.` };
    const fix = action === 'bug-fix', made = await workspace.setBugFix(id, fix, label);
    return { ok: true, message: made ? `${label} ${fix ? 'now has' : 'no longer has'} the Bug Fix tag in the Extensions Library, beside Modded.` : `${label} ${fix ? 'already has the' : 'has no'} Bug Fix tag.` };
  }
  if (action === 'fork') {
    if (e.source === 'workspace') return { ok: false, message: `${label} is already in the workspace.` };
    const from = extensions.scan([{ dir: extensions.BASE, source: 'base' }]).find((x) => x.id === id);
    await workspace.fork(id, from.dir, e.version, label);
    reloadPage(true);
    return { ok: true, message: `Copied ${label} to extensions/${id} in the workspace, where it now takes the shipped one's place. Edit it there. If the change repairs something that didn't work as it should, call bug-fix with this id once it works.` };
  }
  return { ok: false, message: 'Unknown action.' };
});
// A picture an agent was given, put among the workspace's files (the
// save_picture tool): agents' own file tools write only text. Only a real
// picture, only where they may write, and named as what it is.
const PICTURE_KINDS = {
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  gif: (b) => /^GIF8[79]a$/.test(b.toString('latin1', 0, 6)),
};
ipcMain.handle('workspace:save-picture', async (e, file, bytes) => {
  if (e.sender !== getWin()?.webContents) return { ok: false, message: 'Not this window.' };
  if (workspace.isSafe() || !workspace.dir()) return { ok: false, message: 'The app is running in safe mode, without the workspace.' };
  const rel = backdoor.insideWorkspace(file, workspace.dir());
  if (!rel || !/^(extensions\/[a-z][a-z0-9-]{1,40}|app)\/.+/.test(rel)) return { ok: false, message: 'Give a path in the workspace, under extensions/<id>/ or app/, such as extensions/my-theme/sky.png.' };
  const why = backdoor.offLimits(rel);
  if (why) return { ok: false, message: `${rel} can't be changed by an agent: ${why}.` };
  const kind = PICTURE_KINDS[path.extname(rel).slice(1).toLowerCase().replace('jpeg', 'jpg')];
  const data = bytes instanceof Uint8Array ? Buffer.from(bytes) : Buffer.alloc(0);
  if (!kind) return { ok: false, message: 'The file\'s name has to end in .png, .jpg, .webp or .gif.' };
  if (!kind(data)) return { ok: false, message: 'That isn\'t a picture of the kind the file\'s name says.' };
  if (data.length > 16 * 1024 * 1024) return { ok: false, message: 'That picture is over 16 MB. Give max_side to make it smaller.' };
  try {
    // As it was written: rel is in small letters on Windows.
    const at = path.resolve(workspace.dir(), file), shown = path.relative(workspace.dir(), at).split(path.sep).join('/');
    await fs.mkdir(path.dirname(at), { recursive: true });
    await fs.writeFile(at, data);
    return { ok: true, file: shown, message: `Saved ${shown}` };
  } catch (err) { return { ok: false, message: String(err.message || err) }; }
});
  ipcMain.handle('workspace:parts', () => ({ replaced: [], noted: {} }));
  return { checkMods, modsSummary, extensionList, installed() { modsSeen = ''; reloadPage(true); } };
}
module.exports = { create };
