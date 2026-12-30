// The panel for the intro and ending.

import { canvasDims } from '../canvassizes.js';
import { FIT_MODES } from '../elements.js';
import { MAX_DELAY, MAX_ENDING, MIN_ENDING } from '../ending.js';
import { transitionSpec } from '../transitions.js';
import { loadAsset } from './assets.js';
import { CARD_LIST, cardNow, CARDS } from './cards.js';
import { introLead, videoDur } from './clock.js';
import { draw } from './drawing.js';
import { addAnimation, addElement, addPlaced, placeImage } from './element-edits.js';
import { inputValue, transitionKeyChanged, wireTransitionPicker } from './element-events.js';
import { transitionPicker } from './element-fields.js';
import { placedList, renderElementList } from './element-list.js';
import { assetRec, elementById } from './elements.js';
import { clamp, esc, fmtTime } from './helpers.js';
import { seek } from './playback.js';
import { field, renderProps, select, setPath } from './properties.js';
import { updateRangeUi } from './range.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { els, state } from './state.js';
import { addStoryboardShot } from './storyboard.js';

// ── the cards: the ending and the intro ─────────────────────────────────────
// The models are ending.js and intro.js; CARDS describes each once.

export const playheadInEnding = () => CARDS.ending.inNow();
export const playheadInIntro = () => CARDS.intro.inNow();

// The panel follows the playhead onto a card, switching only on the crossing.
// Nothing switches on the way off: typing a delay can move the card's start past
// the playhead mid-edit.
export let wasOnCard = null;
export const setWasOnCard = (v) => { wasOnCard = v; return v; };
export function syncSelectionToClock() {
  const card = cardNow();
  const key = card ? card.key : null;
  if (key === wasOnCard) return;
  wasOnCard = key;
  if (!card) return;
  const sel = state.selection;
  const el = sel.kind === 'element' ? elementById(sel.id) : null;
  const onIt = sel.kind === card.key || (el && card.is(el));
  if (!onIt) select(card.key, null);
}

export function setCardEnabled(card, on) {
  const e = card.get();
  if (!!e.enabled === !!on) return;
  e.enabled = !!on;
  markDirty();
  updateRangeUi();
  if (on) {
    select(card.key, null);
    card.show();
  } else {
    // The playhead may now be off either end of the video.
    seek(clamp(state.playT, -introLead(), videoDur()));
    renderProps(); renderCardSection(card); renderSheet(); draw(state.playT);
  }
}
export const setEndingEnabled = (on) => setCardEnabled(CARDS.ending, on);

export function renderCardSection(card) {
  const e = card.get();
  const ui = card.els();
  ui.on.checked = !!e.enabled;
  ui.sect.classList.toggle('vf-card-off', !e.enabled);
  placedList(ui.list, card.elements(), card.key, e.enabled ? card.text.empty : card.text.none, true);
}

export function cardLabel(card) {
  const cfg = card.get().transition;
  return `${card.label} · ${fmtTime(card.sec())} · ${cfg && cfg.type ? transitionSpec(cfg.type).label : 'Cut'}`;
}

