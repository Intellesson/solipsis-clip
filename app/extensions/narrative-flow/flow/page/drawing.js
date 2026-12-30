// Drawing the picture.

import { canvasDims } from '../canvassizes.js';
import { drawFrame } from '../engine.js';
import { assets } from './assets.js';
import { drawBoxGuide, syncBoxFields, syncIndependent } from './boxes.js';
import { syncSelectionToClock } from './card-panel.js';
import { linesForRange, totalDur, vt } from './clock.js';
import { fmtTime } from './helpers.js';
import { ctx2d } from './loading.js';
import { positionPlayhead } from './range.js';
import { drawElementGuide, drawMissingAssets, drawOffFrameOutlines } from './stage-guides.js';
import { viewK, viewPad, worldPerScreenPx } from './stage.js';
import { els, state } from './state.js';
import { syncTurnIndependent } from './turns.js';

export function draw(t) {
  if (!ctx2d) return;
  const dim = canvasDims(state.flow);
  const pad = viewPad();
  const k = viewK();
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  if (pad > 0) {
    ctx2d.fillStyle = '#141418';
    ctx2d.fillRect(0, 0, dim.w, dim.h);
  } else {
    ctx2d.clearRect(0, 0, dim.w, dim.h);
  }
  ctx2d.setTransform(k, 0, 0, k, pad * dim.w * k, pad * dim.h * k);
  // Content is clipped to the frame; the guides below are drawn outside the clip.
  ctx2d.save();
  ctx2d.beginPath();
  ctx2d.rect(0, 0, dim.w, dim.h);
  ctx2d.clip();
  // The painter runs on video time (the intro from 0); the editor on the main clock.
  drawFrame(ctx2d, { ...state.flow, __totalSec: totalDur() }, linesForRange(), vt(t), assets);
  ctx2d.restore();
  drawMissingAssets();
  if (pad > 0) drawOffFrameOutlines(dim);
  if (state.showBox) drawBoxGuide();
  drawElementGuide();
  syncIndependent();
  if (state.showBox) syncBoxFields();
  syncTurnIndependent();
  syncSelectionToClock();
  if (pad > 0) {
    ctx2d.save();
    ctx2d.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx2d.lineWidth = worldPerScreenPx();
    ctx2d.strokeRect(0, 0, dim.w, dim.h);
    ctx2d.restore();
  }
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  els.time.textContent = fmtTime(vt(t));
  els.time2.textContent = fmtTime(vt(t));
  els.dur.textContent = fmtTime(totalDur());
  positionPlayhead(t + state.flow.range.start);
}
