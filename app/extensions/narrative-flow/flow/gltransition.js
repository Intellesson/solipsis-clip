/*
 * gltransition.js - per-pixel shot transitions in WebGL. Shaders come from
 * gl-transitions (https://gl-transitions.com, MIT), vendored in
 * studio/vendor/gl-transitions; parameter defaults are read from their uniform
 * comments. With no WebGL `renderGlTransition` returns false and the shot fades in.
 */

import { GL_SOURCES } from '../vendor/gl-transitions/index.js';

const TAU = Math.PI * 2;

/*
 * Matte transitions stamp a brush head repeatedly, each stamp with its own
 * position, rotation, size and landing time; the time map keeps, per pixel,
 * the first stamp to cover it. `pattern` says where the next stamp goes:
 *   random  a jittered grid landing in shuffled order (splats)
 *   pencil  hatching back and forth, the mark turned along the stroke
 *   drip    columns running down, each starting at its own moment
 *   sweep   broad strokes back and forth
 */
export const SHIPPED_MATTES = [
  { key: 'ink-splat', label: 'Ink splat', file: 'ink-splat.svg', pattern: 'random', density: 16 },
  { key: 'fine-splatter', label: 'Fine splatter', file: 'fine-splatter.svg', pattern: 'random', density: 30 },
  { key: 'pencil-mark', label: 'Pencil sketch', file: 'pencil-mark.svg', pattern: 'pencil', density: 16 },
  { key: 'brush-stroke', label: 'Brush stroke', file: 'brush-stroke.svg', pattern: 'sweep', density: 7 },
  { key: 'paint-drip', label: 'Paint drip', file: 'paint-drip.svg', pattern: 'drip', density: 13 },
  { key: 'paint-smear', label: 'Paint smear', file: 'paint-smear.svg', pattern: 'sweep', density: 5 },
];

export const MATTE_PATTERNS = [
  { key: 'random', label: 'Flung (random)' },
  { key: 'pencil', label: 'Pencil path (hatching)' },
  { key: 'drip', label: 'Dripping down' },
  { key: 'sweep', label: 'Brush sweep' },
];

// The asset-map key a matte's time map lives under. The plan is part of the
// key because the stamping is baked into the texture.
export const matteKey = (name, pattern, density, seed) =>
  `matte:${name}|${pattern}|${density}|${seed}`;

// A config's plan with gaps filled from the brush it names. The painter and the
// builder both use this, so they always agree on the key.
export function matteSettings(cfg) {
  const name = (cfg && cfg.matte) || '';
  const ship = SHIPPED_MATTES.find((m) => m.key === name);
  return {
    name,
    pattern: (cfg && cfg.pattern) || (ship && ship.pattern) || 'random',
    density: Math.max(2, Math.round((cfg && cfg.density) || (ship && ship.density) || 16)),
    seed: Math.round((cfg && cfg.seed) || 7),
  };
}

export function matteRef(cfg) {
  const s = matteSettings(cfg);
  return matteKey(s.name, s.pattern, s.density, s.seed);
}

// A gradient wipe in the gl-transitions dialect: the picture shows where the
// matte's time is below `progress`, with an `edgeColor` band at the threshold
// and domain-warped noise (`ragged`, `flow`) roughening the frontier.
export const MATTE_SHADER = `// Narrative Studio - matte reveal (gradient wipe with a living edge)
uniform sampler2D luma;
uniform float softness; // = 0.02
uniform float ragged; // = 0.05
uniform float flow; // = 0.6
uniform bool invert; // = false
uniform vec3 edgeColor; // = vec3(0.06, 0.03, 0.02)
uniform float edgeWidth; // = 0.04
uniform float edgeStrength; // = 0.6

float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}

vec4 transition(vec2 uv) {
  float m = texture2D(luma, uv).r;
  if (invert) m = 1.0 - m;
  // Fingers and tendrils: warp the noise field by a slower copy of itself,
  // and let both drift with progress so the edge keeps moving.
  vec2 q = uv * vec2(ratio, 1.0) * 5.0;
  vec2 drift = vec2(progress * flow * 0.9, -progress * flow * 0.5);
  vec2 warp = vec2(fbm(q * 0.5 + drift), fbm(q * 0.5 + drift + vec2(5.2, 1.3))) - 0.5;
  float nz = fbm(q + warp * 2.5 + drift) - 0.5;
  m += nz * ragged;
  float reach = softness + edgeWidth + ragged * 0.5;
  float p = mix(-reach, 1.0 + reach, progress);
  float shown = 1.0 - smoothstep(p - softness, p + softness, m);
  float band = (1.0 - smoothstep(0.0, edgeWidth, abs(m - p))) * edgeStrength * sin(progress * 3.14159265);
  vec4 c = mix(getFromColor(uv), getToColor(uv), shown);
  return mix(c, vec4(edgeColor, c.a), band);
}
`;

