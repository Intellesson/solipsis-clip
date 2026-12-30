// canvassizes.js - render shapes, named by shape rather than platform. Every
// size is even in both axes: H.264 4:2:0 cannot encode odd dimensions.

export const CANVAS_SIZES = [
  { key: 'landscape_16_9', label: 'Landscape 16:9', w: 1920, h: 1080,
    note: 'The standard wide video.' },
  { key: 'portrait_9_16', label: 'Portrait 9:16', w: 1080, h: 1920,
    note: 'Full-height phone video.' },
  { key: 'square_1_1', label: 'Square 1:1', w: 1080, h: 1080,
    note: 'Feed-friendly, crops the least.' },
  { key: 'portrait_4_5', label: 'Portrait 4:5', w: 1080, h: 1350,
    note: 'Tall, but not full height.' },
  { key: 'landscape_4_3', label: 'Landscape 4:3', w: 1440, h: 1080,
    note: 'Classic television shape.' },
  { key: 'ultrawide_21_9', label: 'Ultrawide 21:9', w: 2560, h: 1080,
    note: 'Cinematic letterbox.' },
];

export const DEFAULT_SIZE = 'landscape_16_9';

export function sizeByKey(key) {
  return CANVAS_SIZES.find((s) => s.key === key) || null;
}

// A 'custom' key falls through to the flow's own width/height, snapped even.
export function canvasDims(flow) {
  const preset = sizeByKey(flow && flow.sizeKey);
  const w = preset ? preset.w : Math.round((flow && flow.width) || 1920);
  const h = preset ? preset.h : Math.round((flow && flow.height) || 1080);
  return { w: Math.max(2, w - (w % 2)), h: Math.max(2, h - (h % 2)) };
}

// Type sizes are authored against this height.
export const REFERENCE_H = 1080;
