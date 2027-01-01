// Electron main process. Serves app/ over the app:// scheme, owns the native
// menu, and does all file work on the page's behalf (files.js). Everything that
// brings the app back when a change breaks it lives here, where no change can
// reach it.

const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, net, screen, session, shell } = require('electron');
const path = require('path');
const fsSync = require('fs');
const { pathToFileURL } = require('url');
const brand = require('./brand');
const { buildMenu } = require('./menu');
const recent = require('./recent');
const splash = require('./splash');
const exporter = require('./exporter');
const files = require('./files');
const autosave = require('./autosave');
const backdoor = require('./backdoor');
const extensions = require('./extensions');
const workspace = require('./workspace');
const modCheck = require('./mod-check');
const { soon } = require('./soon');
const prefs = require('./prefs');

const APP_DIR = path.join(__dirname, '..', 'app');
const APP_SOURCE = APP_DIR.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
const argOf = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

app.setName(brand.name);
{
  // --data-dir=<folder>: a copy with data of its own, for trying things.
  const own = argOf('data-dir');
  app.setPath('userData', own ? path.resolve(own) : path.join(app.getPath('appData'), brand.id));
  require('./last-folder').remember(dialog, { dir: app.getPath('userData'), home: app.getPath('documents') });
  // Run from source the program is Electron's own, and the taskbar would call
  // it that, so every window says whose it is and how to start it again. A copy
  // with data of its own is an entry of its own.
  let id = `${brand.appId}${app.isPackaged ? '' : '.source'}`;
  if (own) id += `.${require('crypto').createHash('sha256').update(path.resolve(own)).digest('hex').slice(0, 8)}`;
  if (process.platform === 'win32') app.setAppUserModelId(id);
  const icon = path.join(__dirname, '..', 'build', 'icon.ico');
  if (process.platform === 'win32' && !app.isPackaged) app.on('browser-window-created', (_e, w) => w.setAppDetails({
    appId: id,
    ...(fsSync.existsSync(icon) ? { appIconPath: icon, appIconIndex: 0 } : {}),
    relaunchCommand: [process.execPath, app.getAppPath(), ...(own ? [`--data-dir=${own}`] : [])].map((a) => `"${a}"`).join(' '),
    relaunchDisplayName: brand.name,
  }));
}

// How to start this program, for Narrative Studio to open a chapter in it.
try {
  fsSync.mkdirSync(app.getPath('userData'), { recursive: true });
  fsSync.writeFileSync(path.join(app.getPath('userData'), 'launch.json'), JSON.stringify({ name: brand.name, ext: brand.ext, exe: process.execPath, args: [...(app.isPackaged ? [] : [app.getAppPath()]), ...(argOf('data-dir') ? [`--data-dir=${path.resolve(argOf('data-dir'))}`] : [])] }));
} catch (err) { console.error('Could not say how to start the program:', err); }

let startFile = process.argv.slice(1).find((a) => !a.startsWith('-') && (files.isProject(a) || files.isMedia(a)));
if (startFile) startFile = path.resolve(startFile);
if (!app.requestSingleInstanceLock({ file: startFile || '' })) app.exit(0);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
// A covered window counts as hidden, and an export behind another window stalls.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('js-flags', '--expose-gc');

let win = null, dirty = false;
const send = (channel, ...args) => { if (win && !win.isDestroyed()) win.webContents.send(channel, ...args); };
const fromPage = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents;

// ---------- starting, safe mode and recovery ----------
// The page reports ready once it has started. If it doesn't in time, crashes or
// fails to load, the user chooses: the version that last started, safe mode,
// or waiting.
const READY_WITHIN = 20000, QUIET_ASK_AFTER = 90000;
let started = false, readyTimer = null, bootErrors = [], asking = false, stash = null;
let pageErrors = [], loadedAt = 0, readyInfo = { failed: [] }, failure = null;
let quietBoot = false, laterAsk = null, readyWaiters = [];
const settleWaiters = () => { const w = readyWaiters; readyWaiters = []; for (const f of w) f(); };

