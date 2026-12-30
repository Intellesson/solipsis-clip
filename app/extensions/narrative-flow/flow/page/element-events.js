// Changing an element's properties.

import {
  animsBySlot, defaultAnimConfig, elementRect, isStoryboard, newElement, originOffset,
} from '../elements.js';
import { defaultTransition } from '../transitions.js';
import { transitionsIn } from '../../art.js';
import { ensureMatte } from './assets.js';
import { draw } from './drawing.js';
import { fillFrame, removeElement, scopeChanged } from './element-edits.js';
import { animListFor } from './element-fields.js';
import { renderElementList } from './element-list.js';
import { parseTime } from './helpers.js';
import { renderProps, select, setPath } from './properties.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { $, els, state } from './state.js';
import { reflowStoryboard } from './storyboard.js';
import { turnUnderPlayhead, turnWriteTarget } from './turns.js';

export function inputValue(input) {
  if (input.type === 'checkbox') return input.checked;
  if (input.type === 'number') return Number(input.value);
  return input.value;
}

// Choosing a transition type installs its defaults on the owner.
export function wireTransitionPicker(owner, after) {
  els.props.querySelectorAll('[data-trans]').forEach((sel2) => {
    sel2.addEventListener('change', () => {
      owner.transition = sel2.value === 'none' ? null : defaultTransition(sel2.value);
      after();
      if (owner.transition && owner.transition.matte) ensureMatte(owner.transition).then(() => draw(state.playT));
    });
  });
}

// Params baked into a matte's time map; changing one builds a new map.
export const MATTE_KEYS = ['matte', 'pattern', 'density', 'seed'];
export function transitionKeyChanged(owner, k) {
  if (k.startsWith('transition.') && MATTE_KEYS.includes(k.slice(11))) {
    ensureMatte(owner.transition).then(() => draw(state.playT));
  }
  if (k.startsWith('anims.') && MATTE_KEYS.includes(k.split('.').pop())) ensureSlotMattes(owner);
}

export function ensureSlotMattes(el) {
  const cfgs = transitionsIn(el).filter((c) => c.matte);
  if (cfgs.length) Promise.all(cfgs.map(ensureMatte)).then(() => draw(state.playT));
}

