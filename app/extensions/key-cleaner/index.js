// Key Cleaner, for low-quality green screen. It works in two places:
//   before the key (pre): compressed video keeps its colour at half size or less
//     and in blocks. The colour is smoothed, but only across pixels of like
//     brightness, so it lines up again with the edges the brightness still has;
//   after the key: the matte is steadied against the frames either side, cleared
//     of specks, and its edges rebuilt where the original picture has them.
// It goes after the key in the list of effects.

const COLOUR = (way) => `
vec4 effect(vec2 uv) {
  vec4 c = flat_(texture(u_last, uv)); if (p_colour < 0.5) return texture(u_last, uv);
  float y = luma(c.rgb), w = 0.0; vec2 own = chroma(c.rgb), s = vec2(0.0), px = ${way} * u_scale / u_size;
  for (int i = -8; i <= 8; i++) {
    vec4 d = flat_(texture(u_last, uv + px * float(i) * 1.25)); float e = (luma(d.rgb) - y) / 0.09; vec2 h = (chroma(d.rgb) - own) / 0.16;
    // Never from the far side of an edge as bright on both: the screen's colour would run into it.
    float g = exp(-float(i * i) / 26.0 - e * e - dot(h, h)) * d.a;
    s += chroma(d.rgb) * g; w += g;
  }
  return mult_(vec4(max(fromYC(y, mix(chroma(c.rgb), w > 0.0 ? s / w : chroma(c.rgb), p_colour / 100.0)), 0.0), c.a));
}`;
const STEADY = `
vec4 effect(vec2 uv) {
  float a = texture(u_src, uv).a;
  if (u_near < 0.5 || p_chatter < 0.5) return vec4(a);
  float b = texture(u_before, uv).a, c = texture(u_after, uv).a;
  // The middle one of the three: a flicker goes, an edge on the move stays.
  float mid = max(min(a, b), min(max(a, b), c));
  // Where the frames either side agree, a little of their average as well.
  float still = 1.0 - smoothstep(0.05, 0.3, abs(b - c));
  return vec4(mix(a, mix(mid, (a + b + c) / 3.0, still * 0.6), p_chatter / 100.0));
}`;
const SPECKS = `
vec4 effect(vec2 uv) {
  float a = texture(u_last, uv).a; if (p_specks < 0.5) return vec4(a);
  vec2 px = u_scale / u_size; float s = 0.0;
  for (int i = 0; i < 24; i++) { float t = float(i) * 0.7854, r = i < 8 ? 3.0 : i < 16 ? 5.0 : 8.0; s += texture(u_last, uv + vec2(cos(t + r), sin(t + r)) * px * r * (0.4 + p_specks / 60.0)).a; }
  s /= 24.0; float k = 0.22 * p_specks / 100.0;
  a *= smoothstep(k * 0.5, k + 0.001, s); a = 1.0 - (1.0 - a) * smoothstep(k * 0.5, k + 0.001, 1.0 - s);
  return vec4(a);
}`;
const EDGES = `
vec4 effect(vec2 uv) {
  vec4 was = texture(u_src, uv); float a = texture(u_last, uv).a, made = a; vec2 px = u_scale / u_size;
  vec3 o = flat_(texture(u_orig, uv)).rgb; vec4 near = vec4(0.0);
  if (p_radius > 0.05) {
    float s = 0.0, w = 0.0, lo = a, hi = a;
    for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
      vec2 at = uv + vec2(x, y) * px * p_radius / 4.0; float v = texture(u_last, at).a; vec3 d = flat_(texture(u_orig, at)).rgb - o;
      float g = exp(-float(x * x + y * y) / 14.0) , like = g * exp(-dot(d, d) / 0.012);
      s += v * like; w += like; lo = min(lo, v); hi = max(hi, v); near += texture(u_src, at) * g * v * v * v;
    }
    // Only where there is an edge.
    made = mix(a, s / max(w, 1e-4), smoothstep(0.02, 0.2, hi - lo));
  } else near = was;
  float k = p_contrast / 100.0; made = clamp((made - 0.5) / max(0.05, 1.0 - k * 0.9) + 0.5, 0.0, 1.0);
  made = mix(was.a, made, p_strength / 100.0);
  if (p_view > 0.5) return vec4(vec3(made), 1.0);
  // An edge pixel is part screen, so its colour is taken from the solid ones beside it.
  vec3 own = flat_(was).rgb, theirs = near.a > 0.001 ? near.rgb / near.a : own;
  return mult_(vec4(mix(theirs, own, mix(1.0, smoothstep(0.7, 0.99, was.a), p_strength / 100.0)), made));
}`;
export function activate(api) {
  api.effects.add({
    kind: 'key-cleaner', name: 'Key Cleaner', category: 'Keying', frames: true, after: 'chroma-key', tip: 'Goes after Chroma Key',
    params: {
      view: { label: 'View', type: 'choice', value: 'result', moves: false, options: [['result', 'Final Result'], ['matte', 'Matte']] },
      colour: { label: 'Smooth Colour', value: 70, min: 0, max: 100, tip: 'Before the key: evens out blocky, compressed colour' },
      radius: { label: 'Edge Radius', value: 5, min: 0, max: 24, step: 0.5, unit: 'px', tip: 'How far to look for the true edge' },
      chatter: { label: 'Reduce Chatter', value: 50, min: 0, max: 100, tip: 'Steadies edges that flicker' },
      specks: { label: 'Clear Specks', value: 30, min: 0, max: 100 },
      contrast: { label: 'Alpha Contrast', value: 15, min: 0, max: 100 },
      strength: { label: 'Strength', value: 100, min: 0, max: 100 },
    },
    pre: [COLOUR('vec2(1.0, 0.0)'), COLOUR('vec2(0.0, 1.0)')],
    passes: [STEADY, SPECKS, EDGES],
  });
}
