// What is open and what is being done to it. Everything that changes the
// project calls checkpoint() before and changed('doc') after. Listeners are
// told together, once, after the code that made the changes has finished.

import { newProject, readProject, writeProject, findClip, projectEnd, insideOf } from './model.js';
import { snapFrame } from './time.js';
import { packer, open, steps } from './undo-store.js';
import { ID } from './brand.js';
import { strays, putOnFrames } from './on-frames.js';

// whole is all of the project, what is saved and exported. project is what is on
// the timeline: the whole of it, or the pre-comp that is open (inside: the clips'
// ids on the way there, outermost first; enter() and leave()).
let here = null, places = [];
export const ed = {
  whole: newProject(), inside: [], sel: new Set(), effect: null, mask: null, t: 0, path: '', dirty: false, tool: 'selection',
  quality: 1, playing: false, view: { zoom: 0, x: 0, y: 0 }, timeline: { scale: 60, left: 0 }, range: null,
  // The name the shared parts of Solipsis know the project by.
  get doc() { return this.project; },
  get project() { return here || this.whole; },
  set project(p) { this.whole = p; this.inside = []; places = []; here = null; },
};
// What the project is called: its file's name once it has one, since the name inside can be older.
export const projectName = () => (ed.path ? ed.path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '') : ed.whole.name);
// Finds what is open again in the project as it is now; out of what is gone.
function locate() {
  const path = ed.inside;
  here = null; ed.inside = [];
  for (const id of path) { const at = insideOf(ed.project, findClip(ed.project, id)?.clip); if (!at) break; here = at; ed.inside.push(id); }
}

const listeners = new Set();
let kinds = null;
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
// kind: 'doc', 'selection', 'time', 'view', 'tool', 'style' or 'media' (what is known of it).
export function changed(kind = 'doc') {
  if (kind === 'doc' && !ed.dirty) { ed.dirty = true; window.bridge?.setDirty?.(true); }
  if (kind === 'doc') ed.revision = (ed.revision || 0) + 1;
  if (kinds) { kinds.add(kind); return; }
  kinds = new Set([kind]);
  queueMicrotask(() => {
    if (kinds.has('open')) had = strays(ed.whole); else if (kinds.has('doc')) keepOnFrames();
    const now = kinds;
    kinds = null;
    for (const fn of [...listeners]) { try { fn(now); } catch (err) { console.error(err); } }
  });
}

// Keyframes stay on frames, whoever made them; not while the mouse is held, since a drag
// works from how things were. had: those the project came with, left as they were.
let had = new Set(), held = false, owed = false;
export function keepOnFrames() { if (held) { owed = true; return 0; } owed = false; return putOnFrames(ed.whole, had); }
globalThis.addEventListener?.('pointerdown', () => { held = true; }, true);
for (const e of ['pointerup', 'pointercancel', 'blur']) globalThis.addEventListener?.(e, () => { held = false; if (owed) setTimeout(() => { if (owed) changed('doc'); }); }, true);

// ---------- undo ----------
const KEY = `${ID}.undo-steps`, asked = () => { try { return localStorage.getItem(KEY); } catch { return null; } };   // the user's, in Preferences
let limit = steps(asked()), pack = packer();
export const undoSteps = () => limit;
export function setUndoSteps(n) { limit = steps(n); try { localStorage.setItem(KEY, limit); } catch { /* this time only */ } if (undos.length > limit) undos.splice(0, undos.length - limit); if (redos.length > limit) redos.splice(0, redos.length - limit); }
let undos = [], redos = [], group = null;
const shot = (label) => ({ label, project: pack(ed.whole), sel: [...ed.sel] });
// label: what Undo will call it. Changes made with the same mark in a row (a
// dragged slider) are one step.
export function checkpoint(label = 'Change', mark = null) {
  if (group || (mark && undos.at(-1)?.mark === mark && !redos.length)) return;
  undos.push({ ...shot(label), mark });
  if (undos.length > limit) undos.splice(0, undos.length - limit);
  redos = [];
}
// Ends a run of changes sharing a mark.
export const settle = () => { if (undos.length) undos.at(-1).mark = null; };
// Everything fn does is one step (an agent's call, a script).
export async function asOne(label, fn) {
  if (group) return fn();
  checkpoint(label);
  const step = undos.at(-1), before = ed.revision;
  group = step;
  try { return await fn(); } finally { if (group === step) group = null; if (ed.revision === before && undos.at(-1) === step) undos.pop(); }
}
// What comes next is a step of its own again, though fn above never ended.
export const leaveStep = () => { group = null; };
function go(from, to) {
  const s = from.pop();
  if (!s) return false;
  to.push({ ...shot(s.label), mark: null });
  const deep = ed.inside.length;
  ed.whole = open(s.project); had = strays(ed.whole);
  locate();
  if (ed.inside.length < deep) { putBack(places[ed.inside.length]); places.length = ed.inside.length; moved(); }
  ed.sel = new Set(s.sel.filter((id) => findClip(ed.project, id)));
  ed.effect = ed.mask = null;
  changed('doc'); changed('selection');
  return true;
}
export const undo = () => go(undos, redos);
export const redo = () => go(redos, undos);
export const undoLabel = () => undos.at(-1)?.label || '';
export const redoLabel = () => redos.at(-1)?.label || '';

