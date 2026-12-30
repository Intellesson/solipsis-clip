// The background's properties.

import { host } from '../../host.js';
import { loadBackgroundImage } from './assets.js';
import { draw } from './drawing.js';
import { esc } from './helpers.js';
import { field, setPath } from './properties.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { $, els, state } from './state.js';

export function renderBackgroundProps() {
  const bg = state.flow.background;
  els.propsHead.textContent = 'Background';
  let html = '<section class="vf-sect"><h3>Background</h3>';
  html += field('Kind', `<select data-b="kind">${['gradient', 'colour', 'image', 'none'].map((k) =>
    `<option value="${k}"${k === bg.kind ? ' selected' : ''}>${k === 'none' ? 'None: see-through' : k === 'colour' ? 'Solid colour' : k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select>`);
  if (bg.kind === 'colour') {
    html += field('Colour', `<input type="color" data-b="colour" value="${bg.colour}">`);
  } else if (bg.kind === 'gradient') {
    html += field('From', `<input type="color" data-b="gradient.from" value="${bg.gradient.from}">`);
    html += field('To', `<input type="color" data-b="gradient.to" value="${bg.gradient.to}">`);
    html += field('Angle', `<input type="number" data-b="gradient.angle" min="0" max="360" step="15" value="${bg.gradient.angle}">`);
  } else if (bg.kind === 'image') {
    html += `<div class="vf-btn-row"><button class="bar-btn" id="vf-bg-pick">Choose an image…</button></div>`;
    html += `<p class="vf-note">${bg.file ? esc(bg.file.split('/').pop()) : 'No image chosen yet.'}</p>`;
    html += field('Zoom at the start', `<input type="number" data-b="zoom" min="1" max="2" step="0.01" value="${bg.zoom}">`);
    html += field('Zoom at the end', `<input type="number" data-b="zoomTo" min="1" max="2" step="0.01" value="${bg.zoomTo}">`,
      'Set these differently for a slow push across the whole video.');
  }
  if (bg.kind !== 'none') {
    html += field('Overlay colour', `<input type="color" data-b="overlay.colour" value="${(bg.overlay || {}).colour || '#000000'}">`);
    html += field('Overlay opacity', `<input type="number" data-b="overlay.opacity" min="0" max="1" step="0.05" value="${(bg.overlay || {}).opacity || 0}">`,
      'Darkens a busy picture so the text stays readable.');
  }
  html += '</section>';
  els.props.innerHTML = html;

  els.props.querySelectorAll('[data-b]').forEach((input) => {
    const ev = input.tagName === 'SELECT' ? 'change' : 'input';
    input.addEventListener(ev, () => {
      const v = input.type === 'number' ? Number(input.value) : input.value;
      setPath(state.flow.background, input.dataset.b, v);
      markDirty();
      if (input.dataset.b === 'kind') renderBackgroundProps();
      renderSheet();
      draw(state.playT);
    });
  });
  const pick = $('vf-bg-pick');
  if (pick) pick.addEventListener('click', pickBackgroundImage);
}

export async function pickBackgroundImage() {
  const [got] = await host.pick();
  if (!got) return;
  state.flow.background.file = got.file;
  await loadBackgroundImage();
  markDirty(); renderBackgroundProps(); renderSheet(); draw(state.playT);
}
