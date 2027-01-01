// Starts the page: the panels, the extensions, the work kept from before a
// reload or the project to open, the commands that come with the app, the keys.

import { ID, NAME, fillBrand } from './brand.js';
import { ed, changed, checkpoint, undo, redo, setTime, openProject, importSession, saved, onChange, endTime, projectName } from './editor.js';
import { newProject, readProject, writeProject } from './model.js';
import * as registry from './registry.js';
import { run, canRun } from './commands.js';
import { bindSelectAll } from './select-all.js';
import { loadExtensions, extensionStatus, apiMembers } from './extensions.js';
import { bindDock, collapseAll, renderExtensionPanels, setPropertiesShown } from './dock.js';
import { bindToolbar, toolForKey, chooseTool, currentTool } from './toolbar.js';
import { bindRegions, showRegion } from './regions.js';
import { bindProperties } from './properties.js';
import { bindStage, fit, zoomBy, view, holdSpace, stats } from './stage.js';
import { refreshMenu, keyCommand } from './menus.js';
import { refreshReview } from './review.js';
import { reloadKeepingWork, restoreParts, pageStarted } from './reload.js';
import { answerMain, ask, choose, notify } from './dialog.js';
import { grantMedia, importFiles } from './media.js';
import { frameTicks, atFrame, frameOf, readTime, timecode, fpsOf } from './time.js';
import * as player from './player.js';
import { finishStarting } from './loading.js';
import { pausePressed, pauseReady } from './pause.js';
import './extensions-library.js';
import './tools-library.js';
import { toggleBackdoor } from './claude.js';
import { bindPanel } from './agent-host.js';
import { isExporter, startExporter } from './exporter.js';

const bridge = window.bridge, $ = (id) => document.getElementById(id), core = (id, label, fn, enabled) => registry.commands.add(id, { run: fn, label, enabled }, 'core');