// ---------- selection and time ----------
export const selectedClips = () => [...ed.sel].map((id) => findClip(ed.project, id)?.clip).filter(Boolean);
export const selectedObjects = selectedClips;
export function select(ids, add = false) {
  const now = new Set(add ? ed.sel : []);
  for (const id of ids) { if (add && ed.sel.has(id)) now.delete(id); else now.add(id); }
  ed.sel = now;
  if (!ids.length || now.size !== 1) ed.effect = ed.mask = null;
  changed('selection');
}
export function setTime(t, snap = true) {
  t = Math.max(0, snap ? snapFrame(t, ed.project.rate) : Math.round(t));
  if (t === ed.t) return;
  ed.t = t;
  changed('time');
}
export const endTime = () => projectEnd(ed.project);

// ---------- pre-comps, opened ----------
const putBack = (w) => { if (!w) return; Object.assign(ed, { t: w.t, range: w.range }); Object.assign(ed.timeline, w.timeline); Object.assign(ed.view, w.view); };
const moved = () => { for (const k of ['inside', 'style', 'view', 'time', 'selection']) changed(k); };
// Opens a pre-comp of what is on the timeline: from here on ed.project is its contents.
export function enter(id, sel = []) {
  const clip = findClip(ed.project, id)?.clip;
  if (!clip?.comp) return false;
  places.push({ t: ed.t, range: ed.range, timeline: { ...ed.timeline }, view: { ...ed.view } });
  ed.inside = [...ed.inside, id];
  locate();
  Object.assign(ed.view, { zoom: 0, x: 0, y: 0 });
  Object.assign(ed, { range: null, effect: null, mask: null, sel: new Set(sel), t: Math.max(0, snapFrame(clip.in + Math.max(0, Math.min(clip.length, ed.t - clip.at)) * clip.speed, ed.project.rate)) });
  moved();
  return true;
}
// Back out to a level (0: the whole project), the playhead at the same moment if the clip plays it.
export function leave(level = ed.inside.length - 1) {
  if (level < 0 || level >= ed.inside.length) return false;
  let t = ed.t, id = null;
  while (ed.inside.length > level) {
    id = ed.inside.at(-1);
    ed.inside = ed.inside.slice(0, -1);
    locate();
    const clip = findClip(ed.project, id)?.clip;
    t = clip ? clip.at + Math.max(0, Math.min(clip.length - 1, (t - clip.in) / clip.speed)) : t;
  }
  putBack(places[level]); places.length = level;
  Object.assign(ed, { t: snapFrame(t, ed.project.rate), sel: new Set([id]), effect: null, mask: null });
  moved();
  return true;
}
// The work area of the whole project, whatever is open.
export const wholeRange = () => (ed.inside.length ? places[0].range : ed.range);

// ---------- opening, saving, reloading ----------
export function openProject(p, path = '') {
  // One saved for the first time was written before it had its name.
  if (path && p.name === 'Untitled') p.name = path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  ed.project = p; ed.path = path; ed.sel = new Set(); ed.effect = ed.mask = null; ed.t = 0; ed.dirty = false; ed.range = null;
  undos = []; redos = [];
  window.bridge?.setDirty?.(false);
  changed('selection'); changed('time'); changed('open'); changed('style');
}
export function saved(path) { ed.path = path; ed.dirty = false; window.bridge?.setDirty?.(false); changed('style'); }
export const exportSession = () => ({ text: writeProject(ed.whole), inside: ed.inside, places, path: ed.path, dirty: ed.dirty, t: ed.t, sel: [...ed.sel], tool: ed.tool, timeline: { ...ed.timeline }, view: { ...ed.view }, quality: ed.quality,
  undos: undos.slice(-30).map((u) => ({ ...u })) });
export function importSession(s) {
  openProject(readProject(s.text), s.path || '');
  Object.assign(ed, { t: s.t || 0, sel: new Set(s.sel || []), tool: s.tool || 'selection', quality: s.quality || 1 });
  if (Array.isArray(s.inside) && s.inside.length) { places = s.places || []; ed.inside = s.inside; locate(); places.length = Math.min(places.length, ed.inside.length); }
  Object.assign(ed.timeline, s.timeline); Object.assign(ed.view, s.view);
  undos = Array.isArray(s.undos) ? s.undos : [];
  if (s.dirty) { ed.dirty = true; window.bridge?.setDirty?.(true); }
}
