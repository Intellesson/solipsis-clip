// Saved designs.

import { host } from '../../host.js';
import { dsConfirm, dsPrompt } from '../../modal.js';
import { slugId, uniqueId } from '../../names.js';
import { newElement } from '../elements.js';
import { stripEndingFiles } from '../ending.js';
import { newFlow } from '../engine.js';
import { stripIntroFiles } from '../intro.js';
import { renderAssets } from './asset-panel.js';
import { renderCharacters } from './characters.js';
import { draw } from './drawing.js';
import { renderElementList } from './element-list.js';
import { esc } from './helpers.js';
import { invalidateMix } from './mix.js';
import { buildSizeOptions } from './output.js';
import { renderProps } from './properties.js';
import { updateRangeUi } from './range.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { syncCanvasSize } from './stage.js';
import { els, state } from './state.js';

// ── the flow library ────────────────────────────────────────────────────────
//
// A saved flow is the design half (kept with the app); range, nudges and chapter
// files never travel, and applying copies the design onto the chapter.

export const FLOW_DESIGN_KEYS = ['sizeKey', 'fps', 'includeMedia',
  'background', 'defaultStyle', 'characters', 'elements', 'ending', 'intro'];

export function flowDesign(flow) {
  const d = {};
  for (const k of FLOW_DESIGN_KEYS) if (k in flow) d[k] = structuredClone(flow[k]);
  // Chapter files stay behind; elements arrive asking for a picture.
  if (d.ending) d.ending = stripEndingFiles(d.ending);
  if (d.intro) d.intro = stripIntroFiles(d.intro);
  if (d.background) delete d.background.file;
  for (const el of d.elements || []) el.asset = null;
  d.assets = [];   // an asset file lives in one chapter's folder
  return d;
}

export function loadFlowLibrary() {
  state.library = host.designs.list();
  renderFlowLibrary();
}
export function persistFlowLibrary() { host.designs.keep(state.library); }

export function renderFlowLibrary(selectId) {
  const cur = selectId || els.flowPick.value;
  const sorted = state.library.slice().sort((a, b) => (b.modified || 0) - (a.modified || 0));
  els.flowPick.innerHTML = sorted.length
    ? sorted.map((f) => `<option value="${esc(f.id)}"${f.id === cur ? ' selected' : ''}>${esc(f.name)}</option>`).join('')
    : '<option value="">No saved flows yet</option>';
  for (const el of [els.flowPick, els.flowApply, els.flowDup, els.flowDel]) el.disabled = !sorted.length;
}

export function pickedFlow() {
  return state.library.find((f) => f.id === els.flowPick.value) || null;
}

export async function saveDesignAsFlow() {
  const name = await dsPrompt('Name this flow. Saving under an existing name updates that flow.',
    { title: 'Save design as flow', okLabel: 'Save' });
  if (name == null || !name.trim()) return;
  const trimmed = name.trim();
  const existing = state.library.find((f) => f.name.trim().toLowerCase() === trimmed.toLowerCase());
  if (existing) {
    const yes = await dsConfirm(`Update "${existing.name}" with this design? `
      + 'Chapters it was applied to keep the copy they already have.',
    { title: 'Update flow', okLabel: 'Update' });
    if (!yes) return;
    existing.flow = flowDesign(state.flow);
    existing.modified = Date.now();
    persistFlowLibrary();
    renderFlowLibrary(existing.id);
    els.flowNote.textContent = `"${existing.name}" updated.`;
    return;
  }
  const entry = {
    id: uniqueId(slugId(trimmed), state.library.map((f) => f.id)),
    name: trimmed, flow: flowDesign(state.flow), modified: Date.now(),
  };
  state.library.push(entry);
  persistFlowLibrary();
  renderFlowLibrary(entry.id);
  els.flowNote.textContent = `Saved as "${trimmed}".`;
}

export function applyPickedFlow() {
  const entry = pickedFlow();
  if (!entry) return;
  const design = {};
  for (const k of FLOW_DESIGN_KEYS) if (k in entry.flow) design[k] = structuredClone(entry.flow[k]);
  const base = newFlow();
  const kept = {};   // everything chapter-bound survives: range, nudges, version
  for (const k of Object.keys(state.flow)) if (!FLOW_DESIGN_KEYS.includes(k)) kept[k] = state.flow[k];
  const bgFile = state.flow.background ? state.flow.background.file : null;
  state.flow = { ...base, ...design, ...kept };
  state.flow.defaultStyle = { ...base.defaultStyle, ...(state.flow.defaultStyle || {}) };
  state.flow.background = { ...base.background, ...(state.flow.background || {}), file: bgFile };
  state.flow.characters = state.flow.characters || {};
  // Fresh ids, so applying the same flow twice cannot produce shared ids.
  const taken = new Set();
  state.flow.elements = (state.flow.elements || []).map((el) => {
    const copy = newElement(el.kind, structuredClone(el));
    while (taken.has(copy.id)) copy.id += 'x';
    taken.add(copy.id);
    return copy;
  });
  if (state.selection.kind === 'element') state.selection = { kind: 'default', id: null };

  buildSizeOptions();
  els.includeMedia.checked = !!state.flow.includeMedia;
  invalidateMix();
  syncCanvasSize();
  renderCharacters();
  renderAssets();
  renderElementList();
  renderProps();
  renderSheet();
  updateRangeUi();
  markDirty();
  draw(state.playT);
  els.flowNote.textContent = `"${entry.name}" applied - this chapter now carries its own copy.`;
}

export async function duplicatePickedFlow() {
  const entry = pickedFlow();
  if (!entry) return;
  const name = await dsPrompt('Name for the copy.',
    { title: 'Duplicate flow', okLabel: 'Duplicate', value: `${entry.name} copy` });
  if (name == null || !name.trim()) return;
  const trimmed = name.trim();
  const copy = {
    id: uniqueId(slugId(trimmed), state.library.map((f) => f.id)),
    name: trimmed, flow: structuredClone(entry.flow), modified: Date.now(),
  };
  state.library.push(copy);
  persistFlowLibrary();
  renderFlowLibrary(copy.id);
  els.flowNote.textContent = `Duplicated as "${trimmed}".`;
}

export async function deletePickedFlow() {
  const entry = pickedFlow();
  if (!entry) return;
  const yes = await dsConfirm(`Delete the flow "${entry.name}"? Chapters it was `
    + 'applied to keep their copies - only the saved flow goes.',
  { title: 'Delete flow', okLabel: 'Delete', danger: true });
  if (!yes) return;
  state.library = state.library.filter((f) => f.id !== entry.id);
  persistFlowLibrary();
  renderFlowLibrary();
  els.flowNote.textContent = `"${entry.name}" deleted.`;
}

// Run once, by editor.js.
export function startFlowLibrary() {
  els.flowApply.addEventListener('click', applyPickedFlow);
  els.flowSave.addEventListener('click', saveDesignAsFlow);
  els.flowDup.addEventListener('click', duplicatePickedFlow);
  els.flowDel.addEventListener('click', deletePickedFlow);
  els.flowPick.addEventListener('change', () => { els.flowNote.textContent = ''; });
}
