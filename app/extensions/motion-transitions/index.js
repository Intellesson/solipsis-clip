// Transitions that hide the cut in a move of the camera. Edges are mirrored, so
// a picture pushed past its side never shows black.

const HELP = `float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 mir(vec2 p) { return 1.0 - abs(1.0 - mod(p, 2.0)); }
float go(float t, float k) { return t < 0.5 ? 0.5 * pow(2.0 * t, k) : 1.0 - 0.5 * pow(2.0 * (1.0 - t), k); }
float fast(float t, float k) { return k * pow(2.0 * min(t, 1.0 - t), k - 1.0); }
vec4 pick(vec2 p, float to) { return to < 0.5 ? getFrom(mir(p)) : getTo(mir(p)); }
`;
const pct = (label, value, min = 0, max = 100, more = {}) => ({ label, value, min, max, moves: false, ...more });
export function activate(api) {
  const add = (kind, name, params, shader) => api.transitions.add({ kind, name, category: 'Motion', params, shader: HELP + shader });
  const blur = pct('Motion Blur', 60);
  add('whip-pan', 'Whip Pan', { angle: pct('Direction', 0, -180, 180, { unit: '°' }), distance: pct('Distance', 2, 1, 5, { step: 0.5 }), blur }, `vec4 transition(vec2 uv) {
    float a = -radians(p_angle), n = max(1.0, p_distance); vec2 d = vec2(cos(a), sin(a)), way = d / max(abs(d.x), abs(d.y)); vec4 s = vec4(0.0);
    for (int i = 0; i < 40; i++) { float t = clamp(progress + (float(i) / 39.0 - 0.5) * 0.12 * p_blur / 60.0 * min(1.0, fast(progress, 3.0)), 0.0, 1.0); vec2 p = uv + way * n * go(t, 3.0) * 2.0; s += pick(p, step(0.5, t)); }
    return s / 40.0; }`);
  add('spin', 'Spin', { turns: pct('Turn', 90, -720, 720, { unit: '°' }), blur }, `vec4 transition(vec2 uv) {
    vec4 s = vec4(0.0); for (int i = 0; i < 36; i++) { float t = clamp(progress + (float(i) / 35.0 - 0.5) * 0.14 * p_blur / 60.0 * min(1.0, fast(progress, 3.0)), 0.0, 1.0), to = step(0.5, t), a = radians(p_turns) * (go(t, 3.0) - to), z = 1.0 - 0.25 * sin(t * 3.14159); vec2 q = (uv - 0.5) * vec2(ratio, 1.0) * z; q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; s += pick(q / vec2(ratio, 1.0) + 0.5, to); }
    return s / 36.0; }`);
  add('zoom-through', 'Zoom Through', { amount: pct('Zoom', 4, 1.2, 12, { step: 0.1 }), way: { label: 'Direction', type: 'choice', value: 'in', moves: false, options: [['in', 'In'], ['out', 'Out']] }, blur }, `vec4 transition(vec2 uv) {
    vec4 s = vec4(0.0); for (int i = 0; i < 36; i++) { float t = clamp(progress + (float(i) / 35.0 - 0.5) * 0.14 * p_blur / 60.0 * min(1.0, fast(progress, 3.0)), 0.0, 1.0), to = step(0.5, t), k = go(t, 3.0) - to, z = pow(p_amount, p_way < 0.5 ? -k * 2.0 : k * 2.0); s += pick((uv - 0.5) * z + 0.5, to); }
    return s / 36.0; }`);
  add('shake', 'Shake', { amount: pct('Amount', 40), speed: pct('Speed', 14, 2, 40) }, `vec4 transition(vec2 uv) {
    float on = sin(progress * 3.14159), k = p_amount / 100.0 * 0.22 * on * on, to = step(0.5, progress); vec4 s = vec4(0.0);
    for (int i = 0; i < 12; i++) { float t = progress * p_speed + float(i) * 0.03; vec2 o = vec2(sin(t * 6.1) + sin(t * 9.7 + 1.3), cos(t * 7.3) + sin(t * 11.9 + 2.1)) * 0.5 * k; s += pick((uv - 0.5) * (1.0 - k * 0.9) + 0.5 + o, to); }
    return s / 12.0; }`);
  add('glitch', 'Glitch', { amount: pct('Amount', 60), blocks: pct('Blocks', 18, 3, 80), colour: pct('Colour Split', 50) }, `vec4 transition(vec2 uv) {
    float on = 1.0 - abs(progress * 2.0 - 1.0), f = floor(progress * 22.0), row = floor(uv.y * p_blocks + h2(vec2(f, 1.0)) * 3.0), r = h2(vec2(row, f)), hit = step(1.0 - on * 0.85, r), k = p_amount / 100.0;
    vec2 p = uv; p.x += (h2(vec2(row, f + 7.0)) - 0.5) * hit * k * 0.5; vec2 cell = floor(uv * vec2(p_blocks * 0.6, p_blocks)); if (h2(cell + f) > 1.0 - on * 0.18 * k) p = fract(p + (vec2(h2(cell + f + 3.0), h2(cell + f + 5.0)) - 0.5) * 0.4);
    float to = step(0.5, progress + (h2(vec2(row, 3.0)) - 0.5) * 0.35 * on), c = p_colour / 100.0 * 0.05 * on * (0.4 + h2(vec2(f, 9.0)));
    vec4 a = pick(p + vec2(c, 0.0), to), b = pick(p, to), d = pick(p - vec2(c, 0.0), to); vec4 o = vec4(a.r, b.g, d.b, max(b.a, max(a.a, d.a)));
    float line = step(0.985, h2(vec2(floor(uv.y * 240.0), f))) * on * k; o.rgb = o.rgb * (1.0 - 0.12 * on * step(0.5, fract(uv.y * 180.0))) + line * o.a * 0.6; return min(o, vec4(o.a)); }`);
  add('cube', 'Cube', { way: { label: 'Direction', type: 'choice', value: 'left', moves: false, options: [['left', 'Left'], ['right', 'Right']] } }, `
    // A ray from the eye against two faces of a turning cube.
    vec4 transition(vec2 uv) { float dir = p_way < 0.5 ? 1.0 : -1.0, a = go(progress, 2.0) * 1.5707963 * dir, h = ratio * 0.5; vec3 e = vec3(0.0, 0.0, -2.6 - h), v = normalize(vec3((uv - 0.5) * vec2(ratio, 1.0), 2.6)); e.z -= sin(progress * 3.14159) * 0.55; vec4 out_ = vec4(0.0); float near = 1e9;
      for (int i = 0; i < 2; i++) { float b = a - float(i) * 1.5707963 * dir; vec3 n = vec3(-sin(b), 0.0, -cos(b)), x = vec3(cos(b), 0.0, -sin(b)); float k = dot(v, n); if (k >= -0.0001) continue; float t = (h - dot(e, n)) / k; vec3 q = e + v * t; vec2 p = vec2(dot(q, x) / ratio + 0.5, q.y + 0.5); if (t > 0.0 && t < near && p.x >= 0.0 && p.x <= 1.0 && p.y >= 0.0 && p.y <= 1.0) { near = t; float s = 0.35 + 0.65 * cos(b); out_ = i == 0 ? getFrom(p) : getTo(p); out_.rgb *= clamp(s, 0.0, 1.0); } }
      return out_; }`);
  add('page-turn', 'Page Turn', { angle: pct('Corner', 20, -60, 60, { unit: '°' }), radius: pct('Curl', 40, 5, 100) }, `vec4 transition(vec2 uv) {
    // The page is wrapped round a cylinder that rolls across it.
    float a = radians(p_angle), R = 0.04 + p_radius / 100.0 * 0.16, pi = 3.14159265; vec2 d = vec2(cos(a), sin(a)), p = vec2(uv.x * ratio, uv.y);
    float far = max(dot(vec2(ratio, 0.0), d), dot(vec2(ratio, 1.0), d)), near = min(dot(vec2(0.0, 0.0), d), dot(vec2(0.0, 1.0), d)), line = mix(far + R, near - R * 1.2 - 0.15, progress), x = dot(p, d) - line;
    vec4 under = getTo(uv), c;
    float shade = 1.0; if (x > R) return vec4(under.rgb * (1.0 - 0.45 * exp(-(x - R) / (R * 1.2)) * under.a), under.a);
    if (x > 0.0) { float t = asin(clamp(x / R, 0.0, 1.0)); vec2 back = p + d * ((pi - t) * R - x), front = p + d * (t * R - x); back.x /= ratio; front.x /= ratio;
      vec4 b = getFrom(back); if (back.x >= 0.0 && back.x <= 1.0 && back.y >= 0.0 && back.y <= 1.0) { b.rgb = mix(b.rgb, vec3(b.a), 0.72) * (0.55 + 0.45 * cos(t * 0.9)); return b + under * (1.0 - b.a); }
      c = getFrom(front); c.rgb *= 0.55 + 0.45 * cos(t); return c + under * (1.0 - c.a); }
    vec2 back = p + d * (pi * R - 2.0 * x); back.x /= ratio; if (back.x >= 0.0 && back.x <= 1.0 && back.y >= 0.0 && back.y <= 1.0) { vec4 b = getFrom(back); b.rgb = mix(b.rgb, vec3(b.a), 0.72) * 0.94; return b + getFrom(uv) * (1.0 - b.a); }
    return getFrom(uv); }`);
}
