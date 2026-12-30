// A clip's own pictures, small and grey, one frame after another, for what
// follows things in them (Tracking, Face Blur, Cut Out).

import { ed } from '/js/editor.js';
import { newProject, newTrack, endOf } from '/js/model.js';
import { frameCanvas, sizeOf } from '/js/render.js';
import { Pictures } from '/js/media.js';
import { frameTicks, snapFrame } from '/js/time.js';
import { greyOf } from './flow.js';

// The clip alone in a project its own size, untouched by its settings and effects.
function alone(clip) {
  const p = ed.project, size = sizeOf(p, clip, 0).map(Math.round), t = newTrack('t', 'picture', ''), c = { ...clip, x: 0, y: 0, scaleX: 100, scaleY: 100, rotation: 0, anchorX: 0, anchorY: 0, opacity: 100, blend: 'normal', effects: [], masks: [], fadeIn: 0, fadeOut: 0 };
  for (const k of ['parent', 'matte', 'motionBlur', 'transIn', 'transOut']) delete c[k];
  t.clips = [c]; return { ...newProject(), size, rate: p.rate, media: p.media, background: '#000000', tracks: [t] };
}
// The times of the clip's frames, from its start, between a and b.
export function framesOf(clip, a = 0, b = clip.length) { const out = [], f = frameTicks(ed.project.rate); for (let n = Math.ceil((clip.at + a) / f - 1e-6); ; n++) { const t = Math.round(n * f) - clip.at; if (t >= b || t >= endOf(clip) - clip.at) break; if (t >= 0) out.push(t); } return out; }
// reader(clip, side): { size, w, h, scale, at(t) -> { ctx, grey() }, close() }; side is the longest side it is read at.
export function reader(clip, side = 640) {
  const p = alone(clip), [W, H] = p.size, scale = Math.min(1, side / Math.max(W, H)), w = Math.round(W * scale), h = Math.round(H * scale), pictures = new Pictures(2), c = new OffscreenCanvas(w, h), ctx = c.getContext('2d', { willReadFrequently: true });
  return { size: [W, H], w, h, scale, canvas: c, async at(t) { const f = await frameCanvas(p, clip.at + t, pictures, { scale }); ctx.drawImage(f, 0, 0, w, h); return { ctx, grey: () => greyOf(ctx.getImageData(0, 0, w, h).data, w, h) }; }, close: () => pictures.close() };
}
export const nowIn = (clip) => Math.max(0, Math.min(clip.length - 1, snapFrame(ed.t, ed.project.rate) - clip.at));
