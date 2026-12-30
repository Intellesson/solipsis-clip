// Light laid over a picture: rays, flares, leaks. Places are in hundredths of
// the picture from its top left; an effect's points are dragged on the preview (stage.js).

const N = `float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y); }
float r1(float x) { return hash(vec2(x * 1.37 + 0.71, x * 0.53 + 3.1)); }
vec4 lit(vec4 c, vec3 l) { vec3 k = 1.0 - exp(-max(l, 0.0) * 1.5); return vec4(1.0 - (1.0 - c.rgb) * (1.0 - k), max(c.a, max(k.r, max(k.g, k.b)))); }
vec2 place(float x, float y) { return u_room + vec2(x, 100.0 - y) / 100.0 * (1.0 - 2.0 * u_room); }
`;
const pct = (label, value, min = 0, max = 100, more = {}) => ({ label, value, min, max, ...more }), col = (label, value) => ({ label, type: 'color', value });
const X = (v) => ({ label: 'Across', unit: '%', value: v, min: -50, max: 150, step: 0.5 }), Y = (v) => ({ label: 'Down', unit: '%', value: v, min: -50, max: 150, step: 0.5 });
export function activate(api) {
  const add = (kind, name, params, passes, more = {}) => api.effects.add({ kind, name, category: 'Light', params, passes: passes.map((p) => N + p), ...(params.x && params.y ? { points: [['x', 'y', 'Position']] } : {}), ...more });
  const march = (n, part) => `vec4 effect(vec2 uv) { vec2 o = place(p_x, p_y), d = (o - uv) * clamp(p_length / 100.0, 0.0, 1.0) * ${part}; vec4 s = vec4(0.0); float w = 0.0, k = 1.0; for (int i = 0; i < ${n}; i++) { s += texture(u_last, uv + d * float(i) / ${n}.0) * k; w += k; k *= 0.965; } return s / w; }`;

  add('god-rays', 'God Rays', {
    x: X(50), y: Y(10), source: { label: 'Rays From', type: 'choice', value: 'bright', moves: false, options: [['bright', 'Bright Parts'], ['beams', 'Beams of Their Own'], ['both', 'Both']] },
    threshold: pct('Threshold', 55), length: pct('Length', 80), strength: pct('Brightness', 100, 0, 400), color: col('Colour', '#ffe6b0'), beams: pct('Beams', 14, 2, 60), shimmer: pct('Shimmer', 30), speed: { label: 'Speed', value: 1, min: 0, max: 10, step: 0.1 },
  }, [`vec4 effect(vec2 uv) { vec4 c = texture(u_src, uv); vec4 f = flat_(c); return vec4(c.rgb * smoothstep(p_threshold / 100.0 - 0.12, p_threshold / 100.0 + 0.12, luma(f.rgb)), 1.0) * step(0.001, c.a); }`, march(40, '1.0'), march(24, '0.12'),
    `vec4 effect(vec2 uv) { vec4 c = texture(u_src, uv); vec2 o = place(p_x, p_y), d = (uv - o) * vec2(u_size.x / u_size.y, 1.0); float r = length(d), a = atan(d.y, d.x), t = u_time * p_speed;
      // Round the circle by its own coordinates, so there is no seam.
      vec2 q = d / max(r, 0.0001); float n = vn(q * p_beams * 0.55 + vec2(t * 0.25, 3.0)) * 0.6 + vn(q * p_beams * 1.3 - vec2(t * 0.4, 8.0)) * 0.4, sh = mix(1.0, 0.35 + 1.3 * n, p_shimmer / 100.0);
      vec3 l = vec3(0.0); if (p_source < 0.5 || p_source > 1.5) l += texture(u_last, uv).rgb * 1.5 * sh; if (p_source > 0.5) { float b = pow(smoothstep(0.3, 0.85, n), 1.4), reach = 0.15 + p_length / 100.0 * 1.3; l += b * exp(-r / reach * 1.4) * 0.95 * (0.85 + 0.3 * vn(d * 3.0 + t * 0.3)) + exp(-r * 9.0) * 0.8; }
      return lit(c, l * p_color * p_strength / 100.0); }`]);

  add('lens-flare', 'Lens Flare', {
    x: X(30), y: Y(25), type: { label: 'Lens', type: 'choice', value: 'photo', moves: false, options: [['photo', 'Photographic'], ['wide', 'Widescreen Streak'], ['star', 'Star']] },
    strength: pct('Brightness', 100, 0, 300), size: pct('Size', 100, 10, 300), color: col('Colour', '#ffd9a8'), ghosts: pct('Ghosts', 60), spin: pct('Rotation', 0, -180, 180, { unit: '°' }), flicker: pct('Flicker', 0),
  }, [`vec4 effect(vec2 uv) { vec4 c = texture(u_src, uv); float z = u_size.x / u_size.y; vec2 o = (place(p_x, p_y) - 0.5) * vec2(z, 1.0), p = (uv - 0.5) * vec2(z, 1.0), q = p - o; float s = p_size / 100.0, r = length(q) / s, a = atan(q.y, q.x) + radians(p_spin), on = p_strength / 100.0 * (1.0 - p_flicker / 100.0 * 0.6 * vn(vec2(u_time * 14.0, 1.0)));
      vec3 l = vec3(1.0) * exp(-r * r * 900.0) * 3.0 + mix(vec3(1.0), p_color, 0.6) * exp(-r * 26.0) * 1.6 + p_color * exp(-r * 7.0) * 0.55;
      if (p_type < 0.5) { float ray = pow(vn(vec2(cos(a), sin(a)) * 7.0 + 3.0) * vn(vec2(cos(a), sin(a)) * 19.0 + 9.0), 1.5) * 2.2; l += p_color * ray * exp(-r * 4.2) * 1.3 + vec3(1.0, 0.45, 0.2) * exp(-pow((r - 0.36) * 34.0, 2.0)) * 0.12 + vec3(0.3, 0.6, 1.0) * exp(-pow((r - 0.385) * 34.0, 2.0)) * 0.12; }
      else if (p_type < 1.5) { float y = abs(q.y) / s; l += p_color * exp(-y * 170.0) * exp(-abs(q.x) * 1.1) * 1.5 + mix(p_color, vec3(1.0), 0.5) * exp(-y * 480.0) * exp(-abs(q.x) * 0.6) * 1.2 + p_color * exp(-y * 26.0) * exp(-abs(q.x) * 2.6) * 0.22; }
      else { float st = 0.0; for (int i = 0; i < 4; i++) { float b = float(i) * 0.785398 + radians(p_spin); vec2 v = vec2(cos(b), sin(b)); float w = i == 0 || i == 2 ? 1.0 : 0.45; st += exp(-abs(dot(q, vec2(-v.y, v.x))) / s * 260.0) * exp(-abs(dot(q, v)) / s / w * 5.0); } l += mix(p_color, vec3(1.0), 0.4) * st * 1.7; }
      for (int i = 0; i < 8; i++) { float n = float(i), t = -0.35 - n * 0.27 + r1(n) * 0.12; if (i > 5) t = 0.45 + (n - 6.0) * 0.3; vec2 g = p - o * (1.0 + t * 1.1 - (t < 0.0 ? 0.35 : 0.0)); float w = (0.02 + 0.085 * r1(n + 4.0)) * s, e = length(g); if (p_type > 0.5 && p_type < 1.5) e = length(g * vec2(0.6, 1.3)); vec3 k = mix(p_color, vec3(r1(n + 1.0), r1(n + 2.0), r1(n + 3.0)) * 1.3, 0.55); l += k * (smoothstep(w, w * 0.82, e) * (0.35 + 0.65 * smoothstep(0.0, w, e)) * 0.16 + exp(-pow((e - w) / w * 9.0, 2.0)) * 0.07) * p_ghosts / 60.0; }
      return lit(c, l * on); }`]);

  add('light-leak', 'Light Leak', { color: col('Colour', '#ff6a2a'), second: col('Second Colour', '#ffc24d'), strength: pct('Brightness', 80, 0, 300), size: pct('Size', 60, 10, 200), speed: { label: 'Speed', value: 1, min: 0, max: 10, step: 0.1 }, seed: pct('Variation', 1, 1, 100, { moves: false }) }, [`vec4 effect(vec2 uv) { vec4 c = texture(u_src, uv); vec2 p = (uv - 0.5) * vec2(u_size.x / u_size.y, 1.0); float t = u_time * p_speed * 0.35; vec3 l = vec3(0.0);
      for (int i = 0; i < 5; i++) { float n = float(i) + p_seed * 5.0; vec2 o = vec2((r1(n) > 0.5 ? 1.0 : -1.0) * (0.55 + 0.45 * r1(n + 1.0)) * u_size.x / u_size.y * 0.62 + (vn(vec2(t, n)) - 0.5) * 0.7, (vn(vec2(t * 0.7, n + 20.0)) - 0.5) * 1.3), q = (p - o) * vec2(1.7, 0.6 + r1(n + 3.0) * 0.5) / (p_size / 60.0); l += mix(p_color, p_second, vn(vec2(t, n + 40.0))) * exp(-dot(q, q) * 5.0) * smoothstep(0.2, 0.75, vn(vec2(t * 1.6, n + 60.0))) * 1.5; } return lit(c, l * p_strength / 100.0); }`]);

  add('light-sweep', 'Light Sweep', { at: pct('Position', 50, -50, 150, { step: 0.5 }), angle: pct('Angle', 20, -90, 90, { unit: '°' }), width: pct('Width', 14, 1, 100), strength: pct('Brightness', 100, 0, 300), color: col('Colour', '#ffffff') }, [`vec4 effect(vec2 uv) { vec4 c = texture(u_src, uv); float z = u_size.x / u_size.y, x = ((own(uv).x - 0.5) * z + (own(uv).y - 0.5) * tan(radians(p_angle))) / z + 0.5 - p_at / 100.0, w = p_width / 200.0, l = exp(-x * x / (w * w)) + 0.6 * exp(-x * x / (w * w * 0.05)); c.rgb = c.a - (c.a - c.rgb) * exp(-l * p_color * p_strength / 100.0 * 1.3); return c; }`]);

  add('neon-edges', 'Neon Edges', { color: col('Colour', '#27e0ff'), second: col('Second Colour', '#ff3df0'), width: pct('Width', 2, 0.5, 12, { unit: 'px', step: 0.1 }), glow: pct('Glow', 60, 0, 200), threshold: pct('Threshold', 25), picture: pct('Picture', 15) },
    [`vec4 effect(vec2 uv) { vec2 d = p_width * u_scale / u_size; vec4 a = texture(u_src, uv + vec2(d.x, 0.0)) - texture(u_src, uv - vec2(d.x, 0.0)), b = texture(u_src, uv + vec2(0.0, d.y)) - texture(u_src, uv - vec2(0.0, d.y)); float e = sqrt(dot(a, a) + dot(b, b)), t = p_threshold / 100.0; e = smoothstep(t, t + 0.25, e); return vec4(e); }`,
      `vec4 effect(vec2 uv) { float s = 0.0, w = 0.0; for (int i = -20; i <= 20; i++) { float t = float(i) / 20.0, g = exp(-t * t * 4.0); s += texture(u_last, uv + vec2(t * 26.0 * u_scale / u_size.x, 0.0)).r * g; w += g; } return vec4(texture(u_last, uv).r, s / w, 0.0, 1.0); }`,
      `vec4 effect(vec2 uv) { float s = 0.0, w = 0.0; for (int i = -20; i <= 20; i++) { float t = float(i) / 20.0, g = exp(-t * t * 4.0); s += texture(u_last, uv + vec2(0.0, t * 26.0 * u_scale / u_size.y)).g * g; w += g; } float e = texture(u_last, uv).r; vec4 c = texture(u_src, uv); vec3 k = mix(p_color, p_second, smoothstep(0.2, 0.8, vn(own(uv) * 3.0 + u_time * 0.4))); return lit(vec4(c.rgb * p_picture / 100.0, c.a), k * (e * 2.2 + s / w * 3.0 * p_glow / 60.0) + vec3(1.0) * e * 0.5); }`], { spread: () => 30 });
}
