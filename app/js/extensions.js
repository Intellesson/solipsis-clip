// The extension host, copied from Solipsis with a video editor's places to add
// to. Each extension (electron/extensions.js lists them, in order) is a module
// whose activate(api) adds what it brings through the api below; everything is
// tagged with its id in the registries (registry.js), so turning it off, or its
// failing to start, takes all of it back. app/extensions/README.md is the guide.
//
// One extension failing never stops the others or the app: its error is kept
// for the libraries and the agents (extensionStatus()).

import * as registry from './registry.js';
import { ed, changed, checkpoint, onChange, selectedClips } from './editor.js';
import { run, commandIds } from './commands.js';
import { togglePanel, showPanel, closePanel, isOpen } from './dock.js';
import { houseSheet, housedOne } from './house-style.js';
import { controls, settings } from './setting-rows.js';
import { ID } from './brand.js';

export const API_VERSION = 1;

const NAME = /^[a-z][a-z0-9-]{0,60}$/;
const COMMAND = /^[\w.:-]{1,100}$/;
const PARAM = /^[a-z][a-zA-Z0-9]{0,40}$/;
const state = new Map();     // id -> { manifest, status: 'active' | 'failed' | 'off', error?, module? }
const cleanups = new Map();  // id -> [functions to run when it goes]

function need(ok, what) { if (!ok) throw new Error(what); }
const later = (owner, fn) => { if (!cleanups.has(owner)) cleanups.set(owner, []); cleanups.get(owner).push(fn); return fn; };
const all = (offs) => () => offs.forEach((off) => off());

