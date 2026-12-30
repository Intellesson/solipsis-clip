// An element's properties.

import {
  ANIMATION_ROLES, DEFAULT_SHADOW, elRange, FIT_MODES, isAnimation, isStoryboard, kindSpec,
  MASK_EDGES, MASK_SHAPES, ORIGINS, roleSpec, storyboardEntry, turnView,
} from '../elements.js';
import { CARD_LIST, cardOf, peersOf, seqTotal, spanOf } from './cards.js';
import { characterOptions } from './characters.js';
import { barOf, vt, windowsOf } from './clock.js';
import { wireElementProps } from './element-events.js';
import { animSlotFields, assetPicker, transitionFields } from './element-fields.js';
import { assetRec, elementLabel } from './elements.js';
import { FONT_HELP, fontSelect } from './fonts.js';
import { esc, fmtTime } from './helpers.js';
import { charName, field } from './properties.js';
import { els, state } from './state.js';
import { turnNote, turnUnderPlayhead } from './turns.js';

export function renderElementProps(realEl) {
  // In an independent turn the panel reads the turn's view (`el`) and writes
  // through turnWriteTarget; identity edits and wiring use `realEl`.
  const turnNow = turnUnderPlayhead(realEl);
  const el = turnNow && turnNow.entry ? turnView(realEl, turnNow.key) : realEl;
  els.propsHead.textContent = (isAnimation(el)
    ? `${roleSpec(el.role).label} animation`
    : `${kindSpec(el.kind).label} element`) + (cardOf(el) ? ` · ${cardOf(el).text.inThe}` : '')
    + (turnNow && turnNow.entry ? ' · this turn' : '');
  const total = isStoryboard(el) ? seqTotal(el) : spanOf(el);
  const [rs, re] = elRange(el, total);
  let html = '';

  html += '<section class="vf-sect"><h3>Content</h3>';
  html += field('Name', `<input type="text" data-k="name" value="${esc(el.name || '')}" placeholder="${esc(elementLabel(el))}">`);
  html += field('Belongs to', `<select data-k="scope">`
    + `<option value=""${!cardOf(el) ? ' selected' : ''}>The narration</option>`
    + CARD_LIST.map((c) => `<option value="${c.scope}"${cardOf(el) === c ? ' selected' : ''}>The ${c.label.toLowerCase()}</option>`).join('')
    + '</select>',
  isAnimation(el) && el.role === 'character'
    ? 'Nobody speaks on a card, so a character animation moved to the intro or the ending never plays.' : '');
  if (isAnimation(el)) {
    html += field('Plays as', `<select data-k="role">${ANIMATION_ROLES.map((r) =>
      `<option value="${r.key}"${r.key === (el.role || 'background') ? ' selected' : ''}>${esc(r.label)}</option>`).join('')}</select>`,
    roleSpec(el.role).note);
    if (el.role === 'character') {
      html += field('Character', `<select data-k="character">${characterOptions(el.character)}</select>`);
      // Independent: the turn under the playhead, wired in wireElementProps.
      const turn = turnUnderPlayhead(el);
      html += `<label class="vf-check" id="vf-an-indep-wrap"><input type="checkbox" id="vf-an-indep"`
        + `${turn ? '' : ' disabled'}${turn && el.turns && el.turns[turn.key] ? ' checked' : ''}> Independent</label>`
        + `<p class="vf-note" id="vf-an-indep-note">${esc(turnNote(turn))}</p>`;
      if (!state.characters.length) {
        html += '<p class="vf-note">This book has no characters yet, so there is nobody to follow.</p>';
      }
    }
    html += assetPicker(el);
    html += field('Fit', `<select data-k="fit">${FIT_MODES.map((f) =>
      `<option value="${f.key}"${f.key === el.fit ? ' selected' : ''}>${esc(f.label)}</option>`).join('')}</select>`);
  }
  if (el.kind === 'image') {
    const rec = assetRec(el.asset);
    html += `<p class="vf-note">${rec ? esc(rec.originalName)
      : (el.asset ? 'The asset for this element is missing.' : 'Drag an asset from the panel on the left onto it.')}</p>`;
    html += field('Fit', `<select data-k="fit">${FIT_MODES.map((f) =>
      `<option value="${f.key}"${f.key === el.fit ? ' selected' : ''}>${esc(f.label)}</option>`).join('')}</select>`);
  }
  if (el.kind === 'text') {
    html += field('Text', `<textarea data-k="text" rows="3">${esc(el.text || '')}</textarea>`);
    html += field('Font', fontSelect('style.font', el.style.font), FONT_HELP);
    html += field('Size', `<input type="number" data-k="style.fontSize" min="12" max="400" step="2" value="${el.style.fontSize}">`);
    html += field('Colour', `<input type="color" data-k="style.color" value="${el.style.color}">`);
    html += field('Align', `<select data-k="style.align">${['left', 'center', 'right'].map((a) =>
      `<option value="${a}"${a === el.style.align ? ' selected' : ''}>${a}</option>`).join('')}</select>`);
    html += `<label class="vf-check"><input type="checkbox" data-k="style.shadow"${el.style.shadow ? ' checked' : ''}> Drop shadow</label>`;
  }
  if (el.kind === 'rect' || el.kind === 'ellipse') {
    html += field('Fill', `<input type="color" data-k="fill" value="${el.fill}">`);
  }
  if (el.kind !== 'text') {
    html += field('Outline width', `<input type="number" data-k="stroke.width" min="0" max="40" step="1" value="${(el.stroke || {}).width || 0}">`);
    html += field('Outline colour', `<input type="color" data-k="stroke.colour" value="${(el.stroke || {}).colour || '#000000'}">`);
    const sh = { ...DEFAULT_SHADOW, ...(el.shadow || {}) };
    html += `<label class="vf-check"><input type="checkbox" data-k="shadow.on"${sh.on ? ' checked' : ''}> Drop shadow</label>`;
    if (sh.on) {
      html += field('Shadow blur (px)', `<input type="number" data-k="shadow.blur" min="0" max="200" step="1" value="${sh.blur}">`);
      html += field('Shadow offset X (px)', `<input type="number" data-k="shadow.dx" min="-300" max="300" step="1" value="${sh.dx}">`);
      html += field('Shadow offset Y (px)', `<input type="number" data-k="shadow.dy" min="-300" max="300" step="1" value="${sh.dy}">`);
      html += field('Shadow colour', `<input type="color" data-k="shadow.colour" value="${sh.colour}">`);
      html += field('Shadow opacity', `<input type="number" data-k="shadow.opacity" min="0" max="1" step="0.05" value="${sh.opacity}">`);
    }
  }
  html += '</section>';

  html += '<section class="vf-sect"><h3>Transform</h3>';
  html += field('X', `<input type="number" data-k="x" step="1" value="${Math.round(el.x)}">`);
  html += field('Y', `<input type="number" data-k="y" step="1" value="${Math.round(el.y)}">`);
  html += field('Width', `<input type="number" data-k="width" min="4" step="1" value="${Math.round(el.width)}">`);
  html += field('Height', `<input type="number" data-k="height" min="4" step="1" value="${Math.round(el.height)}">`);
  html += field('Origin', `<select data-k="origin">${ORIGINS.map((o) =>
    `<option value="${o.key}"${o.key === el.origin ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`,
  'X and Y refer to this point of the element.');
  const pv = el.pivot;
  html += field('Pivot', `<select data-k="pivotMode">`
    + `<option value=""${!pv ? ' selected' : ''}>Follow the origin</option>`
    + `<option value="custom"${pv ? ' selected' : ''}>Custom</option></select>`,
  'What rotation and scale turn about. Drag the amber ring on the comp to place it.');
  if (pv) {
    html += `<div class="vf-range-row">
      <label class="vf-field vf-field-sm"><span>Pivot X %</span>
        <input type="number" data-p="x" step="1" value="${Math.round(pv.x * 100)}"></label>
      <label class="vf-field vf-field-sm"><span>Pivot Y %</span>
        <input type="number" data-p="y" step="1" value="${Math.round(pv.y * 100)}"></label>
    </div>`;
  }
  html += field('Rotation', `<input type="number" data-k="rotation" min="-180" max="180" step="1" value="${el.rotation || 0}">`);
  html += field('Opacity %', `<input type="number" data-k="opacity" min="0" max="100" step="5" value="${Math.round((el.opacity == null ? 1 : el.opacity) * 100)}">`);
  html += `<label class="vf-check" title="Still draws and animates; clicks on the comp pass through it"><input type="checkbox" data-k="locked"${el.locked ? ' checked' : ''}> Locked</label>`;
  html += field('Layer', `<input type="number" data-k="layer" min="-20" max="20" step="1" value="${el.layer || 0}">`,
    cardOf(el)
      ? 'Orders it against the other things on the card, which sits over the whole scene.'
      : isAnimation(el) && el.role === 'background'
        ? 'A background animation is always behind the narration text. Layer only orders it against the other things back there.'
        : 'Below zero sits behind the narration text; zero and up in front of it.');
  html += '</section>';

  html += '<section class="vf-sect"><h3>Mask</h3>';
  html += field('Shape', `<select data-k="mask.shape">${MASK_SHAPES.map((m) =>
    `<option value="${m.key}"${m.key === (el.mask || {}).shape ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>`);
  if ((el.mask || {}).shape === 'rect') {
    html += field('Corner radius', `<input type="number" data-k="mask.radius" min="0" max="400" step="4" value="${(el.mask || {}).radius || 0}">`);
  }
  if ((el.mask || {}).shape === 'polygon') {
    html += field('Sides', `<input type="number" data-k="mask.sides" min="3" max="12" step="1" value="${(el.mask || {}).sides || 6}">`);
  }
  if ((el.mask || {}).shape === 'diagonal') {
    html += field('Slanted edge', `<select data-k="mask.edge">${MASK_EDGES.map((m) =>
      `<option value="${m.key}"${m.key === ((el.mask || {}).edge || 'right') ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>`);
    html += field('Slant %', `<input type="number" data-k="mask.slant" min="-100" max="100" step="5" value="${(el.mask || {}).slant == null ? 25 : (el.mask || {}).slant}">`,
      'How far the edge leans in. Below zero it leans the other way.');
  }
  html += '</section>';

  html += '<section class="vf-sect"><h3>On screen</h3>';
  if (isStoryboard(el)) {
    html += `<div class="vf-range-row">
      <label class="vf-field vf-field-sm"><span>From</span>
        <input type="text" data-t="start" value="${fmtTime(el.start || 0)}"></label>
      <label class="vf-field vf-field-sm"><span>To</span>
        <input type="text" data-t="end" value="${el.end == null ? '' : fmtTime(el.end)}" placeholder="${fmtTime(total)}"></label>
    </div>`;
    html += `<label class="vf-check" title="Floats free of the sequence: no pushing, no snapping, no hand-over"><input type="checkbox" data-k="separate"${el.separate ? ' checked' : ''}> Separate from the sequence</label>`;
    const inc = storyboardEntry(el, peersOf(el));
    if (inc) html += `<p class="vf-note">The previous shot spends ${fmtTime(inc.d)} handing over to this one.</p>`;
  } else if (isAnimation(el) && !roleSpec(el.role).authored) {
    const wins = windowsOf(el);
    if (el.role === 'background') {
      html += `<p class="vf-note">The whole video, ${fmtTime(0)} to ${fmtTime(total)}, behind the text.</p>`;
    } else if (!el.character) {
      html += '<p class="vf-note">No character picked.</p>';
    } else if (!wins.length) {
      html += `<p class="vf-note">${esc(charName(el.character))} does not speak in the trimmed range, so this never plays.</p>`;
    } else {
      const shown = wins.slice(0, 6).map(([a, b]) => `${fmtTime(a)}-${fmtTime(b)}`).join(', ');
      html += `<p class="vf-note">${wins.length} turn${wins.length === 1 ? '' : 's'}: ${esc(shown)}`
        + `${wins.length > 6 ? ', ...' : ''}. The bars on the Animations lane show them all.</p>`;
    }
  } else {
    html += `<div class="vf-range-row">
      <label class="vf-field vf-field-sm"><span>From</span>
        <input type="text" data-t="start" value="${fmtTime(el.start || 0)}"></label>
      <label class="vf-field vf-field-sm"><span>To</span>
        <input type="text" data-t="end" value="${el.end == null ? '' : fmtTime(el.end)}" placeholder="${fmtTime(total)}"></label>
    </div>`;
    const card = cardOf(el);
    if (card) {
      // The card's clock: 0 here is not the start of the narration.
      const clk = card.clk();
      if (clk) html += `<p class="vf-note">${esc(card.text.from(clk))}</p>`;
    }
    const [heldFrom, held] = barOf(el);
    if (!card && el.end != null && held > re + 1e-6) {
      html += `<p class="vf-note">Held under the ending until ${fmtTime(vt(held))}.</p>`;
    }
    if (!card && heldFrom < rs - 1e-6) {
      html += '<p class="vf-note">Held under the intro from the first frame of the video.</p>';
    }
  }
  html += '</section>';

  if (isStoryboard(el)) html += transitionFields(el);

  html += animSlotFields(el, 'enter');
  html += animSlotFields(el, 'loop');
  html += animSlotFields(el, 'exit');

  html += '<section class="vf-sect"><div class="vf-btn-row">'
    + '<button class="bar-btn" id="vf-el-dup">Duplicate</button>'
    + '<button class="bar-btn" id="vf-el-del">Delete</button></div></section>';

  els.props.innerHTML = html;
  wireElementProps(realEl);
}