// ---------- projects ----------
async function save() {
  if (!ed.path) return saveAs();
  const at = ed.revision;
  await bridge.project.write(ed.path, writeProject(ed.whole));
  if (ed.revision === at) saved(ed.path);
  return true;
}
async function saveAs() {
  const path = await bridge.project.saveAs(projectName(), writeProject(ed.whole));
  if (!path) return false;
  ed.whole.name = path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  saved(path);
  return true;
}
// Whether what is open may go: saved, or the user said not to.
export async function mayLeave() {
  if (!ed.dirty) return true;
  const n = await choose('Save changes to this project?', { buttons: ['Save', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2 });
  return n === 1 || (n === 0 && !!(await save()));
}
async function show(got) {
  if (!got) return;
  if (got.missing) { notify('That project is no longer there.'); return; }
  if (got.text !== undefined) {
    if (!(await mayLeave())) return;
    openProject(readProject(got.text), got.path);
    await grantMedia();
  }
  // Media opened goes into the project, as importing it does.
  if (got.media?.length) { showRegion('project'); await importFiles(got.media); }
}
const SIZES = [['1920x1080', '1920 × 1080'], ['3840x2160', '3840 × 2160'], ['1280x720', '1280 × 720'], ['1080x1920', '1080 × 1920'], ['1080x1080', '1080 × 1080'], ['1080x1350', '1080 × 1350'], ['custom', 'Custom']];
const RATES = [['24000/1001', '23.976'], ['24/1', '24'], ['25/1', '25'], ['30000/1001', '29.97'], ['30/1', '30'], ['50/1', '50'], ['60000/1001', '59.94'], ['60/1', '60']];
async function settings() {
  const p = ed.project, now = p.size.join('x'), rate = p.rate.join('/');
  const r = await ask('Project Settings', [
    { key: 'name', label: 'Name', text: true, value: p.name }, { key: 'preset', label: 'Preset', options: SIZES, value: SIZES.some(([v]) => v === now) ? now : 'custom' },
    { key: 'w', label: 'Width', value: p.size[0], min: 16, max: 8192, step: 2 }, { key: 'h', label: 'Height', value: p.size[1], min: 16, max: 8192, step: 2 },
    { key: 'rate', label: 'Frame Rate', options: RATES.some(([v]) => v === rate) ? RATES : [[rate, String(fpsOf(p.rate))], ...RATES], value: rate }, { key: 'background', label: 'Background', color: true, value: p.background },
  ]);
  if (!r) return;
  checkpoint('Project Settings');
  p.name = r.name || p.name; p.background = r.background;
  p.size = r.preset !== 'custom' && r.preset !== now ? r.preset.split('x').map(Number) : [Math.round(r.w / 2) * 2, Math.round(r.h / 2) * 2];
  p.rate = r.rate.split('/').map(Number);
  changed('doc'); changed('open-size');
}
// A project on the recent list. What is open is asked about first (show()).
export const openRecent = async (path) => show(await bridge.project.openRecent(path));
// When nothing is open but a project nobody has touched, fn() is called: the New Project
// extension shows its page then. Returns what takes it back.
let onNoneOpen = null;
export function whenNoneOpen(fn) { onNoneOpen = fn; return () => { if (onNoneOpen === fn) onNoneOpen = null; }; }
core('file.new', 'New Project', async () => { if (await mayLeave()) openProject(newProject()); });
core('file.open', 'Open…', async () => show(await bridge.project.open()));
core('file.save', 'Save', save);
core('file.save-as', 'Save As…', saveAs);
core('file.save-and-close', 'Save and Close', async () => { if (await save()) bridge.close(); });
core('file.clear-recent', 'Clear Recently Opened', () => bridge.recent.clear());
core('file.open-recent', 'Open Recent…', () => run('file.open'));
core('project.settings', 'Project Settings…', settings);
core('media.import', 'Import…', async () => importFiles(await bridge.media.choose()));

// ---------- editing, playing, viewing ----------
// Edit commands belong to the field being typed in, if there is one.
const FIELD = 'textarea, input[type="text"], input[type="number"], input[type="search"], input[type="password"], input:not([type]), [contenteditable]';
// Chromium keeps one undo list for the whole page, so in a field nothing was
// typed in, Undo would take back what was typed in another: only the field last
// typed in has an undo of its own, and anywhere else it is the document's.
let typedIn = null;
window.addEventListener('input', (e) => { typedIn = e.target; }, true);
export function inField(what) { const f = document.activeElement; if (!f?.matches?.(FIELD) || (/^(un|re)do$/.test(what) && f !== typedIn)) return false; document.execCommand(what); return true; }
core('edit.preferences', 'Preferences', async () => (await import('./preferences.js')).openPreferences());
core('edit.undo', 'Undo', () => { if (!inField('undo')) undo(); });
core('edit.redo', 'Redo', () => { if (!inField('redo')) redo(); });
const step = (n) => { if (ed.playing) player.pause(); setTime(atFrame(Math.max(0, frameOf(ed.t, ed.project.rate) + n), ed.project.rate)); };
core('play.toggle', 'Play / Pause', () => player.toggle());
core('play.loop', 'Loop', () => { ed.loop = !ed.loop; $('t-loop').classList.toggle('active', ed.loop); });
core('play.home', 'Go to Start', () => player.seek(0));
core('play.end', 'Go to End', () => player.seek(Math.max(0, endTime() - frameTicks(ed.project.rate))));
core('play.next', 'Next Frame', () => step(1));
core('play.prev', 'Previous Frame', () => step(-1));
core('view.fit', 'Fit in Window', () => fit());
core('view.actual', '100%', () => fit(1));
core('view.in', 'Zoom In', () => zoomBy(1.25));
core('view.out', 'Zoom Out', () => zoomBy(0.8));
core('view.collapse-all', 'Collapse All', () => collapseAll());
core('view.full-screen', 'Full Screen', () => bridge.fullScreen());
for (const [n, name] of [[1, 'Full'], [2, 'Half'], [4, 'Quarter']]) core(`view.quality-${n}`, name, () => { ed.quality = n; $('quality').value = n; changed('quality'); });
core('window.properties', 'Properties', () => setPropertiesShown());

// ---------- keys ----------
const KEYS = { ' ': 'play.toggle', Home: 'play.home', End: 'play.end', PageDown: 'play.next', PageUp: 'play.prev', ArrowRight: 'play.next', ArrowLeft: 'play.prev' };
const typing = (e) => e.target.closest?.('input:not([type="range"]):not([type="checkbox"]):not([type="color"]), textarea, select, [contenteditable], dialog');
let spaceAt = 0, dragged = false;
function bindKeys() {
  bindSelectAll(() => run('edit.select-all'));
  window.addEventListener('keydown', (e) => {
    // Once anything has been typed in a field, Chromium takes Ctrl+Z as undoing
    // that typing, wherever the focus is now, and the menu never hears it.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z' && !e.defaultPrevented && e.target.closest?.(FIELD) !== (typedIn || 0) && !document.querySelector('dialog[open]')) { e.preventDefault(); run(e.shiftKey ? 'edit.redo' : 'edit.undo'); return; }
    if (typing(e) || document.querySelector('dialog[open]')) return;
    const t = currentTool();
    if (t?.key?.(e)) { e.preventDefault(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) { spaceAt = performance.now(); dragged = false; holdSpace(true); } return; }
    const own = keyCommand(e) || (!e.shiftKey && KEYS[e.key]);
    if (own) { e.preventDefault(); run(own); return; }
    if (e.key === 'Escape') { document.activeElement?.blur?.(); return; }
    if (/^[a-z]$/i.test(e.key) && !e.shiftKey && toolForKey(e.key)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ' && spaceAt) { holdSpace(false); if (!dragged && performance.now() - spaceAt < 400) run('play.toggle'); spaceAt = 0; } });
  window.addEventListener('pointerdown', () => { dragged = true; }, true);
}
function bindTransport() {
  for (const b of document.querySelectorAll('#transport [data-run]')) b.addEventListener('click', () => { run(b.dataset.run); b.blur(); });
  $('quality').addEventListener('change', (e) => { run(`view.quality-${e.target.value}`); e.target.blur(); });
  const f = $('time-now');
  f.addEventListener('change', () => { const t = readTime(f.value, ed.project.rate); if (Number.isFinite(t)) player.seek(t); f.value = timecode(ed.t, ed.project.rate); f.blur(); });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter') f.blur(); });
  onChange((k) => { if (k.has('play')) { $('t-play').classList.toggle('playing', ed.playing); $('t-play').title = ed.playing ? 'Pause (Space)' : 'Play (Space)'; } });
}
// Files dropped anywhere are imported; dropped on the timeline, it places them (its own extension).
function bindDrop() {
  window.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', async (e) => {
    if (e.defaultPrevented || !e.dataTransfer.files.length) return;
    e.preventDefault();
    await importFiles((await bridge.media.grant(bridge.media.dropped(e.dataTransfer.files))).filter(Boolean));
  });
}
const status = () => {
  const p = ed.project;
  document.title = `${ed.path ? projectName() : p.name}${ed.dirty ? '*' : ''} - ${NAME}`;
  $('status-size').textContent = `${p.size[0]} × ${p.size[1]}`; $('status-rate').textContent = `${round2(fpsOf(p.rate))} fps`; $('time-end').textContent = timecode(endTime(), p.rate);
};
const round2 = (n) => Number(n.toFixed(3));
export function flash(text) { const s = $('status-msg'); s.textContent = text; clearTimeout(flash.t); flash.t = setTimeout(() => { s.textContent = ''; }, 5000); }

async function start() {
  fillBrand();
  if (isExporter()) { bindDock(); bindToolbar(); bindRegions(); bindProperties(); bindStage(); await loadExtensions(); startExporter(); return; }
  bindDock(); bindToolbar(); bindRegions(); bindProperties(); bindStage(); bindKeys(); bindTransport(); bindDrop();
  bridge.onMenu((id) => { if (pausePressed(id)) return; if (id.startsWith('file.recent:')) openRecent(id.slice(12)).catch((err) => notify(err.message)); else run(id).catch((err) => console.error(err)); });
  bridge.onReloadRequest(() => reloadKeepingWork());
  bridge.project.onWaiting(async () => show(await bridge.project.start()));
  answerMain(() => mayLeave());
  bindPanel(toggleBackdoor);
  await loadExtensions();
  const kept = await bridge.takeStash();
  if (kept?.text) { try { importSession(kept); $('quality').value = ed.quality; await grantMedia(); restoreParts(kept.parts); } catch (err) { console.error('The work from before the reload could not be brought back:', err); } } else await show(await bridge.project.start());
  chooseTool(registry.tools.has(ed.tool) ? ed.tool : registry.tools.ids()[0]);
  onChange((k) => { if (['doc', 'open', 'style'].some((x) => k.has(x))) status(); renderExtensionPanels(k); });
  status(); renderExtensionPanels();
  changed('open');
  await refreshReview();
  refreshMenu(); finishStarting(); pageStarted();
  bridge.ready({ failed: extensionStatus().filter((s) => s.status === 'failed').map((s) => ({ id: s.id, error: s.error })), apiKeys: apiMembers() });
  pauseReady();
  if (!kept?.text && !ed.path && !ed.dirty && !document.querySelector('dialog[open]')) onNoneOpen?.();
}
start().catch((err) => { console.error('Uncaught while starting:', err); });
// For tests and scripts run through the Agent Backdoor.
window.app = { ed, run, canRun, registry, changed, checkpoint, setTime, player, stats, view, flash, status: extensionStatus, load: async (name) => import(`./${name}.js`) };
void ID;