export function shaderSource(name) {
  if (name === 'matte') return MATTE_SHADER;
  return GL_SOURCES[name] || null;
}


const parseVec = (txt) => {
  const m = /^vec([234])\s*\((.*)\)$/.exec(txt.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const parts = m[2].split(',').map((s) => Number(s.trim()));
  if (parts.some((v) => Number.isNaN(v))) return null;
  return parts.length === 1 ? Array(n).fill(parts[0]) : parts.slice(0, n);
};

function parseDefault(type, txt) {
  if (txt == null) return null;
  const t = txt.trim().replace(/;.*$/, '').trim();
  if (type === 'bool') return t === 'true' || t === '1';
  if (type === 'float' || type === 'int') {
    const v = Number(t);
    return Number.isNaN(v) ? null : v;
  }
  if (type.startsWith('vec')) return parseVec(t);
  return null;
}

/*
 * Every uniform a shader declares, with the default from either comment style:
 *   uniform float speed; // = 30
 *   uniform vec3 color /* = vec3(0.9, 0.4, 0.2) *\/;
 */
export function parseUniforms(src) {
  const out = [];
  const re = /uniform\s+(float|int|bool|vec2|vec3|vec4|sampler2D)\s+(\w+)\s*(?:\/\*\s*=\s*([^*]+?)\s*\*\/)?\s*;[ \t]*(?:\/\/\s*=\s*([^\n]*))?/g;
  let m;
  while ((m = re.exec(src))) {
    const type = m[1];
    out.push({ name: m[2], type, default: parseDefault(type, m[3] != null ? m[3] : m[4]) });
  }
  return out;
}

export function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return [0, 0, 0];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
export const rgbToHex = (v) => `#${v.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join('')}`;


// A picture with no transparency is its own time map, dark first.
export const lumaTimeMap = (ink) => ink.map((v) => 1 - v);

// Same seeded generator as transitions.js.
function rng(s) {
  let x = (Math.floor(s) || 1) >>> 0;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

// The share of the transition the brush works; fillUncovered closes the rest.
const BRUSH_SPAN = 0.9;
const MAX_STAMPS = 2400;

// Where every stamp goes and when it lands; pure geometry. `cover` is the
// radius the head reliably fills, and all stamp sizes are expressed in it.
export function planStamps(pattern, w, h, opts = {}) {
  const rand = rng(opts.seed || 7);
  const shape = opts.shape || { w: 1, h: 1 };
  const cover = 0.35 * Math.min(shape.w, shape.h);
  const density = Math.max(2, Math.round(opts.density || 16));
  const stamps = [];
  const push = (x, y, scale, rot, t) => {
    if (stamps.length < MAX_STAMPS) stamps.push({ x, y, scale, rot, t, r: cover * scale });
  };

  if (pattern === 'drip') {
    // Columns with their own start and pace, overlapping by half a column.
    const cols = density;
    const cw = w / cols;
    for (let c = 0; c < cols; c += 1) {
      const scale = (cw * 0.78) / cover;
      const r = cover * scale;
      const x = (c + 0.5) * cw + (rand() - 0.5) * cw * 0.3;
      const from = -r; const to = h + r;
      const steps = Math.max(2, Math.ceil((to - from) / (r * 0.45)));
      const t0 = rand() * 0.3;
      for (let k = 0; k <= steps; k += 1) {
        push(x, from + ((to - from) * k) / steps, scale,
          (rand() - 0.5) * 0.25, t0 + ((BRUSH_SPAN - t0) * k) / steps);
      }
    }
  } else if (pattern === 'pencil' || pattern === 'sweep') {
    // Rows back and forth; time climbs along the path, so one frontier travels.
    const angle = ((pattern === 'pencil' ? (opts.angle == null ? -35 : opts.angle) : 0) * Math.PI) / 180;
    const cos = Math.cos(angle); const sin = Math.sin(angle);
    const cx = w / 2; const cy = h / 2;
    // The frame's extent in the stroke's basis; a diagonal square would hatch
    // empty space off-frame at shallow angles.
    const uSpan = 2 * ((w / 2) * Math.abs(cos) + (h / 2) * Math.abs(sin));
    const vSpan = 2 * ((w / 2) * Math.abs(sin) + (h / 2) * Math.abs(cos));
    const rows = Math.max(2, density);
    const rowH = vSpan / rows;
    const scale = (rowH * 0.62) / cover;      // > half a row, so rows overlap
    const r = cover * scale;
    const step = Math.max(2, r * 0.45);
    // Strokes start and end off the frame, so ragged ends never show.
    const u0 = -uSpan / 2 - r; const u1 = uSpan / 2 + r;
    const perRow = Math.ceil((u1 - u0) / step);
    const total = rows * (perRow + 1);
    let n = 0;
    for (let i = 0; i < rows; i += 1) {
      const v = -vSpan / 2 + (i + 0.5) * rowH;
      const back = i % 2 === 1;
      for (let k = 0; k <= perRow; k += 1) {
        const along = u0 + (back ? perRow - k : k) * step;
        const jv = v + (rand() - 0.5) * rowH * 0.12;
        push(cx + along * cos - jv * sin, cy + along * sin + jv * cos, scale,
          angle + (back ? Math.PI : 0) + (rand() - 0.5) * 0.14,
          (n / Math.max(1, total - 1)) * BRUSH_SPAN);
        n += 1;
      }
    }
  } else {
    // Jittered grid in shuffled order (free points clump). Radius is three
    // quarters of the cell diagonal so a jittered stamp still reaches its corner.
    const cols = Math.max(1, Math.round(Math.sqrt(density * (w / Math.max(1, h)))));
    const rows = Math.max(1, Math.ceil(density / cols));
    const cw = w / cols; const ch = h / rows;
    const diag = Math.hypot(cw, ch);
    const base = (diag * 0.75) / cover;
    const order = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const scale = base * (1 + rand() * 0.4);
        push((col + 0.5) * cw + (rand() - 0.5) * cw * 0.5,
          (row + 0.5) * ch + (rand() - 0.5) * ch * 0.5,
          scale, rand() * TAU, 0);
        order.push(stamps.length - 1);
      }
    }
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    order.forEach((idx, k) => {
      stamps[idx].t = (k / Math.max(1, order.length - 1)) * BRUSH_SPAN;
    });
  }

  stamps.sort((a, b) => a.t - b.t);
  return stamps;
}

