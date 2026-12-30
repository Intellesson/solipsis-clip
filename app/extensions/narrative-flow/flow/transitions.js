// transitions.js - how one storyboard shot hands over to the next. Each is a
// reveal: the incoming shot is painted through a clip path (sometimes plus
// alpha) that grows to the frame. Irregular shapes use a seeded generator so
// editor and render match, and at p = 1 every shape covers the whole frame.

import { parseUniforms, shaderSource, SHIPPED_MATTES, MATTE_PATTERNS, rgbToHex } from './gltransition.js';

const clamp01 = (p) => (p < 0 ? 0 : p > 1 ? 1 : p);
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);

const dur = (d) => ({ name: 'duration', label: 'Duration (s)', type: 'number',
  default: d, min: 0.1, max: 6, step: 0.1 });
const seed = () => ({ name: 'seed', label: 'Seed', type: 'number',
  default: 7, min: 1, max: 9999, step: 1,
  help: 'Changes the pattern. The same seed always gives the same shapes, in the editor and in the render.' });
const dirTo = (d = 'left') => ({ name: 'direction', label: 'From', type: 'select',
  options: ['left', 'right', 'top', 'bottom'], default: d });

// Panel groups. Drawn are the clip-path reveals here; the last three are GL
// transitions (gltransition.js).
export const TRANSITION_GROUPS = [
  { key: 'basic', label: 'Basic' },
  { key: 'drawn', label: 'Drawn' },
  { key: 'matte', label: 'Ink & paint' },
  { key: 'film', label: 'Film & light' },
  { key: 'motion', label: 'Motion & shape' },
];

// A GL transition's params are read from its shader's uniforms, so the panel
// and the file cannot disagree. vec2/vec4 keep their defaults.
const UNIFORM_LABELS = {
  l_threshold: 'Luminance threshold', n_noise_pixels: 'Noise pixels', static_luminosity: 'Static brightness',
  colorSeparation: 'Colour separation', horizontalHexagons: 'Hexagons across', dripScale: 'Drip scale',
  edge_thickness: 'Edge thickness', edge_brightness: 'Edge brightness', shadow_height: 'Shadow height',
  blurSize: 'Blur size', Seed: 'Seed', seed: 'Seed', color: 'Colour', edgeColor: 'Edge colour',
  edgeWidth: 'Edge width', edgeStrength: 'Edge strength', fadeEdge: 'Edge fade',
};
const humanise = (name) => UNIFORM_LABELS[name]
  || name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

function uniformParams(shader) {
  const out = [];
  for (const u of parseUniforms(shaderSource(shader) || '')) {
    if (u.default == null) continue;
    const label = humanise(u.name);
    if (u.type === 'float') {
      const mag = Math.abs(u.default);
      out.push({ name: u.name, label, type: 'number', default: u.default,
        step: mag >= 10 ? 1 : mag >= 1 ? 0.1 : 0.01 });
    } else if (u.type === 'int') {
      out.push({ name: u.name, label, type: 'number', default: u.default, step: 1 });
    } else if (u.type === 'bool') {
      out.push({ name: u.name, label, type: 'boolean', default: !!u.default });
    } else if (u.type === 'vec3' && Array.isArray(u.default)) {
      out.push({ name: u.name, label, type: 'color', default: rgbToHex(u.default) });
    }
  }
  return out;
}

const gl = (key, shader, label, group, d, note) => ({ key, label, group, gl: shader, note,
  params: [dur(d), ...uniformParams(shader)] });

// A matte transition stamps a brush shape repeatedly. Shape, pattern and
// density are baked into the matte texture, not passed to the shader.
const matteEntry = (m) => ({
  key: `matte:${m.key}`, label: m.label, group: 'matte', gl: 'matte',
  note: 'The shape is a brush head: it is stamped again and again - flung, hatched along a pencil path, or run down in drips - and the next picture builds up mark by mark. Any picture in the asset panel can be the brush.',
  params: [dur(1.4),
    { name: 'matte', label: 'Brush shape', type: 'matte', default: m.key },
    { name: 'pattern', label: 'Brush motion', type: 'select',
      options: MATTE_PATTERNS.map((p) => p.key), labels: MATTE_PATTERNS.map((p) => p.label),
      default: m.pattern || 'random',
      help: 'Where the next mark goes. Flung throws them all over; the pencil path hatches back and forth down the page; drips run top to bottom; the sweep is a broad brush going across.' },
    { name: 'density', label: 'Marks', type: 'number', default: m.density || 16, min: 2, max: 60, step: 1,
      help: 'How many marks the brush makes. Fewer and bigger reads as bold strokes; more and smaller as fine work.' },
    { name: 'seed', label: 'Seed', type: 'number', default: 7, min: 1, max: 9999, step: 1,
      help: 'Changes where the marks land. The same seed always gives the same pattern, in the editor and in the render.' },
    ...uniformParams('matte')],
});