// What an extension is handed. owner: its id.
function makeApi(manifest) {
  const owner = manifest.id, house = housedOne(manifest);
  // A mount() whose body gets the app's look for what the extension leaves unsaid.
  const looked = (mount) => (house && mount ? function (body, ...more) { body.classList.add('ext-ui'); return mount.call(this, body, ...more); } : mount);
  const params = (where, list = {}) => { for (const [k, d] of Object.entries(list)) need(PARAM.test(k) && d && 'value' in d && d.label, `${where}: its setting "${k}" needs a label and a value`); return list; };
  // Its look on screen follows at once.
  const drawn = (off) => { changed('style'); return () => { off(); changed('style'); }; };
  const commands = {
    // id, run(), { label, menu: 'Clip', accelerator, before, after, separator, at, checked(), enabled() }.
    add(id, fn, opts = {}) {
      need(COMMAND.test(id), `commands.add: "${id}" won't do as a command id`);
      need(typeof fn === 'function', `commands.add: ${id} needs a function to run`);
      const offs = [registry.commands.add(id, { run: fn, label: opts.label, enabled: opts.enabled }, owner)];
      if (opts.menu) offs.push(registry.menuItems.add(id, { path: String(opts.menu), label: String(opts.label || id), command: id, accelerator: opts.accelerator, before: opts.before, after: opts.after, separator: !!opts.separator, at: opts.at, checked: opts.checked, enabled: opts.enabled }, owner));
      return all(offs);
    },
    run: (id) => run(id), ids: () => commandIds(),
  };
  const effect = (reg, where) => (def) => {
    need(NAME.test(def?.kind), `${where}: "${def?.kind}" won't do as a kind`);
    need(def.name, `${where}: ${def.kind} needs a name`);
    params(`${where}: ${def.kind}`, def.params);
    return drawn(reg.add(def.kind, { category: 'Other', ...def }, owner));
  };
  return {
    id: owner, manifest,
    // The extension's own files: url('icon.svg') -> '/ext/<id>/icon.svg'.
    url: (file) => `/ext/${owner}/${String(file).replace(/^\/+/, '')}`,
    commands,
    menus: {
      add(it) {
        need(it?.path && it.label && COMMAND.test(it.command || ''), 'menus.add: needs a path, a label and a command');
        return registry.menuItems.add(`${owner}:${it.command}:${it.path}`, { ...it, path: String(it.path), label: String(it.label) }, owner);
      },
    },
    tools: {
      // { id, name, shortcut?, icon?, slot?, description?, features?, cursor?, stage?: { down, move, up, hover?, key? }, timeline?: the same, activate?, deactivate? }
      add(t) {
        need(NAME.test(t?.id), `tools.add: "${t?.id}" won't do as a tool id`);
        need(typeof t.stage?.down === 'function' || typeof t.timeline?.down === 'function', `tools.add: the ${t.id} tool needs stage or timeline with down()`);
        return registry.tools.add(t.id, { shortcut: '', icon: '', ...t, name: t.name || t.id }, owner);
      },
    },
    panels: {
      // { id, name, icon?, key?, group?, fill?, mount(body), render?(), menu?() }
      add(p) {
        need(NAME.test(p?.id), `panels.add: "${p?.id}" won't do as a panel id`);
        need(typeof p.mount === 'function', `panels.add: the ${p.id} panel needs mount(body)`);
        return all([registry.panels.add(p.id, { ...p, mount: looked(p.mount), name: p.name || p.id, icon: p.icon || '', fill: !!p.fill, remember: p.remember !== false }, owner), registry.commands.add(`window.${p.id}`, { run: () => togglePanel(p.id), label: p.name }, owner)]);
      },
      show: showPanel, close: closePanel, toggle: togglePanel, isOpen,
    },
    regions: {
      // { id, name, place: 'left' | 'bottom', mount(body), render?(kinds) }: always on screen, a tab each.
      add(r) {
        need(NAME.test(r?.id) && ['left', 'bottom'].includes(r.place) && typeof r.mount === 'function', 'regions.add: needs an id, a place (left or bottom) and mount(body)');
        return registry.regions.add(r.id, r, owner);
      },
    },
    properties: {
      // { id, title, when(clips), mount(body), render?(clips, kinds), group?: 'effects' | 'transitions', applied?(clips), clear?(clips) }
      add(sec) {
        need(NAME.test(sec?.id) && typeof sec.when === 'function', `properties.add: "${sec?.id}" needs an id and when(clips)`);
        return registry.sections.add(sec.id, { ...sec, mount: looked(sec.mount) }, owner);
      },
    },
    clips: {
      // { kind, name, icon?, defaults?, size(clip, time, project), draw(ctx, clip, time, project) }: drawn in its own pixels.
      add(def) {
        need(NAME.test(def?.kind) && typeof def.size === 'function' && typeof def.draw === 'function', 'clips.add: needs a kind, size() and draw()');
        return drawn(registry.clipKinds.add(def.kind, def, owner));
      },
      // Text drawn letter by letter (textLooks in registry.js, cells() in tool-text).
      letters(id, def) { need(NAME.test(id) && typeof def?.state === 'function', 'clips.letters: needs an id and state()'); return drawn(registry.textLooks.add(`${owner}:${id}`, def, owner)); },
    },
    effects: { add: (def) => { need((Array.isArray(def?.passes) && def.passes.length) || typeof def?.canvas === 'function', `effects.add: ${def?.kind} needs passes (gl.js), or canvas() (render.js)`); return effect(registry.effects, 'effects.add')(def); } },
    transitions: { add: (def) => { need(typeof def?.shader === 'string', `transitions.add: ${def?.kind} needs a shader (gl.js)`); return effect(registry.transitions, 'transitions.add')(def); } },
    audio: { add: (def) => { need(typeof def?.make === 'function', `audio.add: ${def?.kind} needs make(rate)`); return effect(registry.audioEffects, 'audio.add')(def); } },
    formats: {
      // exts: the endings of the files it exports, for an agent's save_file.
      // { id, name, exts?, export?: { label, run() }, import?: { label, run() } }: each becomes a command in the File menu.
      add(f) {
        need(NAME.test(f?.id) && f.name, 'formats.add: needs an id and a name');
        const offs = [registry.formats.add(f.id, f, owner)];
        for (const way of ['export', 'import']) if (f[way]) offs.push(commands.add(`file.${way}-${f.id}`, f[way].run, { label: f[way].label || `${f.name}…`, menu: way === 'export' ? 'File/&Export' : 'File/&Import', accelerator: f[way].accelerator }));
        return all(offs);
      },
    },
    timeline: {
      // Drawn over the timeline, for looks only.
      mark(id, fn) { need(NAME.test(id) && typeof fn === 'function', 'timeline.mark: needs an id and a function'); return registry.timelineMarks.add(`${owner}:${id}`, fn, owner); },
      // { id, name, kind }: a kind of track in Add Track. A kind of clip (clips.add) has one of itself.
      track(def) { need(NAME.test(def?.id) && def.name && def.kind, 'timeline.track: needs an id, a name and a kind'); return registry.trackTypes.add(def.id, def, owner); },
      // { id, title, icon, label?, on?(), run(), menu?() -> popup() items }: a button above the tracks, after Snap; lit while
      // on() says so. One with a menu has a triangle in its corner, and opens it by a right-click or the triangle.
      button(b) { need(NAME.test(b?.id) && b.title && typeof b.icon === 'string' && typeof b.run === 'function', 'timeline.button: needs an id, a title, an icon and run()'); return drawn(registry.timelineButtons.add(`${owner}:${b.id}`, b, owner)); },
      // { id, name, items(), set?, duplicate?, remove?, copy?, paste?, open?, menu?, pick? }: bars on the
      // tracks the user can pick, move, trim, copy and delete (the top of extensions/timeline/layers.js).
      layer(def) {
        need(NAME.test(def?.id) && def.name && typeof def.items === 'function', 'timeline.layer: needs an id, a name and items()');
        return drawn(registry.timelineLayers.add(`${owner}:${def.id}`, def, owner));
      },
    },
    stage: { overlay(id, fn) { need(NAME.test(id) && typeof fn === 'function', 'stage.overlay: needs an id and a function'); return registry.overlays.add(`${owner}:${id}`, fn, owner); }, handles(id, fn) { need(NAME.test(id) && typeof fn === 'function', 'stage.handles: needs an id and a function'); return registry.handles.add(`${owner}:${id}`, fn, owner); } },
    render: { ready(id, fn) { need(NAME.test(id) && typeof fn === 'function', 'render.ready: needs an id and a function'); return registry.readyHooks.add(`${owner}:${id}`, fn, owner); } },
    agent: {
      // { name, description, input_schema, kind: 'read' | 'edit', run(input) }
      tool(def) {
        need(/^[a-z][a-z0-9_]{1,60}$/.test(def?.name) && typeof def.run === 'function', 'agent.tool: needs a name (lowercase, digits, underscores) and run(input)');
        return registry.agentTools.add(def.name, def, owner);
      },
    },
    // Settings the app draws and keeps: list them, and s = settings([{ key,
    // label, kind, value, … }], (key, values) => …) gives s.values (live),
    // s.mount(body) (the labelled rows with Reset) and s.reset(). The fields are
    // listed in setting-rows.js. name: when it has more than one set.
    settings: (fields, fn, name = '') => settings(`${ID}.ext.${owner}${name && `.${name}`}`, fields, fn),
    // The same rows for values kept elsewhere, in the document say:
    // controls(host, fields, { read(key), write(key, value), doc, reset }).
    controls,
    // A stylesheet of its own, taken away when it goes. In one of the user's
    // own it is put in the app's colours and lettering (house-style.js).
    css(file) {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = `/ext/${owner}/${String(file).replace(/^\/+/, '')}`; link.dataset.ext = owner;
      // Before a theme's, which goes over them all.
      document.head.insertBefore(link, document.head.querySelector('[data-theme], [data-theme-early]'));
      if (house) link.addEventListener('load', () => houseSheet(link.sheet));
      return later(owner, () => link.remove());
    },
    // After each change: fn(kinds), a Set of 'doc', 'selection', 'time', 'view', 'tool', 'style', 'media', 'play'.
    onChange(fn) { const off = onChange(fn); return later(owner, off); },
    // The editor's state: checkpoint(label) before a change, changed() after it.
    editor: { ed, changed, checkpoint, selectedClips },
    // Runs fn when the extension goes, for anything it set up itself.
    onDispose: (fn) => later(owner, fn),
  };
}