// Pixels no stamp reached close inwards over the last stretch, by distance.
export function fillUncovered(map, w, h, from = BRUSH_SPAN) {
  const painted = new Float32Array(w * h);
  let missing = 0;
  for (let i = 0; i < map.length; i += 1) {
    const hit = map[i] < 0.999;
    painted[i] = hit ? 1 : 0;
    if (!hit) missing += 1;
  }
  if (!missing) return 0;
  const dist = distanceField(painted, w, h, 0.5);
  let maxD = 0;
  for (let i = 0; i < dist.length; i += 1) if (dist[i] > maxD) maxD = dist[i];
  for (let i = 0; i < map.length; i += 1) {
    if (painted[i]) continue;
    map[i] = from + (1 - from) * (maxD > 0 ? dist[i] / maxD : 1);
  }
  return missing / map.length;
}

/*
 * Exact Euclidean distance transform (Felzenszwalb & Huttenlocher): distance
 * from every pixel to the nearest pixel whose coverage reaches `threshold`.
 * Separable - lower envelope of parabolas down each column, then along each
 * row - so a 1024-wide map costs a few million operations, once per matte.
 */
export function distanceField(ink, w, h, threshold) {
  const INF = 1e20;
  const f = new Float32Array(w * h);
  for (let i = 0; i < f.length; i += 1) f[i] = ink[i] >= threshold ? 0 : INF;
  const n = Math.max(w, h);
  const d = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const col = new Float32Array(n);
  const edt1d = (src, dst, len) => {
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q += 1) {
      let s = ((src[q] + q * q) - (src[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k -= 1;
        s = ((src[q] + q * q) - (src[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k += 1; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q += 1) {
      while (z[k + 1] < q) k += 1;
      dst[q] = (q - v[k]) * (q - v[k]) + src[v[k]];
    }
  };
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < h; y += 1) col[y] = f[y * w + x];
    edt1d(col, d, h);
    for (let y = 0; y < h; y += 1) f[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y += 1) {
    const row = f.subarray(y * w, y * w + w);
    edt1d(row, d, w);
    for (let x = 0; x < w; x += 1) row[x] = Math.sqrt(d[x]);
  }
  return f;
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
}

// The brush head as a white silhouette on transparent, longest side `max`.
// An SVG shape's alpha is the mark; a flat picture's darkness is.
function silhouette(img, max = 176) {
  const iw = img.width || img.naturalWidth || 1;
  const ih = img.height || img.naturalHeight || 1;
  const k = max / Math.max(iw, ih);
  const w = Math.max(1, Math.round(iw * k));
  const h = Math.max(1, Math.round(ih * k));
  const c = makeCanvas(w, h);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  let transparent = false;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    if (a < 0.98) transparent = true;
    const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    const ink = a * (1 - lum);
    d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
    d[i + 3] = Math.round(Math.max(0, Math.min(1, ink)) * 255);
  }
  ctx.putImageData(im, 0, 0);
  return { canvas: c, w, h, transparent, nw: w / Math.max(w, h), nh: h / Math.max(w, h) };
}

// Stamp the brush and read back when each pixel was first painted. Canvas has
// no minimum blend, so stamps are drawn latest first in a grey equal to their
// moment, leaving the earliest on top.
const LEVELS = 96;
export function stampTimeMap(sil, w, h, stamps) {
  const c = makeCanvas(w, h);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';                  // unpainted = last
  ctx.fillRect(0, 0, w, h);

  const tints = new Array(LEVELS);
  const tintFor = (t) => {
    const lv = Math.max(0, Math.min(LEVELS - 1, Math.round(t * (LEVELS - 1))));
    if (tints[lv]) return tints[lv];
    const tc = makeCanvas(sil.w, sil.h);
    const tx = tc.getContext('2d');
    tx.clearRect(0, 0, sil.w, sil.h);
    tx.drawImage(sil.canvas, 0, 0);
    tx.globalCompositeOperation = 'source-in';
    const v = Math.round((lv / (LEVELS - 1)) * 255);
    tx.fillStyle = `rgb(${v},${v},${v})`;
    tx.fillRect(0, 0, sil.w, sil.h);
    tints[lv] = tc;
    return tc;
  };

  const long = Math.max(sil.w, sil.h);
  for (let i = stamps.length - 1; i >= 0; i -= 1) {
    const s = stamps[i];
    const dw = (sil.w / long) * s.scale;
    const dh = (sil.h / long) * s.scale;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.rot) ctx.rotate(s.rot);
    ctx.drawImage(tintFor(s.t), -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }

  const data = ctx.getImageData(0, 0, w, h).data;
  const map = new Float32Array(w * h);
  for (let i = 0, j = 0; j < map.length; i += 4, j += 1) map[j] = data[i] / 255;
  return { map, canvas: c, ctx };
}

// The time-map canvas the shader samples, built at the frame's aspect so a
// drip is not stretched. An opaque picture is used as its own luminance map.
export function matteTimeMap(img, opts = {}) {
  const size = opts.size || 1024;
  const aspect = opts.aspect || 16 / 9;
  const w = size;
  const h = Math.max(64, Math.round(size / Math.max(0.2, aspect)));
  const sil = silhouette(img);
  if (!sil) return null;

  let map; let canvas; let ctx;
  if (!sil.transparent) {
    const c = makeCanvas(w, h);
    if (!c) return null;
    ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const ink = new Float32Array(w * h);
    for (let i = 0, j = 0; j < ink.length; i += 4, j += 1) {
      ink[j] = 1 - (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    }
    map = lumaTimeMap(ink);
    canvas = c;
  } else {
    const stamps = planStamps(opts.pattern || 'random', w, h, {
      shape: { w: sil.nw, h: sil.nh },
      density: opts.density,
      seed: opts.seed,
      angle: opts.angle,
    });
    const res = stampTimeMap(sil, w, h, stamps);
    if (!res) return null;
    map = res.map; canvas = res.canvas; ctx = res.ctx;
    fillUncovered(map, w, h);
  }

  const out = ctx.createImageData(w, h);
  for (let i = 0, j = 0; j < map.length; i += 4, j += 1) {
    const v = Math.round(Math.max(0, Math.min(1, map[j])) * 255);
    out.data[i] = v; out.data[i + 1] = v; out.data[i + 2] = v; out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}


const VERT = 'attribute vec2 a; varying vec2 uv; void main() { uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }';
const FRAG_HEAD = 'precision highp float;\nvarying vec2 uv;\nuniform sampler2D from, to;\n'
  + 'uniform float progress, ratio, _fromR, _toR;\n'
  + 'vec4 getFromColor(vec2 p) { return texture2D(from, clamp(p, 0.0, 1.0)); }\n'
  + 'vec4 getToColor(vec2 p) { return texture2D(to, clamp(p, 0.0, 1.0)); }\n';
const FRAG_TAIL = '\nvoid main() { gl_FragColor = transition(uv); }\n';

let runner = null;          // one WebGL canvas, resized to the shot's box
let scratchTo = null;       // the incoming shot, painted alone
let scratchFrom = null;     // what the frame holds under the box
const failed = new Set();   // shaders that would not compile - reported once

function makeRunner() {
  const canvas = makeCanvas(2, 2);
  if (!canvas) return null;
  let gl = null;
  try {
    gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: false })
      || canvas.getContext('experimental-webgl', { premultipliedAlpha: false });
  } catch { gl = null; }
  if (!gl) return null;
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const tex = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  };
  return { canvas, gl, buf, texFrom: tex(), texTo: tex(), texMatte: tex(), programs: new Map(), matteSource: null };
}

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function programFor(rn, name) {
  if (rn.programs.has(name)) return rn.programs.get(name);
  if (failed.has(name)) return null;
  const src = shaderSource(name);
  if (!src) { failed.add(name); return null; }
  const { gl } = rn;
  try {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG_HEAD + src + FRAG_TAIL));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const entry = { prog, uniforms: parseUniforms(src), loc: (n) => gl.getUniformLocation(prog, n) };
    rn.programs.set(name, entry);
    return entry;
  } catch (e) {
    failed.add(name);
    console.error(`NarrativeFlow: transition shader "${name}" failed to build`, e);
    return null;
  }
}

