// Blurs, sharpening and noise.

// uv kept inside the picture when its edge pixels repeat.
const blur = (way, amount = 'p_blur') => `
vec4 effect(vec2 uv) {
  float r = ${amount} * u_scale; if (r < 0.3) return texture(u_last, uv);
  vec4 s = vec4(0.0); float w = 0.0; vec2 px = ${way} / u_size;
  for (int i = -20; i <= 20; i++) { float t = float(i) / 20.0, g = exp(-t * t * 4.5); vec2 at = uv + px * r * t; if (p_edges < 0.5 || u_room.x > 0.0) s += (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 ? vec4(0.0) : texture(u_last, at)) * g; else s += texture(u_last, at) * g; w += g; }
  return s / w;
}`;
export function activate(api) {
  const add = (kind, name, params, passes, more = {}) => api.effects.add({ kind, name, category: 'Blur & Sharpen', params, passes, ...more });
  const edges = { label: 'Repeat Edge Pixels', type: 'check', value: true, moves: false }, spread = (k) => (p) => (p.edges ? 0 : p[k]);
  add('gaussian-blur', 'Gaussian Blur', { blur: { label: 'Blurriness', unit: 'px', value: 20, min: 0, max: 300 }, dir: { label: 'Dimensions', type: 'choice', value: 'both', moves: false, options: [['both', 'Horizontal and Vertical'], ['h', 'Horizontal'], ['v', 'Vertical']] }, edges },
    [blur('vec2(p_dir > 1.5 ? 0.0 : 1.0, 0.0)'), blur('vec2(0.0, p_dir > 0.5 && p_dir < 1.5 ? 0.0 : 1.0)')], { spread: spread('blur') });
  add('directional-blur', 'Directional Blur', { blur: { label: 'Blur Length', unit: 'px', value: 30, min: 0, max: 300 }, angle: { label: 'Direction', unit: '°', value: 0, min: -180, max: 180 }, edges }, [blur('vec2(sin(radians(p_angle)), cos(radians(p_angle)))')], { spread: spread('blur') });
  add('radial-blur', 'Radial Blur', { amount: { label: 'Amount', value: 20, min: 0, max: 100 }, spin: { label: 'Type', type: 'choice', value: 'zoom', moves: false, options: [['zoom', 'Zoom'], ['spin', 'Spin']] }, x: { label: 'Centre X', unit: '%', value: 50, min: 0, max: 100 }, y: { label: 'Centre Y', unit: '%', value: 50, min: 0, max: 100 } }, [`
    vec4 effect(vec2 uv) { vec2 o = vec2(p_x, 100.0 - p_y) / 100.0, d = uv - o; float q = u_size.x / u_size.y; vec4 s = vec4(0.0);
      for (int i = 0; i < 40; i++) { float t = (float(i) / 39.0 - 0.5) * p_amount / 100.0; vec2 e = d; if (p_spin > 0.5) { float a = t * 0.8; e.x *= q; e = mat2(cos(a), -sin(a), sin(a), cos(a)) * e; e.x /= q; } else e *= 1.0 + t * 0.7; s += texture(u_src, o + e); } return s / 40.0; }`]);
  add('sharpen', 'Sharpen', { amount: { label: 'Amount', value: 60, min: 0, max: 300 }, radius: { label: 'Radius', unit: 'px', value: 1.5, min: 0.5, max: 10, step: 0.1 }, threshold: { label: 'Threshold', value: 2, min: 0, max: 50 } }, [`
    vec4 effect(vec2 uv) { vec4 c = flat_(texture(u_src, uv)); vec2 px = p_radius * u_scale / u_size; vec4 s = vec4(0.0); float w = 0.0;
      for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float g = exp(-float(x * x + y * y) / 3.0); s += texture(u_src, uv + vec2(x, y) * px * 0.5) * g; w += g; }
      float d = luma(c.rgb) - luma(flat_(s / w).rgb); d *= smoothstep(p_threshold / 510.0, p_threshold / 255.0 + 0.001, abs(d)); return mult_(vec4(max(c.rgb + d * p_amount / 100.0, 0.0), c.a)); }`]);
  add('reduce-noise', 'Reduce Noise', { amount: { label: 'Amount', value: 40, min: 0, max: 100 }, colour: { label: 'Colour Noise', value: 60, min: 0, max: 100 }, time: { label: 'Over Time', value: 40, min: 0, max: 100, tip: 'Uses the frames either side where nothing moves' } }, [`
    vec4 effect(vec2 uv) { vec4 c = flat_(texture(u_src, uv)); if (u_near < 0.5) return mult_(c); vec3 s = c.rgb; float w = 1.0, k = p_time / 100.0;
      vec3 b = flat_(texture(u_before, uv)).rgb, a = flat_(texture(u_after, uv)).rgb; float wb = k * exp(-dot(b - c.rgb, b - c.rgb) / 0.006), wa = k * exp(-dot(a - c.rgb, a - c.rgb) / 0.006);
      return mult_(vec4((s + b * wb + a * wa) / (w + wb + wa), c.a)); }`, `
    vec4 effect(vec2 uv) { vec4 c = flat_(texture(u_last, uv)); vec2 px = u_scale / u_size; float y = luma(c.rgb), sy = 0.0, wy = 0.0, wc = 0.0, h = 0.0004 + pow(p_amount / 100.0, 2.0) * 0.02; vec2 sc = vec2(0.0);
      for (int j = -3; j <= 3; j++) for (int i = -3; i <= 3; i++) { vec3 d = flat_(texture(u_last, uv + vec2(i, j) * px * 1.3)).rgb; float e = luma(d) - y, g = exp(-float(i * i + j * j) / 9.0), a = g * exp(-e * e / h), b = g * exp(-e * e / 0.02); sy += luma(d) * a; wy += a; sc += chroma(d) * b; wc += b; }
      return mult_(vec4(max(fromYC(mix(y, sy / wy, step(0.5, p_amount)), mix(chroma(c.rgb), sc / wc, p_colour / 100.0)), 0.0), c.a)); }`], { frames: true });
}