function watchStart(w) {
  const wc = w.webContents;
  // Only a page that has really taken the place of the last one counts: a
  // navigation we refuse (will-navigate) starts too, but leaves the page running.
  const watch = () => { clearTimeout(readyTimer); readyTimer = setTimeout(() => notStarted('It did not finish starting.'), READY_WITHIN); };
  watch();
  wc.on('did-navigate', () => {
    started = false;
    dropQuestions();
    bootErrors = []; pageErrors = []; failure = null; readyInfo = { failed: [] };
    loadedAt = Date.now();
    watch();
  });
  wc.on('console-message', (e) => {
    if (process.argv.includes('--log')) console.log(`[page:${e.level}] ${e.message}`);
    if (e.level !== 'error') return;
    if (!started && bootErrors.length < 5) bootErrors.push(String(e.message).slice(0, 500));
    pageErrors.push({ at: Date.now(), text: String(e.message).slice(0, 2000), source: String(e.sourceId || '').slice(0, 300), line: e.lineNumber || 0 });
    if (pageErrors.length > 40) pageErrors.shift();
  });
  wc.on('did-fail-load', (_e, code, description, _url, mainFrame) => { if (mainFrame && code !== -3) { started = false; notStarted(`The page could not be loaded: ${description}.`); } });
  wc.on('render-process-gone', (_e, d) => { if (d?.reason !== 'clean-exit') notStarted(`The page stopped (${d?.reason || 'it crashed'}).`); });
}

