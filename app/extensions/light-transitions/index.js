// Transitions made of light. The light is laid over the picture as light is, so
// it never goes grey, and brings its own transparency at the edge of a clip.

const NOISE = `float n1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float sn(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(n1(i), n1(i + 1.0), f); }
float n2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(n2(i), n2(i + vec2(1.0, 0.0)), f.x), mix(n2(i + vec2(0.0, 1.0)), n2(i + vec2(1.0)), f.x), f.y); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
vec4 lit(vec4 c, vec3 l) { l = max(l, 0.0); vec3 k = 1.0 - exp(-l * 1.6); float a = max(c.a, max(k.r, max(k.g, k.b))); return vec4(1.0 - (1.0 - c.rgb) * (1.0 - k), a); }
`;
const pct = (label, value, min = 0, max = 100, more = {}) => ({ label, value, min, max, moves: false, ...more });
const col = (label, value) => ({ label, type: 'color', value, moves: false });

export function activate(api) {
  const add = (kind, name, params, shader) => api.transitions.add({ kind, name, category: 'Light', params, shader: NOISE + shader });

  add('light-wipe', 'Light Wipe', {
    shape: { label: 'Shape', type: 'choice', value: 'line', moves: false, options: [['line', 'Straight'], ['out', 'Out From the Centre'], ['in', 'In to the Centre']] },
    angle: pct('Direction', 0, -180, 180, { unit: '°' }), color: col('Colour', '#ffd9a0'), strength: pct('Brightness', 100, 0, 300), width: pct('Width', 30), rays: pct('Rays', 60), softness: pct('Softness', 15),
  }, `vec4 transition(vec2 uv) {
    float a = -radians(p_angle), w = 0.02 + p_width / 100.0 * 0.5, soft = 0.002 + p_softness / 100.0 * 0.25;
    vec2 p = (uv - 0.5) * vec2(ratio, 1.0), d = vec2(cos(a), sin(a));
    float at, across, turn = 0.0;
    if (p_shape < 0.5) { at = dot(p, d) / (abs(d.x) * ratio + abs(d.y)) + 0.5; across = dot(p, vec2(-d.y, d.x)) * 9.0; }
    else { float r = length(p) / (length(vec2(ratio, 1.0)) * 0.5); at = p_shape < 1.5 ? r : 1.0 - r; across = abs(atan(p.y, p.x)) * 7.0; }
    float edge = mix(-soft - w * 1.6, 1.0 + soft + w * 1.6, progress), x = at - edge;
    vec4 c = mix(getFrom(uv), getTo(uv), 1.0 - smoothstep(-soft, soft, x));
    // Rays of different lengths, slowly changing places as it goes.
    float ray = pow(sn(across + progress * 2.0) * 0.6 + sn(across * 3.1 - progress * 5.0) * 0.4, 2.0) * 2.4;
    float far = w * mix(0.55, 0.2 + ray, p_rays / 100.0), tail = w * mix(0.55, 0.15 + ray * 0.6, p_rays / 100.0);
    float glow = exp(-abs(x) / max(x > 0.0 ? far : tail, 0.004)), core = exp(-x * x / (w * w * 0.003)), s = p_strength / 100.0;
    return lit(c, (p_color * glow * 1.7 + mix(p_color, vec3(1.0), 0.8) * core * 2.6) * s * smoothstep(0.0, 0.07, progress) * smoothstep(1.0, 0.93, progress));
  }`);

  add('light-leak', 'Light Leak', { color: col('Colour', '#ff7a2f'), second: col('Second Colour', '#ffd36b'), strength: pct('Brightness', 100, 0, 300), seed: pct('Variation', 1, 1, 100) }, `vec4 transition(vec2 uv) {
    float on = sin(progress * 3.14159), t = progress * 1.4 + p_seed * 7.3; vec2 p = (uv - 0.5) * vec2(ratio, 1.0);
    vec4 c = mix(getFrom(uv), getTo(uv), smoothstep(0.35, 0.65, progress));
    vec3 l = vec3(0.0);
    for (int i = 0; i < 4; i++) { float k = float(i) + p_seed * 3.7; vec2 o = vec2((mix(-1.1, 1.1, progress) + (n1(k) - 0.5) * 1.4) * ratio * 0.6, (n1(k + 9.0) - 0.5) * 1.2); vec2 q = (p - o) * vec2(1.0 + n1(k + 4.0), 0.45 + n1(k + 2.0) * 0.5); l += mix(p_color, p_second, n1(k + 5.0)) * exp(-dot(q, q) * (3.0 + n1(k + 6.0) * 6.0)) * (0.8 + 0.4 * sn(t * 6.0 + k)); }
    l *= 0.7 + 0.6 * fbm(p * 1.6 + t);
    return lit(c, l * pow(on, 1.3) * 1.7 * p_strength / 100.0);
  }`);

  add('film-burn', 'Film Burn', { color: col('Colour', '#ff5a14'), strength: pct('Brightness', 100, 0, 300), detail: pct('Detail', 40), seed: pct('Variation', 1, 1, 100) }, `vec4 transition(vec2 uv) {
    vec2 p = (uv - 0.5) * vec2(ratio, 1.0); float z = 1.2 + p_detail / 25.0, f = fbm(p * z + p_seed * 5.1 + vec2(progress * 0.9, -progress * 0.5));
    float side = fract(p_seed * 0.37) < 0.5 ? uv.x : 1.0 - uv.x, v = f * 0.75 + side * 0.45;
    float x = v - mix(-0.35, 1.35, progress), m = 1.0 - smoothstep(-0.03, 0.03, x);
    vec4 c = mix(getFrom(uv), getTo(uv), m);
    float hot = exp(-abs(x) * 26.0), warm = exp(-max(x, 0.0) * 6.0) * step(0.0, x) + exp(min(x, 0.0) * 11.0) * step(x, 0.0), s = p_strength / 100.0;
    return lit(c, (vec3(1.0, 0.93, 0.7) * hot * 3.0 + p_color * warm * 1.5) * s * smoothstep(0.0, 0.08, progress) * smoothstep(1.0, 0.92, progress));
  }`);

  add('flash', 'Flash', { color: col('Colour', '#ffffff'), strength: pct('Brightness', 100, 0, 300) }, `vec4 transition(vec2 uv) {
    float up = smoothstep(0.0, 0.18, progress), down = pow(1.0 - smoothstep(0.18, 1.0, progress), 2.2); vec4 c = progress < 0.18 ? getFrom(uv) : getTo(uv);
    return lit(c, p_color * up * down * 3.0 * p_strength / 100.0 * (0.7 + 0.6 * exp(-dot(uv - 0.5, uv - 0.5) * 4.0)));
  }`);

  add('lens-flare', 'Lens Flare', { color: col('Colour', '#9cc8ff'), strength: pct('Brightness', 100, 0, 300), height: pct('Height', 60) }, `vec4 transition(vec2 uv) {
    float on = sin(progress * 3.14159); vec2 p = (uv - 0.5) * vec2(ratio, 1.0), o = vec2(mix(-0.75, 0.75, progress) * ratio, p_height / 100.0 - 0.5), q = p - o;
    vec4 c = mix(getFrom(uv), getTo(uv), smoothstep(0.4, 0.6, progress));
    float r = length(q); vec3 l = p_color * (exp(-r * 5.0) * 1.6 + exp(-abs(q.y) * 90.0) * exp(-abs(q.x) * 1.6) * 1.3) + vec3(1.0) * exp(-r * 22.0) * 3.0;
    l += p_color * pow(max(0.0, 1.0 - r * 1.4), 3.0) * pow(0.5 + 0.5 * sin(atan(q.y, q.x) * 12.0 + sin(atan(q.y, q.x) * 5.0) * 2.0), 8.0);
    for (int i = 1; i < 6; i++) { float k = float(i); vec2 g = p - o * (1.0 - k * 0.45); float z = 0.04 + 0.05 * n1(k), e = length(g); l += mix(p_color, vec3(n1(k), n1(k + 3.0), n1(k + 6.0)), 0.5) * smoothstep(z, z * 0.8, e) * 0.16 + p_color * exp(-abs(e - z) * 160.0) * 0.1; }
    return lit(c, l * pow(on, 0.8) * p_strength / 100.0 + vec3(1.0) * pow(on, 14.0) * 1.8 * p_strength / 100.0);
  }`);
}
