// The properties panel.

import { ENTER_ANIMS, enterSpec, EXIT_ANIMS, exitSpec, REVEAL_MODES, revealKey, SPOKEN } from '../animspecs.js';
import { DEFAULT_STYLE, styleFor } from '../engine.js';
import { renderBackgroundProps } from './background.js';
import { boxTarget, FALLBACK_BOX } from './boxes.js';
import { renderCardProps } from './card-panel.js';
import { cardByKey, isCardKind } from './cards.js';
import { renderCharacters } from './characters.js';
import { draw } from './drawing.js';
import { renderElementList } from './element-list.js';
import { renderElementProps } from './element-properties.js';
import { selectedElement } from './elements.js';
import { FONT_HELP, fontSelect } from './fonts.js';
import { esc } from './helpers.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { $, els, state } from './state.js';

// ── properties ──────────────────────────────────────────────────────────────

export function select(kind, id) {
  state.selection = { kind, id };
  // Only text styles have a box guide; a new selection kind must opt in.
  state.showBox = kind === 'default' || kind === 'character';
  renderProps();
  renderCharacters();
  renderElementList();
  renderSheet();
  draw(state.playT);
}

// The style the panel edits: the flow default or one character's override.
export function editTarget() {
  if (state.selection.kind === 'character' && state.selection.id) {
    const id = state.selection.id;
    return {
      get: () => styleFor(state.flow, id),
      raw: () => (state.flow.characters[id] = state.flow.characters[id] || {}),
      label: charName(id),
    };
  }
  return {
    get: () => ({ ...DEFAULT_STYLE, ...state.flow.defaultStyle }),
    raw: () => state.flow.defaultStyle,
    label: 'Default style',
  };
}

export const charName = (id) => {
  const c = state.characters.find((x) => x.id === id);
  return c ? c.name : 'Unassigned';
};

// Help is a hover tooltip on the label, never a paragraph under it.
export function field(label, inner, help) {
  return `<label class="vf-field"${help ? ` title="${esc(help)}"` : ''}><span>${esc(label)}</span>${inner}</label>`;
}