export const TRANSITIONS = [
  { key: 'none', label: 'Cut', group: 'basic', params: [] },
  // Keyed `dissolve` because flows were saved with it; it is a fade.
  { key: 'dissolve', label: 'Fade', group: 'basic', params: [dur(0.6)] },
  { key: 'wipe', label: 'Wipe', group: 'basic', params: [dur(0.6), dirTo('left')] },
  { key: 'iris', label: 'Iris', group: 'basic', params: [dur(0.7),
    { name: 'from', label: 'From', type: 'select',
      options: ['centre', 'top left', 'top right', 'bottom left', 'bottom right'],
      default: 'centre' }] },
  { key: 'slide', label: 'Slide over', group: 'basic', params: [dur(0.6), dirTo('left')] },
  { key: 'bars', label: 'Bars', group: 'basic', params: [dur(0.7),
    { name: 'count', label: 'Bars', type: 'number', default: 8, min: 2, max: 40, step: 1 },
    { name: 'vertical', label: 'Vertical bars', type: 'boolean', default: true }] },
  { key: 'spatter', label: 'Spatter', group: 'drawn', params: [dur(0.9),
    { name: 'blobs', label: 'Splats', type: 'number', default: 26, min: 4, max: 200, step: 1 },
    { name: 'ragged', label: 'Raggedness', type: 'number', default: 0.45, min: 0, max: 1, step: 0.05 },
    seed()] },
  { key: 'sketch', label: 'Sketch reveal', group: 'drawn', params: [dur(1),
    { name: 'strokes', label: 'Strokes', type: 'number', default: 48, min: 8, max: 200, step: 2 },
    { name: 'angle', label: 'Angle (deg)', type: 'number', default: -35, min: -90, max: 90, step: 5 },
    { name: 'ragged', label: 'Raggedness', type: 'number', default: 0.5, min: 0, max: 1, step: 0.05,
      help: 'How uneven the drawn edge is. Zero is a ruler; one is a hurried hand.' },
    seed()] },

  // Ink & paint: one shader, one brush each (sources in mattes/SOURCES.md).
  ...SHIPPED_MATTES.map(matteEntry),
  matteEntry({ key: '', label: 'Your own brush' }),

  // Film & light, from gl-transitions.
  gl('gl:FilmBurn', 'FilmBurn', 'Film burn', 'film', 1.2, 'Light leaks, flicker and a jolt, like a reel running out.'),
  gl('gl:luminance_melt', 'luminance_melt', 'Luminance melt', 'film', 1.2, 'The picture melts away by brightness - the dark or the light parts run first.'),
  gl('gl:StaticFade', 'StaticFade', 'Static fade', 'film', 1.0),
  gl('gl:TVStatic', 'TVStatic', 'TV static', 'film', 0.8),
  gl('gl:fadegrayscale', 'fadegrayscale', 'Fade through grey', 'film', 1.0),
  gl('gl:colorphase', 'colorphase', 'Colour phase', 'film', 1.0),
  gl('gl:burn', 'burn', 'Colour burn', 'film', 0.9, 'A fade through a wash of colour.'),
  gl('gl:EdgeTransition', 'EdgeTransition', 'Edge glow', 'film', 1.0, 'The edges of the pictures light up as one becomes the other.'),
  gl('gl:DefocusBlur', 'DefocusBlur', 'Defocus', 'film', 1.0),
  gl('gl:LinearBlur', 'LinearBlur', 'Motion blur', 'film', 0.8),
  gl('gl:CrossZoom', 'CrossZoom', 'Cross zoom', 'film', 1.0),
  gl('gl:undulatingBurnOut', 'undulatingBurnOut', 'Burn out (wave)', 'film', 1.2),

  // Motion & shape, from gl-transitions.
  gl('gl:WaterDrop', 'WaterDrop', 'Water drop', 'motion', 1.0),
  gl('gl:ripple', 'ripple', 'Ripple', 'motion', 1.0),
  gl('gl:morph', 'morph', 'Morph', 'motion', 1.0),
  gl('gl:Dreamy', 'Dreamy', 'Dreamy', 'motion', 1.2),
  gl('gl:directionalwarp', 'directionalwarp', 'Directional warp', 'motion', 0.9),
  gl('gl:Swirl', 'Swirl', 'Swirl', 'motion', 1.2),
  gl('gl:Bounce', 'Bounce', 'Bounce', 'motion', 1.0),
  gl('gl:BookFlip', 'BookFlip', 'Book flip', 'motion', 1.0),
  gl('gl:InvertedPageCurl', 'InvertedPageCurl', 'Page curl', 'motion', 1.2),
  gl('gl:pinwheel', 'pinwheel', 'Pinwheel', 'motion', 0.9),
  gl('gl:windowblinds', 'windowblinds', 'Blinds', 'motion', 0.8),
  gl('gl:DoomScreenTransition', 'DoomScreenTransition', 'Screen melt', 'motion', 1.2),
  gl('gl:GlitchMemories', 'GlitchMemories', 'Glitch', 'motion', 0.9),
  gl('gl:Mosaic', 'Mosaic', 'Mosaic', 'motion', 1.2),
  gl('gl:hexagonalize', 'hexagonalize', 'Hexagons', 'motion', 1.0),
  gl('gl:kaleidoscope', 'kaleidoscope', 'Kaleidoscope', 'motion', 1.2),
  gl('gl:ZoomInCircles', 'ZoomInCircles', 'Zoom in circles', 'motion', 1.0),
  gl('gl:flyeye', 'flyeye', 'Fly eye', 'motion', 1.0),
  gl('gl:ButterflyWaveScrawler', 'ButterflyWaveScrawler', 'Butterfly wave', 'motion', 1.2),
  gl('gl:perlin', 'perlin', 'Noise dissolve', 'motion', 1.0),
  gl('gl:crosshatch', 'crosshatch', 'Crosshatch', 'motion', 1.0),
];

