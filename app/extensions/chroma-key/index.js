// Chroma Key. How far each pixel's colour lies towards the screen's, with its
// brightness set aside, decides how much of it is kept.

const MATTE = `
// 1 where it is screen: along the screen's hue, less what lies off to the side.
float screen(vec3 rgb) {
  vec2 k = chroma(p_key), c = chroma(rgb); float n = max(length(k), 0.02); vec2 d = k / n;
  // A shaded part of the screen has less colour: measured against its brightness too.
  float lift = mix(1.0, clamp(luma(p_key) / max(luma(rgb), 0.04), 0.4, 3.0), p_shade / 100.0);
  float along = dot(c, d) * lift, side = abs(dot(c, vec2(-d.y, d.x))) * lift;
  return (along - side * mix(0.4, 2.2, p_balance / 100.0)) / n;
}
vec4 effect(vec2 uv) {
  vec4 c = flat_(texture(u_src, uv));
  float s = screen(c.rgb), hi = 1.0 - p_tolerance / 100.0, lo = hi - max(0.02, p_softness / 100.0);
  return vec4(vec3(1.0 - smoothstep(lo, hi, s)), 1.0);
}`;
const EDGE = `
vec4 effect(vec2 uv) {
  vec2 px = u_scale / u_size; float m = texture(u_last, uv).r, r = abs(p_choke);
  if (r > 0.01) for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; float v = texture(u_last, uv + vec2(cos(a), sin(a)) * px * r * (i % 2 == 0 ? 1.0 : 0.5)).r; m = p_choke > 0.0 ? min(m, v) : max(m, v); }
  return vec4(vec3(m), 1.0);
}`;
const SOFT = (way) => `
vec4 effect(vec2 uv) {
  if (p_feather < 0.01) return texture(u_last, uv);
  float s = 0.0, w = 0.0; vec2 px = u_scale / u_size * ${way} * p_feather;
  for (int i = -6; i <= 6; i++) { float g = exp(-float(i * i) / 12.0); s += texture(u_last, uv + px * float(i) / 6.0).r * g; w += g; }
  return vec4(vec3(s / w), 1.0);
}`;
const LAST = `
vec4 effect(vec2 uv) {
  vec4 c = flat_(texture(u_src, uv));
  float m = clamp((texture(u_last, uv).r - p_black / 100.0) / max(0.01, (p_white - p_black) / 100.0), 0.0, 1.0);
  if (p_view > 0.5 && p_view < 1.5) return vec4(vec3(m * c.a), 1.0);
  vec2 k = normalize(chroma(p_key) + vec2(1e-5)), x = chroma(c.rgb);
  float over = max(0.0, dot(x, k) - abs(dot(x, vec2(-k.y, k.x))) * 0.6);
  // The colour goes; the brightness it lent goes with part of it.
  vec3 clean = fromYC(luma(c.rgb) * (1.0 - over * 0.25 * p_spill / 100.0), x - k * over * p_spill / 100.0);
  if (p_view > 1.5 && p_view < 2.5) return vec4(mix(vec3(0.5), max(clean, 0.0), m), 1.0);
  return mult_(vec4(max(clean, 0.0), c.a * m));
}`;
// Three colours in a pattern, to be seen through where the key takes something out.
let tile = null, tileOf = '';
const COLOURS = ['#ffffff', '#262626', '#e0249a'];
const PATTERNS = ['checks', 'stripes', 'dots'];
function pattern({ view, colours, size }) {
  if (!PATTERNS.includes(view)) return null;
  const c = COLOURS.map((d, i) => colours?.[i] || d), s = Math.max(2, Math.round(Number(size) || 40)), key = [view, s, ...c].join();
  if (key === tileOf) return tile;
  const L = view === 'dots' ? s * 2 : s * 3, t = new OffscreenCanvas(L, L), g = t.getContext('2d');
  if (view === 'checks') for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) { g.fillStyle = c[(x + y) % 3]; g.fillRect(x * s, y * s, s, s); }
  else if (view === 'stripes') for (let i = 0; i < 6; i++) { g.fillStyle = c[i % 3]; g.beginPath(); g.moveTo(i * s, 0); g.lineTo((i + 1) * s, 0); g.lineTo((i + 1) * s - L, L); g.lineTo(i * s - L, L); g.fill(); }
  else {
    g.fillStyle = c[0]; g.fillRect(0, 0, L, L);
    for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) { g.fillStyle = c[1 + ((x + y) % 2)]; g.beginPath(); g.arc((x + 0.5) * s, (y + 0.5) * s, s * 0.3, 0, 7); g.fill(); }
  }
  tileOf = key;
  return (tile = t);
}
export function activate(api) {
  api.effects.add({
    kind: 'chroma-key', name: 'Chroma Key', category: 'Keying', tip: 'Takes out a green or blue screen',
    params: {
      view: { label: 'View', type: 'choice', value: 'result', moves: false, options: [['result', 'Final Result'], ['matte', 'Screen Matte'], ['grey', 'On Grey'], ['checks', 'On Checks'], ['stripes', 'On Stripes'], ['dots', 'On Dots']], tip: 'The patterns show what the key leaves. They are in the preview only, never in an export' },
      colours: { label: 'Pattern Colours', type: 'colors', value: COLOURS, moves: false, preview: true, when: (p) => PATTERNS.includes(p.view) },
      size: { label: 'Pattern Size', value: 40, min: 4, max: 200, moves: false, preview: true, unit: 'px', when: (p) => PATTERNS.includes(p.view) },
      key: { label: 'Screen Colour', type: 'color', value: '#20b04a', pick: true },
      balance: { label: 'Balance', value: 50, min: 0, max: 100, tip: 'How close to the screen colour counts as screen' },
      tolerance: { label: 'Tolerance', value: 55, min: 0, max: 95 },
      softness: { label: 'Softness', value: 35, min: 0, max: 100 },
      shade: { label: 'Uneven Light', value: 60, min: 0, max: 100, tip: 'Evens out dark and bright parts of the screen' },
      black: { label: 'Clip Black', value: 10, min: 0, max: 90 },
      white: { label: 'Clip White', value: 95, min: 10, max: 100 },
      choke: { label: 'Shrink / Grow', value: 0, min: -10, max: 10, step: 0.1, unit: 'px' },
      feather: { label: 'Screen Softness', value: 0, min: 0, max: 20, step: 0.1, unit: 'px' },
      spill: { label: 'Spill', value: 100, min: 0, max: 100, tip: 'Takes the screen colour off the subject' },
    },
    backdrop: pattern,
    passes: [MATTE, EDGE, SOFT('vec2(1.0, 0.0)'), SOFT('vec2(0.0, 1.0)'), LAST],
  });
}
