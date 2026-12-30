// Wipes whose edge is a drawing: noise, brush strokes, bands, cells.

const HELP = `float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0)), f.x), f.y); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return s; }
float easy(float t) { return t * t * (3.0 - 2.0 * t); }
// How far along the way it goes a place is, 0 to 1, and how far across.
vec2 along(vec2 uv, float deg) { float a = -radians(deg); vec2 p = (uv - 0.5) * vec2(ratio, 1.0), d = vec2(cos(a), sin(a)); return vec2(dot(p, d) / (abs(d.x) * ratio + abs(d.y)) + 0.5, dot(p, vec2(-d.y, d.x))); }
`;
const pct = (label, value, min = 0, max = 100, more = {}) => ({ label, value, min, max, moves: false, ...more });
const col = (label, value) => ({ label, type: 'color', value, moves: false }), way = pct('Direction', 0, -180, 180, { unit: '°' }), seed = pct('Variation', 1, 1, 100);
export function activate(api) {
  const add = (kind, name, params, shader) => api.transitions.add({ kind, name, category: 'Shapes', params, shader: HELP + shader });
  add('ink', 'Ink', { drops: pct('Drops', 5, 1, 12), detail: pct('Detail', 50), softness: pct('Softness', 10), seed }, `vec4 transition(vec2 uv) {
    vec2 p = (uv - 0.5) * vec2(ratio, 1.0); vec2 w = vec2(fbm(p * 2.5 + p_seed), fbm(p * 2.5 + p_seed + 40.0)) - 0.5; float best = 9.0, n = floor(p_drops);
    for (int i = 0; i < 12; i++) { if (float(i) >= n) break; vec2 k = vec2(float(i), p_seed); vec2 o = i == 0 ? vec2(0.0) : (vec2(h2(k), h2(k + 9.0)) - 0.5) * vec2(ratio, 1.0) * 0.95; best = min(best, length(p - o + w * 0.35 * (0.4 + p_detail / 60.0)) + h2(k + 5.0) * 0.25); }
    float v = best + (fbm(p * (5.0 + p_detail / 6.0) + p_seed * 2.0) - 0.5) * 0.28 * p_detail / 50.0, s = 0.004 + p_softness / 100.0 * 0.2, at = mix(-0.25, 0.55 + 0.35 * max(1.0, ratio), pow(progress, 1.35));
    return mix(getFrom(uv), getTo(uv), 1.0 - smoothstep(at - s, at + s, v)); }`);
  add('brush-wipe', 'Brush', { angle: way, strokes: pct('Strokes', 5, 1, 14), bristles: pct('Bristles', 60), seed }, `vec4 transition(vec2 uv) {
    vec2 q = along(uv, p_angle); float n = floor(p_strokes), y = (q.y / max(1.0, ratio) + 0.5) * n + (fbm(vec2(q.x * 2.0, p_seed)) - 0.5) * 0.7, row = clamp(floor(y), 0.0, n - 1.0), f = y - row, back = mod(row, 2.0), x = back > 0.5 ? 1.0 - q.x : q.x;
    float start = row / n * 0.55, t = clamp((progress - start) / 0.45, 0.0, 1.0), hair = fbm(vec2(x * 3.0, y * 34.0 + p_seed * 7.0)), end = easy(t) * 1.5 - 0.25;
    float v = x + (hair - 0.5) * 0.55 * p_bristles / 100.0 + pow(abs(f - 0.5) * 2.0, 4.0) * 0.08; return mix(getFrom(uv), getTo(uv), max(1.0 - smoothstep(end - 0.012, end + 0.012, v), step(0.999, progress))); }`);
  add('colour-bands', 'Colour Bands', { angle: pct('Direction', 20, -180, 180, { unit: '°' }), one: col('First Colour', '#ff3d6e'), two: col('Second Colour', '#ffc93c'), three: col('Third Colour', '#2ec4ff'), width: pct('Width', 40) }, `vec4 transition(vec2 uv) {
    float x = along(uv, p_angle).x, w = 0.04 + p_width / 100.0 * 0.3, a = easy(progress) * (1.0 + w * 3.0), px = 0.0015; vec4 c = getFrom(uv);
    c = mix(c, vec4(p_one, 1.0), 1.0 - smoothstep(a - px, a + px, x)); c = mix(c, vec4(p_two, 1.0), 1.0 - smoothstep(a - w - px, a - w + px, x)); c = mix(c, vec4(p_three, 1.0), 1.0 - smoothstep(a - w * 2.0 - px, a - w * 2.0 + px, x)); return mix(c, getTo(uv), 1.0 - smoothstep(a - w * 3.0 - px, a - w * 3.0 + px, x)); }`);
  add('slices', 'Slices', { count: pct('Slices', 9, 2, 40), angle: pct('Slant', 15, -60, 60, { unit: '°' }), stagger: pct('Stagger', 60) }, `vec4 transition(vec2 uv) {
    float s = (uv.x - 0.5) * ratio + (uv.y - 0.5) * tan(radians(p_angle)), n = floor(p_count), w = ratio / n, i = floor(s / w + n * 0.5), g = p_stagger / 100.0 * 0.7, d = clamp(i / n, 0.0, 1.0) * g, t = easy(clamp((progress - d) / (1.0 - g), 0.0, 1.0)), up = mod(i, 2.0) < 0.5 ? 1.0 : -1.0; vec2 a = uv + vec2(0.0, up * t), b = uv - vec2(0.0, up * (1.0 - t)); return getFrom(a) + getTo(b); }`);
  add('hexagons', 'Hexagons', { size: pct('Size', 12, 3, 50), angle: way, spread: pct('Spread', 50) }, `vec4 transition(vec2 uv) {
    vec2 p = (uv - 0.5) * vec2(ratio, 1.0) / (p_size / 100.0), r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(p, r) - h, b = mod(p - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b, id = p - g; vec2 k = abs(g); float d = max(dot(k, normalize(r)), k.x) * 2.0;
    vec2 at = id * p_size / 100.0 / vec2(ratio, 1.0) + 0.5; float s = 0.15 + p_spread / 100.0 * 0.6, v = along(at, p_angle).x * (1.0 - s * 0.6) + h2(id) * s * 0.2, t = clamp((progress * (1.0 + s) - v) / s, 0.0, 1.0); return mix(getFrom(uv), getTo(uv), 1.0 - smoothstep(t * 1.12 - 0.05, t * 1.12, d + 0.0001) * step(t, 0.9999)); }`);
  add('blinds', 'Blinds', { count: pct('Blinds', 10, 2, 60), angle: way, softness: pct('Softness', 5) }, `vec4 transition(vec2 uv) { float x = fract(along(uv, p_angle).x * floor(p_count)), s = 0.01 + p_softness / 100.0, e = progress * (1.0 + s * 2.0) - s; return mix(getFrom(uv), getTo(uv), 1.0 - smoothstep(e - s, e + s, x)); }`);
  add('burning-paper', 'Burning Paper', { fire: col('Fire', '#ff7a1a'), burnt: col('Char', '#1a0f08'), detail: pct('Detail', 45), seed }, `vec4 transition(vec2 uv) {
    vec2 p = (uv - 0.5) * vec2(ratio, 1.0); float v = fbm(p * (2.0 + p_detail / 15.0) + p_seed * 3.3) * 0.8 + length(p) * 0.25, x = v - mix(0.02, 1.0, progress); if (progress <= 0.0) return getFrom(uv); if (progress >= 1.0) return getTo(uv);
    vec4 a = getFrom(uv), c = x < 0.0 ? getTo(uv) : a; float black = exp(-max(x, 0.0) * 16.0) * step(0.0, x), hot = exp(-abs(x - 0.012) * 130.0) * step(0.0, x), glow = exp(-abs(x) * 28.0); c.rgb = mix(c.rgb, p_burnt * a.a, black); c.rgb += (p_fire * hot * 1.8 + vec3(1.0, 0.85, 0.45) * pow(hot, 3.0) + p_fire * glow * 0.35) * max(a.a, c.a); return min(c, vec4(max(c.a, 0.0))); }`);
}
