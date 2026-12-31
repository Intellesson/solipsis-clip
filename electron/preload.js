// The only way from the page to the main process: window.bridge.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);
const tell = (name) => (...args) => ipcRenderer.send(name, ...args);
const hear = (name) => (cb) => ipcRenderer.on(name, (_e, ...args) => cb(...args));

contextBridge.exposeInMainWorld('bridge', {
  // ---------- the app ----------
  ready: tell('app:ready'), stash: call('app:stash'), takeStash: call('app:take-stash'), reload: tell('app:reload'), onReloadRequest: hear('app:reload-request'),
  setMenu: tell('menu:set'), onMenu: hear('menu'), extensions: call('extensions:list'),
  setDirty: tell('doc:dirty'), close: tell('window:close'), progress: tell('window:progress'), fullScreen: tell('window:full-screen'),
  onAsk: hear('dialog:ask'), took: tell('dialog:took'), answer: tell('dialog:answer'),
  // ---------- files (electron/files.js) ----------
  saveTo: call('save:to'),   // where an agent's next save goes (save-place.js)
  project: { open: call('project:open'), openRecent: call('project:open-recent'), start: call('project:start'), beside: call('project:beside'), write: call('project:write'), saveAs: call('project:save-as'), onWaiting: hear('project:waiting') },
  autosave: { keep: call('autosave:keep'), settle: call('autosave:settle'), list: call('autosave:list'), open: call('autosave:open') },
  recent: { list: call('recent:list'), clear: call('recent:clear'), remove: call('recent:remove'), peek: call('recent:peek') },
  media: {
    choose: call('media:choose'), grant: call('media:grant'), index: call('media:index'), lighten: call('media:lighten'), onLightening: hear('media:lightening'),
    // Dropped files' paths: only what the user really dropped has one.
    dropped: (files) => [...files].map((f) => webUtils.getPathForFile(f)).filter(Boolean),
  },
  exporting: { begin: call('export:begin'), write: call('export:write'), end: call('export:end'), folder: call('export:folder'), file: call('export:file'), show: call('export:show') },
  // The export window (electron/exporter.js): run, stop and onProgress are the page's in front, the rest that window's own.
  exporter: { run: call('exporter:run'), stop: tell('exporter:stop'), onProgress: hear('exporter:progress'), ready: tell('exporter:ready'), onJob: hear('exporter:job'), onStop: hear('exporter:stop'), progress: tell('exporter:progress'), done: tell('exporter:done') },
  // Formats made by FFmpeg (electron/encoder.js); formats() is empty without it.
  encoder: { formats: call('encoder:formats'), place: call('encoder:place'), begin: call('encoder:begin'), sound: call('encoder:sound'), pass: call('encoder:pass'), picture: call('encoder:picture'), passed: call('encoder:passed'), end: call('encoder:end'), watch: call('encoder:watch'), unwatch: call('encoder:unwatch'), onFound: hear('encoder:found') },
  faces: { find: call('faces:find') },   // electron/faces.js
  // Speech to timed words (electron/listen.js).
  listen: { state: call('listen:state'), words: call('listen:words'), download: call('listen:download'), stop: call('listen:stop'), onProgress: (fn) => { const f = (_e, v) => fn(v); ipcRenderer.on('listen:progress', f); return () => ipcRenderer.removeListener('listen:progress', f); } },
  // What a wrong caption was meant to say (electron/likely-words.js).
  likely: { state: call('likely:state'), ask: call('likely:ask'), download: call('likely:download'), stop: call('likely:stop'), onProgress: (fn) => { const f = (_e, v) => fn(v); ipcRenderer.on('likely:progress', f); return () => ipcRenderer.removeListener('likely:progress', f); } },
  // ElevenLabs and the caps on its credits (electron/elevenlabs.js), which keeps the key.
  eleven: {
    status: call('eleven:status'), connect: call('eleven:connect'), disconnect: call('eleven:disconnect'), keysPage: call('eleven:keys-page'), voices: call('eleven:voices'), sample: call('eleven:sample'),
    guess: call('eleven:guess'), begin: call('eleven:begin'), beginAll: call('eleven:begin-all'), send: call('eleven:send'), drop: call('eleven:drop'), made: call('eleven:made'), onSpent: (fn) => { const f = () => fn(); ipcRenderer.on('eleven:spent', f); return () => ipcRenderer.removeListener('eleven:spent', f); },
  },
  // Google Flow (electron/flow.js): send copies a prompt and opens it; wait and stop are for its downloads.
  flow: { send: call('flow:send'), browsers: call('flow:browsers'), copyPicture: call('flow:copy-picture'), drag: tell('flow:drag'), wait: call('flow:wait'), stop: call('flow:stop'), onFound: (fn) => { const f = (_e, v) => fn(v); ipcRenderer.on('flow:found', f); return () => ipcRenderer.removeListener('flow:found', f); } },
  credits: { get: call('credits:get'), setCaps: call('credits:set-caps') },
  // ---------- extensions written by hand (electron/extension-code.js) ----------
  extensionCode: { kinds: call('extension-code:kinds'), create: call('extension-code:create'), open: call('extension-code:open'), guide: call('extension-code:guide'), chooseEditor: call('extension-code:choose-editor') },
  // ---------- new versions (electron/updater.js) ----------
  // status is null where there are none to be had.
  updates: {
    status: call('updates:status'), check: call('updates:check'), setAuto: call('updates:auto'), restart: call('updates:restart'),
    onState: (fn) => { const f = (_e, s) => fn(s); ipcRenderer.on('updates:state', f); return () => ipcRenderer.removeListener('updates:state', f); },
  },
  // ---------- changes to the app (electron/changes.js) ----------
  workspace: {
    info: call('workspace:info'), log: call('workspace:log'), restore: call('workspace:restore'), openFolder: call('workspace:open-folder'),
    review: call('workspace:review'), accept: call('workspace:accept'), reject: call('workspace:reject'), onChanged: hear('workspace:changed'),
    mods: call('workspace:mods'), onMods: hear('workspace:mods'), modUpdated: call('workspace:mod-updated'), modChoice: call('workspace:mod-choice'),
    extensions: call('workspace:extensions'), extension: call('workspace:extension'), parts: call('workspace:parts'), savePicture: call('workspace:save-picture'),
    changesPrefs: call('prefs:changes'), setChangesPrefs: call('prefs:set-changes'),
  },
  // Extensions to share and to install (electron/sharing.js).
  sharing: { pack: call('sharing:pack'), choose: call('sharing:choose'), read: call('sharing:read'), check: call('sharing:check'), stop: call('sharing:stop'), save: call('sharing:save'), install: call('sharing:install'), drop: call('sharing:drop') },
  // ---------- agents (electron/backdoor.js) ----------
  backdoor: {
    status: call('backdoor:status'), setOn: call('backdoor:set-on'), newToken: call('backdoor:new-token'),
    signedIn: call('backdoor:signed-in'), signIn: call('backdoor:sign-in'), stopSignIn: call('backdoor:sign-in-stop'), onSignInLink: hear('backdoor:sign-in-link'), signInCode: call('backdoor:sign-in-code'),
    run: call('backdoor:run'), stop: call('backdoor:stop'), say: call('backdoor:say'), stopAll: call('backdoor:stop-all'), runState: call('backdoor:run-state'),
    onRunEnded: hear('backdoor:run-ended'), onRunEvent: hear('backdoor:run-event'), script: call('backdoor:script'), lookWindow: call('backdoor:look-window'),
    onCall: hear('backdoor:call'), reply: tell('backdoor:reply'), onCancel: hear('backdoor:cancel'),
    pause: tell('backdoor:pause'),
  },
  // The Claude API (electron/claude.js), which keeps the key.
  claude: { status: call('claude:status'), setKey: call('claude:set-key'), openConsole: call('claude:open-console'), send: call('claude:send'), cancel: call('claude:cancel'), onEvent: hear('claude:event') },
  // The Burn Ward (electron/burn-ward.js): show() covers the window and resolves once it is gone again.
  burnWard: { show: call('burn-ward:show'), hide: () => ipcRenderer.send('burn-ward:hide') },
  // Speech to text (voice.js) and text to speech (speak.js), for voice calls.
  voice: {
    voices: call('voice:voices'), warm: call('voice:warm'), hush: call('voice:hush'), status: call('voice:status'), ready: call('voice:ready'),
    speak: (req) => ipcRenderer.invoke('voice:speak', { voice: String(req?.voice || ''), text: String(req?.text || ''), speed: Number(req?.speed) || 1 }),
    transcribe: (wav, before = '') => ipcRenderer.invoke('voice:transcribe', wav instanceof Uint8Array ? wav : new Uint8Array(0), String(before || '')),
    live: (wav, before = '') => ipcRenderer.invoke('voice:live', wav instanceof Uint8Array ? wav : new Uint8Array(0), String(before || '')),
    download: call('voice:download'), cancelDownload: call('voice:cancel-download'),
    onDownload: (fn) => { const f = (_e, p) => fn(p); ipcRenderer.on('voice:download', f); return () => ipcRenderer.removeListener('voice:download', f); },
  },
  chats: { list: call('chats:list'), load: call('chats:load'), save: call('chats:save'), remove: call('chats:delete') },
});