export function wireElementProps(el) {
  wireTransitionPicker(el, () => {
    markDirty(); renderProps(); renderElementList(); renderSheet(); draw(state.playT);
  });
  // Ticking seeds the turn's entry from the window as shown, so nothing moves.
  const indep = $('vf-an-indep');
  if (indep) {
    indep.addEventListener('change', () => {
      const turn = turnUnderPlayhead(el);
      if (!turn) return;
      if (indep.checked) (el.turns = el.turns || {})[turn.key] = { start: turn.ws, end: turn.we };
      else if (el.turns) { delete el.turns[turn.key]; if (!Object.keys(el.turns).length) delete el.turns; }
      markDirty(); renderProps(); renderSheet(); draw(state.playT);
    });
  }

  const afterAnimChange = () => {
    markDirty(); renderProps(); renderElementList(); renderSheet(); draw(state.playT);
    ensureSlotMattes(el);
  };
  els.props.querySelectorAll('[data-anim]').forEach((sel2) => {
    sel2.addEventListener('change', () => {
      const list = animListFor(turnWriteTarget(el, 'anims'), sel2.dataset.anim);
      const i = Number(sel2.dataset.i);
      if (sel2.value) list[i] = defaultAnimConfig(sel2.value);
      else list.splice(i, 1);            // "None" on an existing one removes it
      afterAnimChange();
    });
  });
  els.props.querySelectorAll('[data-anim-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      animListFor(turnWriteTarget(el, 'anims'), btn.dataset.animDel).splice(Number(btn.dataset.i), 1);
      afterAnimChange();
    });
  });
  els.props.querySelectorAll('[data-anim-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = btn.dataset.animAdd;
      const choices = animsBySlot(slot);
      const list = animListFor(turnWriteTarget(el, 'anims'), slot);
      // Seeded with the first type not already in the slot.
      const taken = new Set(list.map((a) => a.type));
      const pick = (choices.find((c) => !taken.has(c.type)) || choices[0]);
      if (pick) list.push(defaultAnimConfig(pick.type));
      afterAnimChange();
    });
  });
  // A custom pivot starts at the origin, where the element already turns.
  const pvMode = els.props.querySelector('[data-k="pivotMode"]');
  if (pvMode) {
    pvMode.addEventListener('change', () => {
      if (!pvMode.value) el.pivot = null;
      else {
        const r = elementRect(el);
        const [ox, oy] = originOffset(el);
        el.pivot = { x: ox / Math.max(1, r.w), y: oy / Math.max(1, r.h) };
      }
      markDirty(); renderProps(); draw(state.playT);
    });
  }
  els.props.querySelectorAll('[data-p]').forEach((input) => {
    input.addEventListener('input', () => {
      const v = Number(input.value);
      if (!Number.isFinite(v)) return;
      el.pivot = { ...(el.pivot || { x: 0.5, y: 0.5 }), [input.dataset.p]: v / 100 };
      markDirty(); draw(state.playT);
    });
  });
  els.props.querySelectorAll('[data-k]').forEach((input) => {
    if (input.dataset.k === 'pivotMode') return;
    const ev = input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input';
    input.addEventListener(ev, () => {
      const k = input.dataset.k;
      let v = inputValue(input);
      if (k === 'opacity') v /= 100;
      setPath(turnWriteTarget(el, k), k, v);
      markDirty();
      transitionKeyChanged(el, k);
      if (k === 'role' && v === 'storyboard') fillFrame(el);
      if (k === 'scope') scopeChanged(el);
      if (k === 'mask.shape' || k === 'role' || k === 'character' || k === 'scope' || k === 'shadow.on') renderProps();
      if (k === 'locked') draw(state.playT);
      // Unticking `separate` re-admits the shot, so settle any overlap now.
      if (k === 'separate' && !v && isStoryboard(el)) reflowStoryboard(el.id);
      if (['name', 'text', 'layer', 'role', 'character', 'asset', 'locked', 'separate', 'scope'].includes(k)) {
        renderElementList(); renderSheet();
      }
      if (k.startsWith('anims.') && (k.endsWith('.duration') || k.endsWith('.delay'))) renderSheet();
      if (k.startsWith('transition.')) { renderElementList(); renderSheet(); }
      draw(state.playT);
    });
  });
  els.props.querySelectorAll('[data-t]').forEach((input) => {
    input.addEventListener('change', () => {
      const raw = input.value.trim();
      el[input.dataset.t] = raw ? parseTime(raw) : (input.dataset.t === 'start' ? 0 : null);
      // A typed time pushes neighbours just as a drag does.
      if (isStoryboard(el) && !el.separate) reflowStoryboard(el.id);
      markDirty(); renderProps(); renderSheet(); draw(state.playT);
    });
  });
  const fill = $('vf-fill-frame');
  if (fill) {
    fill.addEventListener('click', () => {
      fillFrame(el);
      markDirty(); renderProps(); renderElementList(); draw(state.playT);
    });
  }
  const dup = $('vf-el-dup');
  if (dup) {
    dup.addEventListener('click', () => {
      const copy = newElement(el.kind, structuredClone(el));
      copy.id = newElement('rect').id;      // a fresh id: lookups take the first match
      copy.name = '';
      copy.x += 30; copy.y += 30;           // visibly a second object, not a perfect overlap
      state.flow.elements.push(copy);
      markDirty(); select('element', copy.id); draw(state.playT);
    });
  }
  const del = $('vf-el-del');
  if (del) {
    del.addEventListener('click', async () => {
      removeElement(el.id);
    });
  }
}