function takeBack(id) {
  for (const fn of (cleanups.get(id) || []).reverse()) { try { fn(); } catch { /* going anyway */ } }
  cleanups.delete(id);
  registry.removeOwner(id);
}

async function start(manifest) {
  const id = manifest.id;
  const unmet = manifest.requires.find((r) => state.get(r)?.status !== 'active');
  if (unmet) {
    state.set(id, { manifest, status: 'failed', error: `it requires ${unmet}, which didn't start` });
    return;
  }
  try {
    const module = await import(`/ext/${id}/${manifest.main}`);
    if (typeof module.activate !== 'function') throw new Error(`${manifest.main} has no activate(api)`);
    await module.activate(makeApi(manifest));
    state.set(id, { manifest, status: 'active', module });
  } catch (err) {
    takeBack(id);
    state.set(id, { manifest, status: 'failed', error: String(err?.message || err) });
    console.error(`The ${manifest.name} extension failed to start:`, err);
  }
}

// Resolves once loadExtensions() has started every extension (those that
// failed included), for what must wait until they all could have added
// themselves (the Themes library's chosen theme).
let allStarted;
export const extensionsStarted = new Promise((resolve) => { allStarted = resolve; });

// Loads every extension the main process lists. Called once at startup,
// before a file is opened, so their document data is known.
export async function loadExtensions() {
  const list = (await window.bridge?.extensions?.()) || [];
  for (const m of list) {
    if (m.error) {
      state.set(m.id, { manifest: m, status: 'failed', error: m.error });
      console.error(`The ${m.name || m.id} extension can't be loaded: ${m.error}`);
      continue;
    }
    await start(m);
  }
  if (list.length) redrawAll();
  allStarted();
  // A theme put on before the first paint (early-theme.js) that no extension
  // took over (the theme's extension or the library turned off) goes now.
  setTimeout(() => {
    const root = document.documentElement;
    if (root.dataset.themeEarly === undefined) return;
    for (const name of root.dataset.themeEarly.split(' ').filter(Boolean)) root.style.removeProperty(name);
    delete root.dataset.themeEarly;
    document.querySelectorAll('link[data-theme-early]').forEach((el) => el.remove());
    try { localStorage.removeItem(`${location.hostname}.theme-early`); } catch { /* none */ }
  }, 0);
}

