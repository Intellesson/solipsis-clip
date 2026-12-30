// Finding and naming elements.

import { host } from '../../host.js';
import { isAnimation, kindSpec, storyboardShots } from '../elements.js';
import { cardOf, peersOf } from './cards.js';
import { draw } from './drawing.js';
import { renderElementList } from './element-list.js';
import { esc } from './helpers.js';
import { charName, renderProps } from './properties.js';
import { markDirty } from './saving.js';
import { els, state } from './state.js';

// ── assets and elements ─────────────────────────────────────────────────────
// Every element kind has the same three animation slots; see elements.js.

export const assetUrl = (filename) => host.urlOf(filename);
export const assetRec = (filename) => (state.flow.assets || []).find((a) => a.filename === filename) || null;
export const elementById = (id) => state.flow.elements.find((e) => e.id === id) || null;
export const selectedElement = () =>
  (state.selection.kind === 'element' ? elementById(state.selection.id) : null);

export function elementLabel(el) {
  if (el.name) return el.name;
  if (el.kind === 'text') return (el.text || 'Text').split('\n')[0].slice(0, 40);
  if (isAnimation(el)) {
    if (el.role === 'storyboard') {
      const rec = assetRec(el.asset);
      const n = storyboardShots(peersOf(el)).indexOf(el) + 1;
      return `${n ? `Shot ${n}` : 'Shot'}${rec ? ` - ${rec.originalName}` : ''}`;
    }
    if (el.role === 'image') {
      const rec = assetRec(el.asset);
      return rec ? rec.originalName : (el.asset ? 'Missing image' : 'Image (drop an asset in)');
    }
    return el.role === 'character'
      ? (el.character ? charName(el.character) : 'Character (none picked)')
      : 'Background animation';
  }
  if (el.kind === 'image') {
    const rec = assetRec(el.asset);
    return rec ? rec.originalName : (el.asset ? 'Missing image' : 'Image');
  }
  return kindSpec(el.kind).label;
}

// "Unlock all" above a list, shown only while something in it is locked.
export function unlockAllRow(list, what) {
  const n = list.filter((el) => el.locked).length;
  if (!n) return '';
  return `<div class="vf-btn-row"><button class="bar-btn" data-unlock-all="${what}">`
    + `Unlock all ${what} (${n})</button></div>`;
}

export function unlockAll(list) {
  let changed = false;
  for (const el of list) if (el.locked) { el.locked = false; changed = true; }
  if (!changed) return;
  markDirty(); renderElementList(); renderProps(); draw(state.playT);
}

// The transport's copy unlocks everything; disabled when nothing is locked.
export function syncUnlockAll() {
  const n = (state.flow.elements || []).filter((el) => el.locked).length;
  els.unlockAll.disabled = !n;
  els.unlockAll.textContent = n ? `Unlock all (${n})` : 'Unlock all';
  els.unlockAll.title = n ? `${n} locked; clicks pass through them` : 'Nothing is locked';
}

export function lockButton(el) {
  return `<button class="vf-row-lock${el.locked ? ' on' : ''}" data-lock="${esc(el.id)}"`
    + ` title="${el.locked ? 'Unlock: let clicks reach it again' : 'Lock: clicks pass through it'}">`
    + `${el.locked ? '\u{1F512}' : '\u{1F513}'}</button>`;
}

// Two views of the one elements array; card elements are listed under their cards.
export const animationsOf = () => (state.flow.elements || []).filter((el) => isAnimation(el) && !cardOf(el));
export const placedOf = () => (state.flow.elements || []).filter((el) => !isAnimation(el) && !cardOf(el));

// Run once, by editor.js.
export function startElements() {
  els.unlockAll.addEventListener('click', () => unlockAll(state.flow.elements || []));
}
