// Guides drawn over the picture.

import { canvasDims } from '../canvassizes.js';
import { elementRect, isAnimation, pivotPoint, speakingSpans } from '../elements.js';
import { assets } from './assets.js';
import { linesForRange, upNow } from './clock.js';
import { elementLabel, selectedElement } from './elements.js';
import { ctx2d } from './loading.js';
import { charName } from './properties.js';
import { EL_HANDLE } from './stage-elements.js';
import { worldPerScreenPx } from './stage.js';
import { state } from './state.js';

// Placeholder for a missing picture, editor only (a render omits it), so a lost
// asset is not mistaken for an element not yet on screen.
export function drawMissingAssets() {
  if (!ctx2d) return;
  const d = canvasDims(state.flow);
  const spans = speakingSpans(linesForRange());
  for (const el of (state.flow.elements || [])) {
    if (el.kind !== 'image' && !isAnimation(el)) continue;
    if (!el.asset || assets[el.asset]) continue;
    if (!upNow(el, spans)) continue;
    const r = elementRect(el);
    ctx2d.save();
    ctx2d.setLineDash([8, 6]);
    ctx2d.lineWidth = Math.max(2, d.w / 700);
    ctx2d.strokeStyle = 'rgba(224, 161, 63, 0.85)';
    ctx2d.fillStyle = 'rgba(224, 161, 63, 0.08)';
    ctx2d.fillRect(r.x, r.y, r.w, r.h);
    ctx2d.strokeRect(r.x, r.y, r.w, r.h);
    ctx2d.setLineDash([]);
    ctx2d.beginPath();
    ctx2d.moveTo(r.x, r.y); ctx2d.lineTo(r.x + r.w, r.y + r.h);
    ctx2d.moveTo(r.x + r.w, r.y); ctx2d.lineTo(r.x, r.y + r.h);
    ctx2d.stroke();
    const fs = Math.max(12, Math.round(d.h / 40));
    ctx2d.font = `600 ${fs}px "Segoe UI", system-ui, sans-serif`;
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillStyle = 'rgba(224, 161, 63, 0.95)';
    ctx2d.fillText('Missing image', r.x + r.w / 2, r.y + r.h / 2);
    ctx2d.restore();
  }
}

// Ghost outlines, while zoomed out, for elements reaching outside the frame. The
// selected element is drawn by drawElementGuide.
export function drawOffFrameOutlines(dim) {
  const spans = speakingSpans(linesForRange());
  const px = worldPerScreenPx();
  ctx2d.save();
  ctx2d.setLineDash([6 * px, 5 * px]);
  ctx2d.lineWidth = Math.max(1, px);
  ctx2d.font = `600 ${Math.round(11 * px)}px "Segoe UI", system-ui, sans-serif`;
  ctx2d.textAlign = 'left';
  ctx2d.textBaseline = 'bottom';
  for (const el of (state.flow.elements || [])) {
    if (state.selection.kind === 'element' && state.selection.id === el.id) continue;
    const r = elementRect(el);
    const outside = r.x < 0 || r.y < 0 || r.x + r.w > dim.w || r.y + r.h > dim.h;
    if (!outside) continue;
    if (!upNow(el, spans)) continue;
    const tone = el.locked ? '120, 130, 150' : '91, 191, 122';
    ctx2d.strokeStyle = `rgba(${tone}, 0.55)`;
    ctx2d.strokeRect(r.x, r.y, r.w, r.h);
    ctx2d.fillStyle = `rgba(${tone}, 0.85)`;
    ctx2d.fillText(elementLabel(el), r.x + 3 * px, r.y - 3 * px);
  }
  ctx2d.restore();
}

export function drawElementGuide() {
  const el = selectedElement();
  if (!el || !ctx2d) return;
  const d = canvasDims(state.flow);
  const r = elementRect(el);
  const onNow = upNow(el);
  const tone = el.locked ? '120, 130, 150' : '91, 191, 122';
  ctx2d.save();
  ctx2d.setLineDash(onNow ? [] : [6, 5]);
  ctx2d.lineWidth = 2;
  ctx2d.strokeStyle = `rgba(${tone}, ${onNow ? 0.95 : 0.5})`;
  ctx2d.strokeRect(r.x, r.y, r.w, r.h);
  ctx2d.setLineDash([]);
  const h = EL_HANDLE * worldPerScreenPx();
  // No handles on a locked element: a grip you cannot grab is worse than none.
  if (!el.locked) {
    ctx2d.fillStyle = `rgba(${tone}, 0.95)`;
    for (const [hx, hy] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) {
      ctx2d.fillRect(hx - h / 2, hy - h / 2, h, h);
    }
  }
  if (el.locked) {
    ctx2d.font = `600 ${Math.max(12, Math.round(d.h / 48))}px "Segoe UI", system-ui, sans-serif`;
    ctx2d.textAlign = 'left';
    ctx2d.textBaseline = 'bottom';
    ctx2d.fillStyle = `rgba(${tone}, 0.95)`;
    ctx2d.fillText('locked - clicks pass through it', r.x + 4, Math.max(d.h / 40, r.y - 4));
    ctx2d.restore();
    return;
  }
  const [pvx, pvy] = pivotPoint(el);
  const pr = h * 0.8;
  ctx2d.strokeStyle = 'rgba(224, 161, 63, 0.95)';
  ctx2d.lineWidth = Math.max(1.5, h / 6);
  ctx2d.beginPath();
  ctx2d.arc(pvx, pvy, pr, 0, Math.PI * 2);
  ctx2d.stroke();
  ctx2d.beginPath();
  ctx2d.moveTo(pvx - pr * 1.8, pvy); ctx2d.lineTo(pvx + pr * 1.8, pvy);
  ctx2d.moveTo(pvx, pvy - pr * 1.8); ctx2d.lineTo(pvx, pvy + pr * 1.8);
  ctx2d.stroke();

  // Say when the edited element is not on screen, or an empty outline looks broken.
  const note = !onNow
    ? (isAnimation(el) && el.role === 'character'
      ? `${charName(el.character)} is not speaking at this moment`
      : 'not on screen at this moment')
    : (isAnimation(el) && !el.asset ? 'empty - drop an asset in here' : '');
  if (note) {
    ctx2d.font = `600 ${Math.max(12, Math.round(d.h / 48))}px "Segoe UI", system-ui, sans-serif`;
    ctx2d.textAlign = 'left';
    ctx2d.textBaseline = 'top';
    ctx2d.fillText(note, r.x + 4, r.y + r.h + 6);
  }
  ctx2d.restore();
}