export function renderProps() {
  if (state.selection.kind === 'none') {
    els.propsHead.textContent = 'Nothing selected';
    els.props.innerHTML = '';
    return;
  }
  if (state.selection.kind === 'background') { renderBackgroundProps(); return; }
  if (isCardKind(state.selection.kind)) { renderCardProps(cardByKey(state.selection.kind)); return; }
  if (state.selection.kind === 'element') {
    const el = selectedElement();
    // The element may have gone (undo, an applied flow).
    if (el) { renderElementProps(el); return; }
    state.selection = { kind: 'default', id: null };
  }
  const tgt = editTarget();
  const st = tgt.get();
  els.propsHead.textContent = tgt.label;

  const sizes = [];
  let html = '';
  html += '<section class="vf-sect"><h3>Type</h3>';
  html += field('Font', fontSelect('font', st.font), FONT_HELP);
  html += field('Weight', `<select data-k="weight">${
    [400, 600, 700].map((w) => `<option value="${w}"${w === st.weight ? ' selected' : ''}>${w}</option>`).join('')}</select>`);
  html += field('Size', `<input type="number" data-k="size" min="16" max="300" step="2" value="${st.size}">`);
  html += field('Colour', `<input type="color" data-k="colour" value="${st.colour}">`);
  html += field('Outline width', `<input type="number" data-k="stroke.width" min="0" max="20" step="1" value="${(st.stroke || {}).width || 0}">`);
  html += field('Outline colour', `<input type="color" data-k="stroke.colour" value="${(st.stroke || {}).colour || '#000000'}">`);
  html += `<label class="vf-check"><input type="checkbox" data-k="shadow"${st.shadow ? ' checked' : ''}> Drop shadow</label>`;
  html += `<label class="vf-check"><input type="checkbox" data-k="uppercase"${st.uppercase ? ' checked' : ''}> Uppercase</label>`;
  html += '</section>';

  // The reveal: the grain the text arrives in, then how each unit arrives.
  const revealMode = REVEAL_MODES.find((m) => m.key === revealKey(st.reveal)) || REVEAL_MODES[1];
  html += '<section class="vf-sect"><h3>Reveal</h3>';
  html += field('Mode', `<select data-k="reveal">${REVEAL_MODES.map((m) =>
    `<option value="${m.key}"${m.key === revealMode.key ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>`,
  revealMode.note);
  html += field('Words per card', `<input type="number" data-k="chunkWords" min="0" max="12" step="1" value="${st.chunkWords || 0}">`,
    '0 shows the whole line at once. On a tall canvas, 3 to 5 keeps the type big.');
  html += '</section>';

  if (revealMode.unit) {
    html += `<section class="vf-sect"><h3>How ${esc(revealMode.unit)} arrives</h3>`;
    html += field('Animation', `<select data-k="enter.type">${ENTER_ANIMS.map((a) =>
      `<option value="${a.key}"${a.key === st.enter.type ? ' selected' : ''}>${esc(a.label)}</option>`).join('')}</select>`);
    // Letters share the word's spoken slot, so a lead means nothing there.
    const enterSp = enterSpec(st.enter.type);
    html += paramFields(revealMode.key === 'letter'
      ? { ...enterSp, params: enterSp.params.filter((p) => p.name !== 'lead') } : enterSp, st.enter, 'enter');
    html += '</section>';
  }

  html += '<section class="vf-sect"><h3>The word being said</h3>';
  html += field('Marked by', `<select data-k="spoken.type">${SPOKEN.map((a) =>
    `<option value="${a.key}"${a.key === st.spoken.type ? ' selected' : ''}>${esc(a.label)}</option>`).join('')}</select>`);
  if (st.spoken.type !== 'none') html += field('Colour', `<input type="color" data-k="spoken.colour" value="${st.spoken.colour}">`);
  html += '</section>';

  html += '<section class="vf-sect"><h3>How the line leaves</h3>';
  html += field('Type', `<select data-k="exit.type">${EXIT_ANIMS.map((a) =>
    `<option value="${a.key}"${a.key === st.exit.type ? ' selected' : ''}>${esc(a.label)}</option>`).join('')}</select>`);
  html += paramFields(exitSpec(st.exit.type), st.exit, 'exit');
  html += '</section>';

  html += '<section class="vf-sect"><h3>Position</h3>';
  const box = boxTarget().get() || FALLBACK_BOX;
  html += field('Align', `<select data-k="align">${['left', 'center', 'right'].map((a) =>
    `<option value="${a}"${a === (st.align || 'center') ? ' selected' : ''}>${a}</option>`).join('')}</select>`);
  html += field('Vertical', `<select data-k="valign">${['top', 'middle', 'bottom'].map((a) =>
    `<option value="${a}"${a === (st.valign || 'middle') ? ' selected' : ''}>${a}</option>`).join('')}</select>`);
  html += '<div class="vf-range-row">';
  html += field('Left %', `<input type="number" data-k="box.x" min="0" max="95" step="1" value="${Math.round(box.x * 100)}">`);
  html += field('Top %', `<input type="number" data-k="box.y" min="0" max="95" step="1" value="${Math.round(box.y * 100)}">`);
  html += '</div><div class="vf-range-row">';
  html += field('Width %', `<input type="number" data-k="box.w" min="5" max="100" step="1" value="${Math.round(box.w * 100)}">`);
  html += field('Height %', `<input type="number" data-k="box.h" min="5" max="100" step="1" value="${Math.round(box.h * 100)}">`);
  html += '</div>';
  html += '</section>';

  if (state.selection.kind === 'character' && state.flow.characters[state.selection.id]) {
    html += `<div class="vf-btn-row"><button class="bar-btn" id="vf-clear-char">Use the default style</button></div>`;
  }

  els.props.innerHTML = html;
  wireProps(tgt);
  void sizes;
}

export function paramFields(spec, cfg, prefix) {
  return spec.params.map((p) => {
    const k = `${prefix}.${p.name}`;
    const v = cfg[p.name] == null ? p.default : cfg[p.name];
    if (p.type === 'boolean') {
      return `<label class="vf-check"><input type="checkbox" data-k="${k}"${v ? ' checked' : ''}> ${esc(p.label)}</label>`;
    }
    if (p.type === 'select') {
      return field(p.label, `<select data-k="${k}">${p.options.map((o) =>
        `<option value="${o}"${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select>`, p.help);
    }
    if (p.type === 'colour') {
      return field(p.label, `<input type="color" data-k="${k}" value="${v}">`, p.help);
    }
    return field(p.label, `<input type="number" data-k="${k}" value="${v}"`
      + `${p.min != null ? ` min="${p.min}"` : ''}${p.max != null ? ` max="${p.max}"` : ''}`
      + `${p.step != null ? ` step="${p.step}"` : ''}>`, p.help);
  }).join('');
}

export function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = value;
}

export function wireProps(tgt) {
  els.props.querySelectorAll('[data-k]').forEach((input) => {
    const ev = input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input';
    input.addEventListener(ev, () => {
      const k = input.dataset.k;
      let v;
      if (input.type === 'checkbox') v = input.checked;
      else if (input.type === 'number') v = Number(input.value);
      else v = input.value;
      // Box fields are whole percent and write where a box drag would (boxTarget).
      if (k.startsWith('box.')) {
        const bt = boxTarget();
        bt.set({ ...(bt.get() || FALLBACK_BOX), [k.slice(4)]: v / 100 });
      } else {
        setPath(tgt.raw(), k, v);
      }
      markDirty();
      if (k === 'enter.type' || k === 'exit.type' || k === 'reveal' || k === 'spoken.type') renderProps();
      if (k === 'reveal') renderSheet();
      renderCharacters();
      draw(state.playT);
    });
  });
  const clear = $('vf-clear-char');
  if (clear) {
    clear.addEventListener('click', () => {
      delete state.flow.characters[state.selection.id];
      markDirty(); renderProps(); renderCharacters(); draw(state.playT);
    });
  }
}