export function transitionSpec(key) {
  return TRANSITIONS.find((x) => x.key === key) || TRANSITIONS[0];
}

export function transitionsInGroup(group) {
  return TRANSITIONS.filter((x) => (x.group || 'basic') === group);
}

export const isGlTransition = (cfg) => !!(cfg && cfg.type && transitionSpec(cfg.type).gl);

// When a GL transition cannot run (no WebGL, matte not loaded) the shot fades in.
export const fallbackAlpha = (p) => easeInOut(clamp01(p));

export function defaultTransition(type) {
  const spec = transitionSpec(type);
  const cfg = { type: spec.key };
  for (const p of spec.params) cfg[p.name] = p.default;
  return cfg;
}

export function transitionDuration(cfg) {
  if (!cfg || !cfg.type || cfg.type === 'none') return 0;
  return Math.max(0.05, cfg.duration || 0.6);
}

// xorshift32: repeatable and unclumped enough.
function rng(s) {
  let x = (Math.floor(s) || 1) >>> 0;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

// A circle with a wobbled radius, fixed per blob so it grows without writhing.
function blobPath(ctx, cx, cy, r, ragged, rand) {
  const pts = 12;
  const wob = [];
  for (let i = 0; i < pts; i += 1) wob.push(1 + (rand() - 0.5) * 2 * ragged);
  ctx.moveTo(cx + r * wob[0], cy);
  for (let i = 1; i <= pts; i += 1) {
    const a = (i / pts) * Math.PI * 2;
    ctx.lineTo(cx + Math.cos(a) * r * wob[i % pts], cy + Math.sin(a) * r * wob[i % pts]);
  }
  ctx.closePath();
}

// Install the incoming shot's reveal on `ctx` (saved by the caller); `r` is the
// frame being revealed into. Returns true if a clip was installed.
export function applyTransition(ctx, cfg, r, p01) {
  const p = clamp01(p01);
  const type = (cfg && cfg.type) || 'none';
  if (type === 'none' || p >= 1) return false;
  const { draw } = transitionSpec(type);
  if (draw) return !!draw(ctx, cfg, r, p);

  if (type === 'dissolve') {
    ctx.globalAlpha *= easeInOut(p);
    return false;
  }

  if (type === 'wipe') {
    const e = easeInOut(p);
    const d = cfg.direction || 'left';
    ctx.beginPath();
    if (d === 'left') ctx.rect(r.x, r.y, r.w * e, r.h);
    else if (d === 'right') ctx.rect(r.x + r.w * (1 - e), r.y, r.w * e, r.h);
    else if (d === 'top') ctx.rect(r.x, r.y, r.w, r.h * e);
    else ctx.rect(r.x, r.y + r.h * (1 - e), r.w, r.h * e);
    ctx.clip();
    return true;
  }

  if (type === 'slide') {
    const e = easeOut(p);
    const d = cfg.direction || 'left';
    const dx = d === 'left' ? -r.w * (1 - e) : d === 'right' ? r.w * (1 - e) : 0;
    const dy = d === 'top' ? -r.h * (1 - e) : d === 'bottom' ? r.h * (1 - e) : 0;
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.translate(dx, dy);
    return true;
  }

  if (type === 'iris') {
    const from = cfg.from || 'centre';
    const cx = from.includes('left') ? r.x : from.includes('right') ? r.x + r.w : r.x + r.w / 2;
    const cy = from.includes('top') ? r.y : from.includes('bottom') ? r.y + r.h : r.y + r.h / 2;
      // Reaches the furthest corner, so p = 1 covers the frame.
    const far = Math.max(
      Math.hypot(cx - r.x, cy - r.y), Math.hypot(cx - r.x - r.w, cy - r.y),
      Math.hypot(cx - r.x, cy - r.y - r.h), Math.hypot(cx - r.x - r.w, cy - r.y - r.h));
    ctx.beginPath();
    ctx.arc(cx, cy, far * easeInOut(p), 0, Math.PI * 2);
    ctx.clip();
    return true;
  }

  if (type === 'bars') {
    const n = Math.max(2, Math.round(cfg.count || 8));
    const vertical = cfg.vertical !== false;
    const e = easeInOut(p);
    const band = (vertical ? r.w : r.h) / n;
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      // Alternate bars grow from opposite ends.
      const grow = band * e;
      if (vertical) {
        const x0 = r.x + i * band + (i % 2 ? band - grow : 0);
        ctx.rect(x0, r.y, grow, r.h);
      } else {
        const y0 = r.y + i * band + (i % 2 ? band - grow : 0);
        ctx.rect(r.x, y0, r.w, grow);
      }
    }
    ctx.clip();
    return true;
  }

  if (type === 'spatter') {
    const n = Math.max(4, Math.round(cfg.blobs || 26));
    const ragged = cfg.ragged == null ? 0.45 : cfg.ragged;
    const rand = rng(cfg.seed || 7);
    // A jittered grid, not free random points: free points clump and leave a
    // bald patch that closes with a snap at the end.
    const cols = Math.max(1, Math.round(Math.sqrt(n * (r.w / Math.max(1, r.h)))));
    const rows = Math.max(1, Math.ceil(n / cols));
    const cw = r.w / cols;
    const ch = r.h / rows;
    // Neighbours overlap at full size, so the union is the frame at p = 1.
    const rMax = Math.hypot(cw, ch) * 0.9;
    ctx.beginPath();
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const jx = (rand() - 0.5) * cw * 0.7;
        const jy = (rand() - 0.5) * ch * 0.7;
        const start = rand() * 0.55;              // its own moment to land
        const local = clamp01((p - start) / Math.max(0.05, 1 - start));
        if (local <= 0) { for (let k = 0; k < 12; k += 1) rand(); continue; }
        blobPath(ctx, r.x + (col + 0.5) * cw + jx, r.y + (row + 0.5) * ch + jy,
          rMax * easeOut(local), ragged, rand);
      }
    }
    ctx.clip();
    return true;
  }

  if (type === 'sketch') {
    // Strokes sweep: each starts a little after the last and is fast, so one
    // frontier travels; the stagger still lets the last finish by p = 1.
    const n = Math.max(8, Math.round(cfg.strokes || 48));
    const ragged = cfg.ragged == null ? 0.5 : cfg.ragged;
    const rand = rng(cfg.seed || 7);
    const a = ((cfg.angle == null ? -35 : cfg.angle) * Math.PI) / 180;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    // Covers the box at any angle.
    const span = Math.hypot(r.w, r.h);
    const band = span / n;
    const STROKE_T = 0.28;                 // of the whole transition, per stroke
    const spread = 1 - STROKE_T;           // room left for the stagger
    // Rotated by hand, not ctx.rotate: the clip must be installed in the
    // caller's transform, and restoring a rotation would discard it.
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const put = (x, y) => [cx + x * cos - y * sin, cy + x * sin + y * cos];
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const jitter = rand() * 0.1 * ragged;
      const start = clamp01((i / n) * 0.9 + jitter) * spread;
      const local = clamp01((p - start) / STROKE_T);
      if (local <= 0) { rand(); rand(); continue; }
      // Uneven overshoot gives a ragged edge and a full span when done.
      const len = span * easeOut(local) * (1 + 0.08 * ragged * rand());
      const thick = band * (1.08 + 0.2 * ragged * rand());
      const y0 = -span / 2 + i * band - (thick - band) / 2;
      const x0 = -span / 2;
      // Tapered head only while drawing, or a hairline of the old shot remains.
      const head = local < 1 ? thick * 0.3 : thick;
      const mid = Math.max(0, len - band * 1.5);
      const quad = [
        put(x0, y0), put(x0 + mid, y0),
        put(x0 + len, y0 + (thick - head) / 2),
        put(x0 + len, y0 + (thick + head) / 2),
        put(x0 + mid, y0 + thick), put(x0, y0 + thick),
      ];
      ctx.moveTo(quad[0][0], quad[0][1]);
      for (let k = 1; k < quad.length; k += 1) ctx.lineTo(quad[k][0], quad[k][1]);
      ctx.closePath();
    }
    ctx.clip();
    return true;
  }

  return false;
}
