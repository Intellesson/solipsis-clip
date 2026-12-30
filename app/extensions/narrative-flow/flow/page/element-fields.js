// Fields for transitions and pictures.

import { animsBySlot, slotList, specFor, storyboardShots } from '../elements.js';
import { SHIPPED_MATTES } from '../gltransition.js';
import { TRANSITION_GROUPS, transitionsInGroup, transitionSpec } from '../transitions.js';
import { peersOf } from './cards.js';
import { isFullFrame } from './element-edits.js';
import { esc } from './helpers.js';
import { field } from './properties.js';
import { state } from './state.js';

// ── element properties ──────────────────────────────────────────────────────

// Transition dropdown plus the chosen transition's params, shared by shots and
// cards: `data-trans` for the type, `data-k="transition.<param>"` for the rest.
export function transitionPicker(cfg) {
  const spec = transitionSpec(cfg.type);
  let html = '';
  const option = (x) => `<option value="${x.key}"${x.key === spec.key ? ' selected' : ''}>${esc(x.label)}</option>`;
  html += field('Transition', `<select data-trans="type">${TRANSITION_GROUPS.filter((g) => transitionsInGroup(g.key).length).map((g) =>
    `<optgroup label="${esc(g.label)}">${transitionsInGroup(g.key).map(option).join('')}</optgroup>`).join('')}</select>`,
  spec.note);
  for (const prm of spec.params) html += paramField(prm, cfg, `transition.${prm.name}`);
  return html;
}

// One field renderer per param type; `k` is the data-k path it writes to.
export function paramField(prm, cfg, k) {
  const v = cfg[prm.name] == null ? prm.default : cfg[prm.name];
  if (prm.type === 'boolean') {
    return `<label class="vf-check"><input type="checkbox" data-k="${k}"${v ? ' checked' : ''}> ${esc(prm.label)}</label>`;
  }
  if (prm.type === 'select') {
    return field(prm.label, `<select data-k="${k}">${prm.options.map((o, oi) =>
      `<option value="${o}"${o === v ? ' selected' : ''}>${esc(prm.labels ? prm.labels[oi] : o)}</option>`).join('')}</select>`,
    prm.help);
  }
  if (prm.type === 'color') {
    return field(prm.label, `<input type="color" data-k="${k}" value="${esc(String(v || '#000000'))}">`, prm.help);
  }
  if (prm.type === 'matte') {
    const mine = (state.flow.assets || []).map((a) => a.filename);
    return field(prm.label, `<select data-k="${k}">`
      + `<optgroup label="Shipped">${SHIPPED_MATTES.map((m) =>
        `<option value="${m.key}"${m.key === v ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</optgroup>`
      + (mine.length ? `<optgroup label="Your images">${mine.map((f) =>
        `<option value="asset:${esc(f)}"${`asset:${f}` === v ? ' selected' : ''}>${esc(f)}</option>`).join('')}</optgroup>` : '')
      + `${!v ? '<option value="" selected>Choose a brush…</option>' : ''}</select>`,
    'The mark the brush makes. A picture from the asset panel works too - a shape on a transparent background is stamped as a brush head, a solid picture is read as a gradient.');
  }
  return field(prm.label, `<input type="number" data-k="${k}" value="${v}"`
    + `${prm.min != null ? ` min="${prm.min}"` : ''}${prm.max != null ? ` max="${prm.max}"` : ''}`
    + `${prm.step != null ? ` step="${prm.step}"` : ''}>`, prm.help);
}

// How the next shot arrives over this one. Authored on the outgoing shot ("spatter
// into the next image"); the painter resolves it from the incoming side.
export function transitionFields(el) {
  const cfg = el.transition || { type: 'none' };
  let html = '<section class="vf-sect"><h3>Transition into the next shot</h3>';
  if (!isFullFrame(el)) {
    html += '<p class="vf-note">This shot is smaller than the frame, so every transition plays inside its box. '
      + '<button class="bar-btn" id="vf-fill-frame">Fill the frame</button></p>';
  }
  html += transitionPicker(cfg);
  const shots = storyboardShots(peersOf(el));
  if (shots.indexOf(el) === shots.length - 1 && (cfg.type || 'none') !== 'none') {
    html += '<p class="vf-note">Last shot: nothing arrives over it yet.</p>';
  }
  return `${html}</section>`;
}

export function animSlotFields(el, slot) {
  const list = slotList(el.anims, slot);
  const choices = animsBySlot(slot);
  const title = `${slot[0].toUpperCase()}${slot.slice(1)}`;
  let html = `<section class="vf-sect"><h3>${title}</h3>`;

  // Plain moves, then transitions under the storyboard's group headings.
  const groups = [{ key: '', label: 'Move & fade' }, ...TRANSITION_GROUPS];
  const option = (cfg, c) => `<option value="${c.type}"${cfg.type === c.type ? ' selected' : ''}`
    + `${c.note ? ` title="${esc(c.note)}"` : ''}>${esc(c.label)}</option>`;
  const options = (cfg) => (choices.every((c) => !c.group)
    ? choices.map((c) => option(cfg, c)).join('')
    : groups.map((g) => {
      const cs = choices.filter((c) => (c.group || '') === g.key);
      return cs.length ? `<optgroup label="${esc(g.label)}">${cs.map((c) => option(cfg, c)).join('')}</optgroup>` : '';
    }).join(''));

  list.forEach((cfg, i) => {
    html += `<div class="vf-anim-slot">`;
    html += `<div class="vf-anim-head">`
      + `<select data-anim="${slot}" data-i="${i}">`
      + `<option value="">None (remove)</option>`
      + options(cfg)
      + '</select>'
      + `<button class="vf-row-del" data-anim-del="${slot}" data-i="${i}" title="Remove this animation">x</button>`
      + '</div>';
    const spec = specFor(cfg.type);
    for (const prm of (spec ? spec.params : [])) html += paramField(prm, cfg, `anims.${slot}.${i}.${prm.name}`);
    html += '</div>';
  });

  // Animations in a slot compose in list order.
  html += `<div class="vf-btn-row"><button class="bar-btn" data-anim-add="${slot}">`
    + `+ ${list.length ? 'Add another' : `Add ${slot}`}</button></div>`;
  return `${html}</section>`;
}

// The slot as an array; an old single-config slot is rewritten only when edited.
export function animListFor(el, slot) {
  el.anims = el.anims || {};
  const cur = el.anims[slot];
  if (!Array.isArray(cur)) el.anims[slot] = slotList(el.anims, slot);
  return el.anims[slot];
}

export function assetPicker(el) {
  const list = state.flow.assets || [];
  if (!list.length) return '<p class="vf-note">No assets yet - import some on the left, then drag one in here.</p>';
  return field('Asset', `<select data-k="asset">`
    + `<option value=""${!el.asset ? ' selected' : ''}>None</option>`
    + list.map((a) => `<option value="${esc(a.filename)}"${a.filename === el.asset ? ' selected' : ''}>`
      + `${esc(a.category || 'uncategorised')} / ${esc(a.originalName)}</option>`).join('')
    + '</select>');
}