async function notStarted(reason) {
  clearTimeout(readyTimer);
  if (quietBoot) {
    failure = reason;
    settleWaiters();
    clearTimeout(laterAsk);
    if (!backdoor.holding()) laterAsk = setTimeout(() => { if (!started && !quietBoot) notStarted(failure || reason); }, QUIET_ASK_AFTER);
    return;
  }
  failure = reason;
  if (asking || !win || win.isDestroyed()) return;
  asking = true;
  try {
    const good = workspace.lastGood(), now = await workspace.head(), choices = [];
    if (!workspace.isSafe() && good && good !== now) choices.push(['back', 'Go Back to the Version That Last Started']);
    if (!workspace.isSafe()) choices.push(['safe', 'Start in Safe Mode']);
    choices.push(['wait', 'Keep Waiting'], ['quit', 'Quit']);
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning', title: brand.name, message: `${brand.name} didn't start properly.`,
      detail: [reason, ...bootErrors.slice(0, 3)].join('\n\n'),
      buttons: choices.map((c) => c[1]), defaultId: 0, cancelId: choices.findIndex((c) => c[0] === 'wait'), noLink: true,
    });
    const pick = choices[response]?.[0];
    if (pick === 'back') { await goBack(false); } else if (pick === 'safe') { workspace.setSafe(true); reloadPage(false); } else if (pick === 'quit') { dirty = false; app.quit(); } else readyTimer = setTimeout(() => { if (!started) notStarted('It still has not finished starting.'); }, READY_WITHIN);
  } finally { asking = false; }
}
async function goBack(keep) {
  await workspace.restore(workspace.lastGood(), 'Went back to the version that last started');
  await workspace.accept();
  reloadPage(keep);
}

// keep: the page puts its work away first (only one that started can).
function reloadPage(keep = true) {
  if (!win || win.isDestroyed()) return;
  if (keep && started) send('app:reload-request'); else win.webContents.reload();
  showMenu().catch(() => {});
}

// For an agent trying its change: resolves once the page started or failed.
async function reloadForAgent() {
  if (!win || win.isDestroyed()) return { started: false, reason: `${brand.name} has no window open.` };
  clearTimeout(laterAsk);
  quietBoot = true;
  try {
    const done = new Promise((resolve) => readyWaiters.push(resolve)), wc = win.webContents;
    let early;
    const loaded = () => { early = setTimeout(() => { if (!started && bootErrors.some((t) => /^Uncaught/.test(t))) { failure = 'It stopped with an error while starting.'; settleWaiters(); } }, 3000); };
    wc.once('did-finish-load', loaded);
    reloadPage(true);
    await Promise.race([done, new Promise((r) => setTimeout(r, READY_WITHIN + 2000))]);
    clearTimeout(early);
    wc.off('did-finish-load', loaded);
    if (started) await new Promise((r) => setTimeout(r, 600));
  } finally { quietBoot = false; }
  return pageReport();
}
const pageReport = () => ({
  started, reason: started ? null : failure || (Date.now() - loadedAt < READY_WITHIN ? 'It is still starting.' : 'It did not finish starting.'),
  loadedAt, failed: readyInfo.failed, errors: pageErrors.slice(), mods: changes.modsSummary(),
});
function afterRun(reload) {
  clearTimeout(laterAsk);
  if (!win || win.isDestroyed() || started) return;
  if (reload) reloadPage(false); else if (failure) notStarted(failure);
}

ipcMain.on('app:ready', async (e, info) => {
  if (!fromPage(e)) return;
  started = true; failure = null; stash = null;
  clearTimeout(laterAsk); clearTimeout(readyTimer);
  readyInfo = { failed: (Array.isArray(info?.failed) ? info.failed.slice(0, 100) : []).map((f) => ({ id: String(f?.id || '').slice(0, 60), error: String(f?.error || '').slice(0, 1000) })) };
  settleWaiters();
  changes.checkMods({ apiKeys: Array.isArray(info?.apiKeys) ? info.apiKeys.filter((k) => typeof k === 'string').slice(0, 500) : undefined });
  if (!workspace.isSafe()) await workspace.markGood().catch(() => {});
  showMenu().catch(() => {});
});
// A page that hasn't started hasn't taken back what waits for it, so that stays.
ipcMain.handle('app:stash', (e, s) => { if (fromPage(e) && (started || !stash)) stash = s; });
ipcMain.handle('app:take-stash', (e) => (fromPage(e) ? stash : null));
ipcMain.on('app:reload', (e) => { if (fromPage(e)) win.webContents.reload(); });

// ---------- questions for the user, in the page's own window ----------
let askCount = 0;
const asked = new Map();
function askUser(q) {
  const native = () => dialog.showMessageBox(win, { type: 'question', buttons: q.buttons, defaultId: q.defaultId, cancelId: q.cancelId, message: q.message, detail: q.detail, noLink: true }).then((r) => r.response);
  if (!win || win.isDestroyed()) return Promise.resolve(q.cancelId ?? 0);
  if (!started) return native();
  return new Promise((resolve) => {
    const id = ++askCount, timer = setTimeout(() => { asked.delete(id); native().then(resolve); }, 1500);
    asked.set(id, { resolve, timer, q });
    send('dialog:ask', id, q);
  });
}
ipcMain.on('dialog:took', (e, id) => { if (fromPage(e)) clearTimeout(asked.get(id)?.timer); });
ipcMain.on('dialog:answer', (e, id, n) => {
  const a = asked.get(id);
  if (!a || !fromPage(e)) return;
  asked.delete(id);
  clearTimeout(a.timer);
  a.resolve(Number.isInteger(n) && n >= 0 && n < a.q.buttons.length ? n : a.q.cancelId ?? 0);
});
function dropQuestions() { for (const [id, a] of asked) { clearTimeout(a.timer); asked.delete(id); a.resolve(a.q.cancelId ?? 0); } }

// ---------- menu ----------
let menuTree = null;
async function helpItems() {
  const safe = workspace.isSafe(), good = workspace.lastGood(), now = await workspace.head().catch(() => null);
  return [
    safe ? { label: 'Leave &Safe Mode', click: () => { workspace.setSafe(false); reloadPage(true); } }
      : { label: 'Restart in &Safe Mode', click: () => { workspace.setSafe(true); reloadPage(true); } },
    { label: '&Go Back to the Version That Last Started', enabled: !safe && !!good && good !== now, click: () => goBack(true) },
    { type: 'separator' },
    { label: 'Open the &Workspace Folder', click: () => shell.openPath(workspace.dir()) },
  ];
}
// Once the page has stopped asking: building the menu holds the window.
const showMenu = soon(async () => buildMenu((id) => send('menu', id), { reload: () => reloadPage(true) }, (await recent.list()).slice(0, 10), menuTree, workspace.dir() ? await helpItems() : [], corner ? null : pauseItem()), () => (started ? 60 : 300));
// Pause Processes and Stop All Processes, at the far right of the menu line (menu-corner.js),
// else last on it: the main process's own, so they can be pressed whatever the page is busy with.
let corner = null;
let pauseNow = { state: 'off', offer: false, stopping: false };
const pauseWatch = require('./pause-watch').watch((now) => {
  if (Object.keys(now).every((k) => now[k] === pauseNow[k])) return;
  pauseNow = now;
  if (corner) corner.show(now); else showMenu().catch(() => {});
});
const togglePause = () => { if (pauseWatch.press()) send('menu', 'pause-processes'); };
const stopAllProcesses = () => { if (pauseWatch.stop()) { backdoor.stopAll(); send('menu', 'stop-all-processes'); } };
const pauseItem = () => ({
  label: { off: 'Pause Processes', pausing: 'Pausing…', paused: '\u25B6 Resume Processes' }[pauseNow.state], toggle: togglePause,
  stop: pauseNow.offer ? { label: pauseNow.stopping ? 'Stopping…' : 'Stop All Processes', press: stopAllProcesses } : null,
});
ipcMain.on('menu:set', (e, tree) => { if (fromPage(e) && Array.isArray(tree)) { menuTree = tree; showMenu().catch((err) => console.error('Could not build the menu:', err)); } });
ipcMain.handle('extensions:list', (e) => { const l = extensions.list(workspace.extensionRoots(extensions.BASE), workspace.isSafe() ? [] : workspace.disabled()); return exporter.ours(e) ? exporter.there(l) : l; });

// The window closed while something is being exported.
let finishing = false;
async function finishExports() {
  if (finishing) return;
  finishing = true;
  const n = await askUser({ message: 'An export is still going.', buttons: ['Finish First', 'Stop and Close', 'Cancel'], defaultId: 0, cancelId: 2 });
  if (n === 0) {
    win?.hide();
    // Free for a moment between one and the next in the queue.
    for (let free = 0; free < 4;) { await new Promise((r) => setTimeout(r, 500)); free = exporter.busy() ? 0 : free + 1; }
  } else if (n === 1) exporter.close();
  finishing = false;
  if (n === 2) updates.stay(); else win?.close();
}

// ---------- the window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 960, minHeight: 620, show: false, title: brand.name, icon: path.join(__dirname, '..', 'build', 'icon.ico'), backgroundColor: '#323232',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  // --second-screen, for the tests: on a monitor that isn't the main one, never
  // taking the focus; not shown at all if there is only one.
  const aside = process.argv.includes('--second-screen'), other = aside && screen.getAllDisplays().find((d) => d.id !== screen.getPrimaryDisplay().id);
  const quiet = process.argv.includes('--hidden') || (aside && !other);
  win.once('ready-to-show', () => splash.done(() => { if (win.isDestroyed()) return; if (other && !quiet) { win.setBounds(other.workArea); win.showInactive(); } else if (!quiet) { win.maximize(); win.show(); } }));
  setTimeout(splash.close, 20000);
  watchStart(win);
  require('./menu-fit').follow(win, showMenu);
  win.on('page-title-updated', (e, title) => { if (workspace.isSafe()) { e.preventDefault(); win.setTitle(`${title} (Safe Mode)`); } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Alt is a modifier while editing, so letting go of it doesn't go to the menu.
  win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyUp' && input.key === 'Alt') e.preventDefault(); });
  win.loadURL(`app://${brand.id}/index.html`);
  let closeAsked = false;
  win.on('close', (e) => {
    if (!dirty) { if (exporter.busy()) { e.preventDefault(); finishExports(); } return; }
    e.preventDefault();
    if (closeAsked) return;
    closeAsked = true;
    askUser({ message: 'Save changes to this project before closing?', buttons: ['Save', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2 }).then((n) => {
      closeAsked = false;
      if (n === 0) send('menu', 'file.save-and-close'); else if (n === 1 && win) { dirty = false; autosave.settle().catch(() => {}).finally(() => win?.close()); } else updates.stay();
    });
  });
  if (process.platform === 'win32') { corner = require('./menu-corner').attach(win, { pause: togglePause, stop: stopAllProcesses, update: updateMenu }); showUpdate(); }
  win.on('unresponsive', () => pauseWatch.answers(false));
  win.on('responsive', () => pauseWatch.answers(true));
  win.on('closed', () => { win = null; corner = null; exporter.close(); });
  // A page loaded again has forgotten what it asked for.
  win.webContents.on('did-navigate', () => { if (exporter.busy()) exporter.close(); });
}
ipcMain.on('doc:dirty', (e, v) => { if (fromPage(e)) { dirty = !!v; win.setDocumentEdited(dirty); } });
ipcMain.on('window:close', (e) => { if (fromPage(e)) { dirty = false; autosave.settle().catch(() => {}).finally(() => win?.close()); } });
ipcMain.on('window:progress', (e, v) => { if (fromPage(e)) win.setProgressBar(typeof v === 'number' && v >= 0 && v <= 1 ? v : -1); });
ipcMain.on('window:full-screen', (e) => { if (fromPage(e)) win.setFullScreen(!win.isFullScreen()); });
app.on('second-instance', (_e, _argv, _cwd, data) => {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  if (data?.file) { startFile = data.file; send('project:waiting'); }
});

exporter.register({ fromPage, brand, send });
files.register(() => win, { startFile: () => { const f = startFile; startFile = null; return f; }, onRecent: () => showMenu() });
prefs.register();
const changes = require('./changes').create({ APP_DIR, APP_SOURCE, userData: app.getPath('userData'), getWin: () => win, reloadPage, showMenu, send, readyInfo: () => readyInfo });
require('./chats').register(fromPage);
require('./voice').register(fromPage);
require('./burn-ward').register(() => win, () => `app://${brand.id}/ext/burn-ward/ward.html`);
require('./faces').register(fromPage);
require('./listen').register(fromPage);
require('./likely-words').register(fromPage);
const { suiteCode } = require('./suite-code');
require('./claude').register(() => win);
backdoor.register(() => win, {
  ready: () => started, reloadForAgent, pageReport, afterRun, appSource: APP_SOURCE,
  alsoRead: () => suiteCode(require('../app/brand.json').suite, app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..')),
  onPause: (state, short) => pauseWatch.heard(state, short),
  workspaceDir: () => workspace.dir(), hold: () => workspace.hold(),
  release: async (message, author) => {
    const made = await workspace.release(message, author);
    // The page may have loaded the new files before they were a version (an agent
    // reloads as it works), so it is told: Changes lists what waits now.
    if (made) send('workspace:changed', []);
    changes.checkMods();
    return made;
  },
  lastEventAt: () => workspace.lastEventAt(), loadedAt: () => loadedAt, extensions: () => changes.extensionList(),
});

// ElevenLabs, and what may be spent there (app/extensions/elevenlabs, credit-cap).
require('./elevenlabs').register({
  handle: (name, fn) => ipcMain.handle(name, (e, ...args) => { if (!fromPage(e)) throw new Error('Not this window.'); return fn(...args); }),
  win: () => win, ask: askUser, brand, capped: () => !workspace.isSafe() && !workspace.disabled().includes('credit-cap'),
  agentBusy: () => backdoor.busy() || require('./claude').busy(), grant: files.grant, mayWrite: files.mayWrite, soundsIn: argOf('export-dir'),
  // A pretend ElevenLabs on this computer, for the tests.
  from: argOf('eleven-from')?.startsWith('http://127.0.0.1:') ? argOf('eleven-from') : '',
});

// Google Flow (app/extensions/google-flow). With --downloads, for the tests, nothing is copied or opened.
require('./flow').register({
  handle: (name, fn) => ipcMain.handle(name, (e, ...args) => { if (!fromPage(e)) throw new Error('Not this window.'); return fn(...args); }),
  listen: (name, fn) => ipcMain.on(name, (e, ...args) => { if (fromPage(e)) fn(e, ...args); }),
  send, grant: files.grant, given: files.given, downloads: argOf('downloads'),
  pretend: argOf('downloads') ? (text, page, browser) => require('fs').writeFileSync(`${argOf('downloads')}.txt`, `${page}${browser && ` in ${browser}`}\n${text}`) : null,
});

// Where an agent's saves go (its save_file tool).
require('./save-place').register({ ours: fromPage, ask: askUser });

// New versions from GitHub (app/extensions/updates).
const updates = require('./updater').register({
  app, ipcMain, win: () => win, brand, dir: path.join(app.getPath('userData'), 'updates'), on: () => !workspace.disabled().includes('updates'),
  test: argOf('updates-from')?.startsWith('http://127.0.0.1:') ? argOf('updates-from') : undefined,
  seen: showUpdate,
});
// Update on the menu line (menu-corner.js): the same things as Extensions > Updates.
function showUpdate(s = updates.status()) {
  const found = !!s && (s.state === 'ready' || s.state === 'downloading');
  corner?.update(s && !workspace.disabled().includes('updates') ? { found, tip: found ? `Version ${s.version}${s.state === 'ready' ? ' is ready' : ' is downloading'}` : 'Update' } : null);
}
function updateMenu(at) {
  const s = updates.status();
  if (!s || !win) return;
  Menu.buildFromTemplate([
    ...(s.state === 'ready' ? [{ label: `Restart to Update to ${s.version}`, click: () => send('menu', 'updates.restart') }] : [{ label: 'Check Now', enabled: s.state !== 'downloading', click: () => send('menu', 'updates.check') }]),
    { type: 'separator' },
    { label: 'Update Automatically', type: 'checkbox', checked: s.auto, click: () => send('menu', 'updates.auto') },
  ]).popup({ window: win, ...at });
}
// Extensions written by hand (app/extensions/write-extensions).
require('./extension-code').register({
  ipcMain, shell, dialog, win: () => win, workspace, extensions, list: () => changes.extensionList(), reload: () => changes.installed(),
  guide: path.join(APP_SOURCE, 'extensions', 'README.md'), store: path.join(app.getPath('userData'), 'code-editor.json'), dry: !!argOf('export-dir'),
});
// Packages of extensions, to share and to install (app/extensions/extension-sharing).
require('./sharing').register({
  ours: fromPage, win: () => win, ask: askUser, extensions: () => changes.extensionList(),
  dirOf: (id) => extensions.scan(workspace.extensionRoots(extensions.BASE)).find((e) => e.id === id)?.dir,
  workspace, backdoor, mayRead: () => true, installed: () => changes.installed(),
  // --export-dir, for the tests: written there without asking.
  ...(argOf('export-dir') && { savePlace: async (o) => ({ filePath: path.join(argOf('export-dir'), path.basename(o.defaultPath)) }) }),
});

// A file of the app's, never cached, so a reload always shows an edit.
async function serve(file) {
  const res = await net.fetch(pathToFileURL(file).toString());
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(res.body, { status: res.status, headers });
}
const notFound = () => new Response('Not found', { status: 404 });
const script = (text) => new Response(text, { headers: { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' } });

app.whenReady().then(async () => {
  if (!process.argv.includes('--hidden') && !process.argv.includes('--second-screen')) splash.show();
  // The page asks for nothing but the microphone, for dictation: no camera or location.
  const sound = (what, url, types) => what === 'media' && String(url).startsWith(`app://${brand.id}`) && types.length > 0 && types.every((t) => t === 'audio');
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, d) => callback(sound(permission, d?.requestingUrl || wc.getURL(), d?.mediaTypes || [])));
  protocol.handle('app', (req) => {
    const wanted = decodeURIComponent(new URL(req.url).pathname);
    const media = /^\/media\/([0-9a-f-]{36})$/.exec(wanted);
    if (media) return files.serveMedia(media[1], req);
    const ext = /^\/ext\/([a-z][a-z0-9-]{1,40})\/(.+)$/.exec(wanted);
    if (ext) {
      const file = extensions.resolve(ext[1], ext[2]);
      if (file) return serve(file).catch(notFound);
      const stub = wanted.endsWith('.js') ? modCheck.stubFor(wanted, APP_DIR) : null;
      return stub ? script(stub) : notFound();
    }
    const own = workspace.overlay(wanted);
    if (own) return serve(own);
    const file = path.normalize(path.join(APP_DIR, wanted));
    if (!file.startsWith(APP_DIR + path.sep)) return notFound();
    if (!fsSync.existsSync(file)) {
      const stub = wanted.endsWith('.js') ? modCheck.stubFor(wanted, APP_DIR) : null;
      return stub ? script(stub) : notFound();
    }
    return serve(file);
  });
  try {
    await workspace.init(app.getPath('userData'), { safeMode: process.argv.includes('--safe') });
    workspace.watch((changed) => {
      send('workspace:changed', changed);
      changes.checkMods();
      showMenu().catch(() => {});
      if (started && !backdoor.holding() && prefs.readChanges().reloadOnChange && workspace.lastEventAt() > loadedAt) reloadPage(true);
    });
    workspace.setCommandments(() => fsSync.readFileSync(path.join(APP_SOURCE, 'commandments.md'), 'utf8'));
    workspace.setRules(() => {
      if (!prefs.readChanges().guidebook) return '';
      for (const f of [path.join(workspace.dir(), 'app', 'guidebook.md'), path.join(APP_SOURCE, 'guidebook.md')]) try { return fsSync.readFileSync(f, 'utf8').slice(0, 100000); } catch { /* the next */ }
      return '';
    });
    prefs.onChanges((now, before) => { if (now.guidebook !== before.guidebook) workspace.writeGuide(APP_SOURCE).catch(() => {}); });
    await workspace.writeGuide(APP_SOURCE).catch((err) => console.error('Could not write the guide for agents:', err));
    changes.checkMods();
  } catch (err) { console.error('The workspace could not be opened:', err); }
  await showMenu().catch(() => {});
  createWindow();
});
app.on('window-all-closed', () => app.quit());
