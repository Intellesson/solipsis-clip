// The panel of pictures.

import { host } from '../../host.js';
import { dsConfirm } from '../../modal.js';
import { isAnimation } from '../elements.js';
import { assets, loadAsset } from './assets.js';
import { CARD_LIST, cardNow } from './cards.js';
import { draw } from './drawing.js';
import { addPlaced, placeImage } from './element-edits.js';
import { renderElementList } from './element-list.js';
import { assetRec, assetUrl } from './elements.js';
import { esc } from './helpers.js';
import { renderProps, select } from './properties.js';
import { markDirty } from './saving.js';
import { renderSheet } from './sheet.js';
import { elementAt } from './stage-elements.js';
import { canvasPoint } from './stage.js';
import { $, els, state } from './state.js';

// ── the asset panel ─────────────────────────────────────────────────────────

export function renderAssets() {
  const box = $('vf-asset-cats');
  box.innerHTML = '';
  const list = state.flow.assets || [];
  if (!list.length) {
    box.innerHTML = '<p class="vf-note">No assets yet - import some.</p>';
    return;
  }
  const cats = {};
  for (const a of list) (cats[a.category || 'uncategorised'] ||= []).push(a);
  for (const [cat, assetsIn] of Object.entries(cats)) {
    const det = document.createElement('details');
    det.className = 'vf-asset-cat';
    det.open = true;
    det.innerHTML = `<summary>${esc(cat)} (${assetsIn.length})</summary>`;
    const grid = document.createElement('div');
    grid.className = 'vf-asset-grid';
    for (const a of assetsIn) grid.appendChild(assetTile(a));
    det.appendChild(grid);
    box.appendChild(det);
  }
}

// Everywhere an asset is referenced, for both replace and the usage count.
export function assetUses(filename) {
  const out = (state.flow.elements || []).filter((el) => el.asset === filename);
  const bg = state.flow.background && state.flow.background.file === filename;
  const cards = CARD_LIST.filter((c) => c.get() && c.get().background && c.get().background.asset === filename);
  return { elements: out, background: !!bg, cards,
    count: out.length + (bg ? 1 : 0) + cards.length };
}

const sizeOf = (file) => ({ width: assets[file]?.width || 0, height: assets[file]?.height || 0 });
// Every use goes over to the new picture. The old bitmap is kept, so undo restores it.
export async function replaceAssetSource(rec) {
  const [got] = await host.pick();
  if (!got) return;
  await loadAsset(got.file);
  const uses = assetUses(rec.filename);
  for (const el of uses.elements) el.asset = got.file;
  if (uses.background) state.flow.background.file = got.file;
  for (const c of uses.cards) c.get().background.asset = got.file;
  Object.assign(rec, { filename: got.file, originalName: got.name, ...sizeOf(got.file) });
  markDirty();
  renderAssets(); renderElementList(); renderProps(); renderSheet(); draw(state.playT);
}

export function assetTile(a) {
  const tile = document.createElement('div');
  tile.className = 'vf-asset-tile';
  const uses = assetUses(a.filename);
  tile.title = `${a.originalName} - ${uses.count ? `used in ${uses.count} place${uses.count === 1 ? '' : 's'}` : 'not used yet'}`;
  tile.innerHTML = `<img src="${esc(assetUrl(a.filename))}" draggable="false">`
    + `<div class="nm">${esc(a.originalName)}</div>`;
  tile.draggable = true;
  tile.addEventListener('dragstart', (ev) => {
    ev.dataTransfer.setData('text/flow-asset', a.filename);
  });

  const bar = document.createElement('div');
  bar.className = 'vf-asset-bar';

  const rep = document.createElement('button');
  rep.textContent = 'Replace';
  rep.title = uses.count
    ? `Swap the file behind this asset. ${uses.count} place${uses.count === 1 ? '' : 's'} using it will update.`
    : 'Swap the file behind this asset.';
  rep.addEventListener('click', (ev) => {
    ev.stopPropagation();
    replaceAssetSource(a);
  });

  const del = document.createElement('button');
  del.className = 'danger';
  del.textContent = 'Remove';
  del.title = 'Take this asset out of the flow';
  del.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    if (!await dsConfirm(`Remove "${a.originalName}" from this flow? `
      + `${uses.count ? `${uses.count} place${uses.count === 1 ? '' : 's'} using it will show as missing. ` : ''}`
      + 'The file itself stays where it is.',
    { title: 'Remove asset', okLabel: 'Remove', danger: true })) return;
    state.flow.assets = state.flow.assets.filter((x) => x.filename !== a.filename);
    // Evict the decoded bitmap too: the painter reads that cache, not the registry.
    delete assets[a.filename];
    markDirty(); renderAssets(); renderElementList(); draw(state.playT);
  });

  bar.append(rep, del);
  tile.appendChild(bar);
  return tile;
}

// The natural size sets a dropped image's aspect.
export async function importAssets() {
  const category = ($('vf-asset-cat').value || '').trim() || 'uncategorised';
  const got = await host.pick(true);
  if (!got.length) return;
  state.flow.assets = state.flow.assets || [];
  for (const g of got) {
    await loadAsset(g.file);
    if (!assetRec(g.file)) state.flow.assets.push({ filename: g.file, originalName: g.name, type: 'image', category, ...sizeOf(g.file) });
  }
  markDirty(); renderAssets();
}

// Run once, by editor.js.
export function startAssetPanel() {
  $('vf-asset-import').addEventListener('click', importAssets);

  // Dropping an asset on the comp: onto a picture element it swaps the picture;
  // elsewhere it places a new image.
  els.canvas.addEventListener('dragover', (e) => e.preventDefault());
  els.canvas.addEventListener('drop', (e) => {
    e.preventDefault();
    const filename = e.dataTransfer.getData('text/flow-asset');
    if (!filename) return;
    const rec = assetRec(filename);
    if (!rec) return;
    const p = canvasPoint(e);

    const onto = elementAt(p);
    if (onto && (onto.kind === 'image' || isAnimation(onto))) {
      onto.asset = filename;
      markDirty(); renderElementList(); select('element', onto.id); draw(state.playT);
      return;
    }

    const card = cardNow();
    addPlaced(placeImage(rec, p.x, p.y, card ? card.scope : ''));
  });
}
