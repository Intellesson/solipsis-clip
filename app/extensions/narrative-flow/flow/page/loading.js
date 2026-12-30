// Opening the chapter's design.

import { linesOf, wholeDesign } from '../../chapter.js';
import { host } from '../../host.js';
import { dsAlert } from '../../modal.js';
import { renderAssets } from './asset-panel.js';
import { loadAllAssets } from './assets.js';
import { renderCharacters } from './characters.js';
import { draw } from './drawing.js';
import { renderElementList } from './element-list.js';
import { loadFlowLibrary } from './flow-library.js';
import { overlay, overlayOff, overlayProgress } from './helpers.js';
import { hist, restoreSnapshot, snapshot } from './history.js';
import { decodeSound, hasMediaTracks, invalidateMix, voiceSound } from './mix.js';
import { buildSizeOptions } from './output.js';
import { renderProps } from './properties.js';
import { fitZoom, updateRangeUi } from './range.js';
import { quietly } from './saving.js';
import { renderSheet } from './sheet.js';
import { fitCanvasToStage, syncCanvasSize, syncZoomUi } from './stage.js';
import { els, state } from './state.js';

export let ctx2d = null;

export async function boot() {
  const { pack } = host;
  state.characters = pack.characters;
  state.fonts = host.fonts;
  state.totalSec = pack.totalSec;
  state.flow = wholeDesign(pack.design, pack.totalSec);
  els.title.textContent = [pack.book, pack.title].filter(Boolean).join(' › ');

  overlay('Opening the chapter…', '');
  overlayProgress(0.1);
  await document.fonts.load('700 40px "Josefin Sans"').catch(() => {});
  const voice = voiceSound();
  state.voice = voice ? await decodeSound(voice).catch((err) => { console.warn('NarrativeFlow: the narration could not be read:', err); return null; }) : null;
  overlayProgress(0.7);
  rebuildTimeline();

  ctx2d = els.canvas.getContext('2d', { alpha: false });
  buildSizeOptions();
  loadFlowLibrary();
  els.mediaSect.classList.toggle('hidden', !hasMediaTracks());
  els.includeMedia.checked = !!state.flow.includeMedia;
  syncCanvasSize();
  await loadAllAssets();
  renderCharacters();
  renderAssets();
  renderElementList();
  syncZoomUi();
  renderProps();
  renderSheet();
  fitZoom();
  // What the first undo returns to.
  hist.base = snapshot();
  draw(0);
  overlayOff();
  // Fit again once the stage has reached its real size.
  requestAnimationFrame(() => { fitCanvasToStage(); fitZoom(); draw(state.playT); });
  if (!state.lines.length) dsAlert('This chapter has no text yet, so there is nothing to animate.', { title: 'Nothing to animate' });
}

// The design changed in the project (its Undo, an agent): show it as it is now.
export function takeDesign(design) {
  quietly(() => restoreSnapshot({ flow: wholeDesign(design, state.totalSec), selection: state.selection }));
  loadAllAssets().then(() => { renderAssets(); draw(state.playT); });
}

export function rebuildTimeline() {
  state.lines = linesOf(host.pack, state.flow.nudges);
  invalidateMix();
  updateRangeUi();
}