// After extensions come or go: the artwork again (their renderers may draw
// it), and everything that follows the selection. Neither marks the document
// as changed.
function redrawAll() {
  changed('style');
  changed('selection');
}

// Turns an extension off for this session: its deactivate() runs and
// everything it added goes.
export async function stopExtension(id) {
  const s = state.get(id);
  if (!s || s.status !== 'active') return;
  try { await s.module.deactivate?.(); } catch (err) { console.error(`The ${s.manifest.name} extension failed to stop cleanly:`, err); }
  takeBack(id);
  state.set(id, { manifest: s.manifest, status: 'off' });
  redrawAll();
}

// Every extension and how it is: [{ id, name, version, status, error?, adds }].
// The api's members, as mods name them (tools.add, css): the main process
// checks the user's mods against them (electron/mod-check.js).
export function apiMembers() {
  const api = makeApi({ id: 'probe' });
  const out = [];
  for (const k of Object.keys(api)) {
    out.push(k);
    const v = Object.getOwnPropertyDescriptor(api, k).value;
    if (v && typeof v === 'object' && k !== 'manifest') for (const s of Object.keys(v)) out.push(`${k}.${s}`);
  }
  return out;
}

export function extensionStatus() {
  return [...state.values()].map(({ manifest: m, status, error }) => ({
    id: m.id, name: m.name, version: m.version, description: m.description, source: m.source,
    status, ...(error && { error }), adds: registry.contributions(m.id),
  }));
}
