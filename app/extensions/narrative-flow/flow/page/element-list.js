// The lists of elements.

import { ANIMATION_ROLES, isAnimation, kindSpec, roleSpec, slotList, storyboardShots } from '../elements.js';
import { renderCardSection } from './card-panel.js';
import { CARD_LIST, cardByKey, isCardKind, scopeClass } from './cards.js';
import { characterOptions } from './characters.js';
import { draw } from './drawing.js';
import { addAnimation, addElement, removeElement } from './element-edits.js';
import {
  animationsOf, assetRec, elementById, elementLabel, lockButton, placedOf, syncUnlockAll, unlockAll,
  unlockAllRow,
} from './elements.js';
import { esc } from './helpers.js';
import { renderProps, select } from './properties.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { els, state } from './state.js';
import { addStoryboardShot } from './storyboard.js';

// Rows carry the character picker and delete: often a character's only handle.
export function renderAnimationList() {
  const list = animationsOf();
  if (!list.length) {
    els.anlist.innerHTML = '<p class="vf-note">No animations yet.</p>';
    return;
  }
  const row = (el) => {
    const sel = state.selection.kind === 'element' && state.selection.id === el.id ? ' sel' : '';
    const rec = assetRec(el.asset);
    const asset = rec ? rec.originalName : (el.asset ? 'Missing image' : 'Drop an asset');
    const who = el.role === 'character'
      ? `<select class="vf-an-who" data-id="${esc(el.id)}">${characterOptions(el.character)}</select>`
      : `<span class="vf-el-name">${esc(elementLabel(el))}</span>`;
    return `<div class="vf-el vf-an${sel}" data-id="${esc(el.id)}">
      ${who}
      <span class="muted">${esc(asset)}</span>
      ${lockButton(el)}
      <button class="vf-row-del" data-del="${esc(el.id)}" title="Delete this animation">x</button>
    </div>`;
  };

  els.anlist.innerHTML = unlockAllRow(list, 'animations') + ANIMATION_ROLES.map((r) => {
    const byRole = list.filter((el) => (el.role || 'background') === r.key);
    // Storyboard rows in playback order, matching their shot numbers.
    const mine = r.key === 'storyboard' ? storyboardShots(byRole) : byRole;
    if (!mine.length) return '';
    return `<div class="vf-an-group vf-role-${esc(r.key)}">`
      + `<div class="vf-an-group-head">${esc(r.label)}</div>`
      + mine.map(row).join('')
      + '</div>';
  }).join('');
  wireRows(els.anlist, true);
}

// Row behaviour shared by the lists: select, delete, lock, asset drop.
export function wireRows(box, droppable) {
  box.querySelectorAll('.vf-el').forEach((b) => {
    b.addEventListener('click', (e) => {
      if (e.target.closest('select, button')) return;
      select('element', b.dataset.id);
    });
    if (!droppable) return;
    b.addEventListener('dragover', (e) => {
      if (!e.dataTransfer.types.includes('text/flow-asset')) return;
      e.preventDefault();
      b.classList.add('drop');
    });
    b.addEventListener('dragleave', () => b.classList.remove('drop'));
    b.addEventListener('drop', (e) => {
      e.preventDefault();
      b.classList.remove('drop');
      const filename = e.dataTransfer.getData('text/flow-asset');
      const el = elementById(b.dataset.id);
      if (!filename || !el || !(el.kind === 'image' || isAnimation(el))) return;
      el.asset = filename;
      markDirty(); renderElementList(); select('element', el.id); draw(state.playT);
    });
  });

  box.querySelectorAll('.vf-an-who').forEach((sel2) => {
    sel2.addEventListener('change', () => {
      const el = elementById(sel2.dataset.id);
      if (!el) return;
      el.character = sel2.value;
      markDirty(); renderElementList(); renderProps(); renderSheet(); draw(state.playT);
    });
  });

  const all = box.querySelector('[data-unlock-all]');
  if (all) {
    all.addEventListener('click', () => unlockAll(
      all.dataset.unlockAll === 'animations' ? animationsOf()
        : isCardKind(all.dataset.unlockAll) ? cardByKey(all.dataset.unlockAll).elements() : placedOf()));
  }

  box.querySelectorAll('[data-lock]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = elementById(btn.dataset.lock);
      if (!el) return;
      el.locked = !el.locked;
      markDirty(); renderElementList(); renderProps(); draw(state.playT);
    });
  });

  box.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const el = elementById(btn.dataset.del);
      if (!el) return;
      removeElement(el.id);
    });
  });
}

// One row of a placed-element list: the main scene's and the ending's share it.
export function placedRow(el) {
  const sel = state.selection.kind === 'element' && state.selection.id === el.id ? ' sel' : '';
  const scope = scopeClass(el);
  const anims = ['enter', 'loop', 'exit']
    .reduce((n, sl) => n + slotList(el.anims, sl).length, 0);
  const kind = isAnimation(el)
    ? `<span class="vf-el-kind vf-role-${esc(el.role || 'background')}">${esc(roleSpec(el.role).label)}</span>`
    : `<span class="vf-el-kind">${esc(kindSpec(el.kind).label)}</span>`;
  const status = isAnimation(el) && !el.asset && el.kind !== 'text' ? 'drop an asset' : '';
  return `<div class="vf-el${scope}${sel}" data-id="${esc(el.id)}">
    ${kind}
    <span class="vf-el-name">${esc(elementLabel(el))}</span>
    <span class="muted">${status || (anims ? `${anims} anim` : (el.layer || 0) < 0 ? 'behind' : '')}</span>
    ${lockButton(el)}
    <button class="vf-row-del" data-del="${esc(el.id)}" title="Delete this element">x</button>
  </div>`;
}

export function placedList(box, list, what, empty, droppable = false) {
  if (!list.length) {
    box.innerHTML = `<p class="vf-note">${esc(empty)}</p>`;
    return;
  }
  const rows = list.slice().sort((a, b) => (b.layer || 0) - (a.layer || 0));
  box.innerHTML = unlockAllRow(list, what) + rows.map(placedRow).join('');
  wireRows(box, droppable);
}

export function renderElementList() {
  renderAnimationList();
  syncUnlockAll();
  placedList(els.ellist, placedOf(), 'elements', 'Nothing placed yet.');
  for (const card of CARD_LIST) renderCardSection(card);
}

// Run once, by editor.js.
export function startElementList() {
  els.anStory.addEventListener('click', () => addStoryboardShot());
  els.anImage.addEventListener('click', () => addAnimation('image'));
  els.anBg.addEventListener('click', () => addAnimation('background'));
  els.anChar.addEventListener('click', () => addAnimation('character'));
  els.elText.addEventListener('click', () => addElement('text'));
  els.elRect.addEventListener('click', () => addElement('rect'));
  els.elEllipse.addEventListener('click', () => addElement('ellipse'));
}