function upload(gl, tex, source, unit) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
}

function setUniform(gl, entry, u, value) {
  const loc = entry.loc(u.name);
  if (!loc) return;
  const v = value == null ? u.default : value;
  if (u.type === 'float') gl.uniform1f(loc, Number(v) || 0);
  else if (u.type === 'int') gl.uniform1i(loc, Math.round(Number(v) || 0));
  else if (u.type === 'bool') gl.uniform1i(loc, v ? 1 : 0);
  else if (u.type === 'vec2' && Array.isArray(v)) gl.uniform2fv(loc, v);
  else if (u.type === 'vec3') gl.uniform3fv(loc, typeof v === 'string' ? hexToRgb(v) : (Array.isArray(v) ? v : [0, 0, 0]));
  else if (u.type === 'vec4' && Array.isArray(v)) gl.uniform4fv(loc, v);
}

export function glAvailable() {
  if (runner === null) runner = makeRunner() || false;
  return !!runner;
}

/*
 * Paint the incoming shot through a GL transition across the whole frame: the
 * outgoing side is the frame as it stands, the incoming side the same frame
 * with the shot painted on by `paintTo` (its opacity baked in, since the result
 * replaces the frame). Returns false if it cannot run.
 */
export function renderGlTransition(ctx, shader, cfg, progress, frame, assets, paintTo) {
  if (!ctx || !ctx.canvas || typeof ctx.getTransform !== 'function') return false;
  if (!glAvailable()) return false;
  const rn = runner;
  const entry = programFor(rn, shader);
  if (!entry) return false;

  // The frame in device pixels.
  const m = ctx.getTransform();
  const pt = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  const r = frame;
  const cs = [pt(r.x, r.y), pt(r.x + r.w, r.y), pt(r.x, r.y + r.h), pt(r.x + r.w, r.y + r.h)];
  const W = ctx.canvas.width; const H = ctx.canvas.height;
  const bx = Math.max(0, Math.floor(Math.min(...cs.map((c) => c[0]))));
  const by = Math.max(0, Math.floor(Math.min(...cs.map((c) => c[1]))));
  const bw = Math.min(W, Math.ceil(Math.max(...cs.map((c) => c[0])))) - bx;
  const bh = Math.min(H, Math.ceil(Math.max(...cs.map((c) => c[1])))) - by;
  if (bw < 2 || bh < 2) return true;   // nothing of it is on the canvas

  // A matte not loaded yet: the caller fades instead.
  const wantsMatte = entry.uniforms.some((u) => u.type === 'sampler2D');
  let matte = null;
  if (wantsMatte) {
    matte = assets && assets[matteRef(cfg)];
    if (!matte) return false;
  }

  if (!scratchTo) { scratchTo = makeCanvas(bw, bh); scratchFrom = makeCanvas(bw, bh); }
  for (const c of [scratchTo, scratchFrom, rn.canvas]) {
    if (c.width !== bw) c.width = bw;
    if (c.height !== bh) c.height = bh;
  }
  const fc = scratchFrom.getContext('2d');
  fc.setTransform(1, 0, 0, 1, 0, 0);
  fc.globalAlpha = 1;
  fc.clearRect(0, 0, bw, bh);
  fc.drawImage(ctx.canvas, bx, by, bw, bh, 0, 0, bw, bh);
  // The incoming side: the same frame with the shot over it.
  const tc = scratchTo.getContext('2d');
  tc.setTransform(1, 0, 0, 1, 0, 0);
  tc.globalAlpha = 1;
  tc.clearRect(0, 0, bw, bh);
  tc.drawImage(scratchFrom, 0, 0);
  tc.setTransform(m.a, m.b, m.c, m.d, m.e - bx, m.f - by);
  tc.globalAlpha = ctx.globalAlpha;
  paintTo(tc);

  const { gl } = rn;
  gl.viewport(0, 0, bw, bh);
  gl.useProgram(entry.prog);
  upload(gl, rn.texFrom, scratchFrom, 0);
  upload(gl, rn.texTo, scratchTo, 1);
  if (matte) {
    if (rn.matteSource !== matte) { upload(gl, rn.texMatte, matte, 2); rn.matteSource = matte; }
    else { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, rn.texMatte); }
  }
  gl.uniform1i(entry.loc('from'), 0);
  gl.uniform1i(entry.loc('to'), 1);
  gl.uniform1f(entry.loc('progress'), Math.max(0, Math.min(1, progress)));
  gl.uniform1f(entry.loc('ratio'), bw / bh);
  gl.uniform1f(entry.loc('_fromR'), bw / bh);
  gl.uniform1f(entry.loc('_toR'), bw / bh);
  for (const u of entry.uniforms) {
    if (u.type === 'sampler2D') { const l = entry.loc(u.name); if (l) gl.uniform1i(l, 2); continue; }
    setUniform(gl, entry, u, cfg[u.name]);
  }
  const a = gl.getAttribLocation(entry.prog, 'a');
  gl.bindBuffer(gl.ARRAY_BUFFER, rn.buf);
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // Opaque: the result is the frame now.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(rn.canvas, 0, 0, bw, bh, bx, by, bw, bh);
  ctx.restore();
  return true;
}