export function renderCardProps(card) {
  const e = card.get();
  els.propsHead.textContent = card.label;
  const clk = card.clk();
  let html = `<section class="vf-sect"><h3>${esc(card.label)}</h3>`;
  html += `<label class="vf-check"><input type="checkbox" data-k="enabled"${e.enabled ? ' checked' : ''}> ${esc(card.text.on)}</label>`;
  html += field('Delay (s)', `<input type="number" data-k="delay" min="0" max="${MAX_DELAY}" step="0.5" value="${e.delay || 0}">`,
    card.text.delay);
  html += field('Length (s)', `<input type="number" data-k="duration" min="${MIN_ENDING}" max="${MAX_ENDING}" step="0.5" value="${e.duration}">`,
    card.text.length);
  if (clk) html += `<p class="vf-note">${esc(card.text.times(clk))}</p>`;
  html += '</section>';

  html += `<section class="vf-sect"><h3>${esc(card.text.through)}</h3>`;
  html += transitionPicker(e.transition || { type: 'none' });
  html += '</section>';

  const bg = e.background;
  const kind = bg.kind || 'colour';
  html += '<section class="vf-sect"><h3>Card</h3>';
  html += field('Background', `<select data-k="background.kind">${card.backgrounds.map((b) =>
    `<option value="${b.key}"${b.key === kind ? ' selected' : ''}>${esc(b.label)}</option>`).join('')}</select>`);
  if (kind !== 'none') {
    html += field('Colour', `<input type="color" data-k="background.colour" value="${esc(bg.colour || '#000000')}">`,
      kind === 'image' ? 'Shows around a picture that does not fill the frame, and until one is chosen.' : '');
  }
  if (kind === 'image') {
    const list = state.flow.assets || [];
    html += list.length
      ? field('Picture', `<select data-k="background.asset">`
        + `<option value=""${!bg.asset ? ' selected' : ''}>None</option>`
        + list.map((a) => `<option value="${esc(a.filename)}"${a.filename === bg.asset ? ' selected' : ''}>`
          + `${esc(a.category || 'uncategorised')} / ${esc(a.originalName)}</option>`).join('')
        + '</select>')
      : '<p class="vf-note">No assets yet - import one on the left and it can be the card.</p>';
    html += field('Fit', `<select data-k="background.fit">${FIT_MODES.map((f) =>
      `<option value="${f.key}"${f.key === (bg.fit || 'cover') ? ' selected' : ''}>${esc(f.label)}</option>`).join('')}</select>`);
  }
  html += '</section>';

  els.props.innerHTML = html;
  wireCardProps(card);
}

export function wireCardProps(card) {
  const e = card.get();
  const after = () => {
    markDirty(); renderProps(); renderElementList(); renderSheet(); updateRangeUi(); draw(state.playT);
  };
  wireTransitionPicker(e, after);
  els.props.querySelectorAll('[data-k]').forEach((input) => {
    const k = input.dataset.k;
    // Times commit on change: "6" on the way to "60" would move the whole sheet.
    const timed = k === 'duration' || k === 'delay';
    const ev = input.type === 'checkbox' || input.tagName === 'SELECT' || timed ? 'change' : 'input';
    input.addEventListener(ev, () => {
      if (k === 'enabled') { setCardEnabled(card, input.checked); return; }
      let v = inputValue(input);
      if (timed) {
        if (!Number.isFinite(v)) { renderProps(); return; }
        v = k === 'delay' ? clamp(v, 0, MAX_DELAY) : clamp(v, MIN_ENDING, MAX_ENDING);
      }
      setPath(e, k, v);
      markDirty();
      transitionKeyChanged(e, k);
      if (k === 'background.asset' && v) loadAsset(v).then(() => draw(state.playT));
      if (k === 'background.kind' || timed || k.startsWith('transition.')) renderProps();
      renderSheet(); updateRangeUi(); renderCardSection(card); draw(state.playT);
    });
  });
}

// Run once, by editor.js.
export function startCardPanel() {
  for (const card of CARD_LIST) {
    const ui = card.els();
    ui.on.addEventListener('change', () => setCardEnabled(card, ui.on.checked));
    ui.edit.addEventListener('click', () => { select(card.key, null); card.show(); });
    ui.image.addEventListener('click', () => addAnimation('image', card.scope));
    ui.story.addEventListener('click', () => addStoryboardShot(card.scope));
    ui.text.addEventListener('click', () => addElement('text', card.scope));
    ui.rect.addEventListener('click', () => addElement('rect', card.scope));
    ui.ellipse.addEventListener('click', () => addElement('ellipse', card.scope));
    // Drop target: puts a picture on the card without scrubbing to it.
    ui.sect.addEventListener('dragover', (e) => {
      if (!e.dataTransfer.types.includes('text/flow-asset')) return;
      e.preventDefault();
      ui.sect.classList.add('drop');
    });
    ui.sect.addEventListener('dragleave', (e) => {
      if (!ui.sect.contains(e.relatedTarget)) ui.sect.classList.remove('drop');
    });
    ui.sect.addEventListener('drop', (e) => {
      e.preventDefault();
      ui.sect.classList.remove('drop');
      const rec = assetRec(e.dataTransfer.getData('text/flow-asset'));
      if (!rec) return;
      const d = canvasDims(state.flow);
      addPlaced(placeImage(rec, d.w / 2, d.h / 2, card.scope));
    });
  }
}
