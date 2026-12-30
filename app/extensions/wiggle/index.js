// Wiggle: a clip moves by itself. Worked out from the time, never by chance, so
// an export is the preview.
const n = (label, value, min, max, more = {}) => ({ label, value, min, max, ...more });
const SMOOTH = `
float r1(float i, float k) { return hash(vec2(i * 0.731 + k * 13.7, k * 7.31 + i * 0.217)) * 2.0 - 1.0; }
float drift(float t, float k) { float i = floor(t), f = t - i, u = p_way > 2.5 ? step(0.5, f) : f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(r1(i, k), r1(i + 1.0, k), u); }
float wig(float t, float k) { return p_way > 1.5 ? drift(t, k) : drift(t, k) * 0.7 + drift(t * 2.3 + 11.0, k + 5.0) * (p_way > 0.5 ? 0.1 : 0.3); }`;
export function activate(api) {
  api.effects.add({
    kind: 'wiggle', name: 'Wiggle', category: 'Distort',
    params: {
      way: { label: 'Way', type: 'choice', value: 'hand', options: [['hand', 'Hand-Held'], ['drift', 'Drift'], ['shake', 'Shake'], ['jitter', 'Jitter']], moves: false }, x: n('Across', 14, 0, 500, { unit: 'px' }), y: n('Up and Down', 14, 0, 500, { unit: 'px' }), turn: n('Turn', 0.6, 0, 90, { unit: '°', step: 0.1 }), size: n('Size', 0, 0, 100, { unit: '%' }),
      speed: n('Speed', 1, 0.05, 20, { step: 0.05, tip: 'Moves a second', moves: false }), seed: n('Variation', 1, 1, 100, { moves: false, tip: 'Clips with the same number move together' }), zoom: n('Zoom In', 0, 0, 100, { unit: '%', tip: 'Keeps the edges out of sight' }),
    },
    spread: (p, [w, h]) => Math.max(p.x, p.y) + ((p.turn / 57.3) * Math.max(w, h)) / 2 + (Math.max(w, h) * (p.size + p.zoom)) / 200,
    passes: [`${SMOOTH}
vec4 effect(vec2 uv) {
  float t = u_time * p_speed + p_seed * 37.0, a = wig(t, 3.0) * p_turn / 57.29578, z = (1.0 + wig(t, 4.0) * p_size / 100.0) * (1.0 + p_zoom / 100.0);
  vec2 q = (uv - 0.5) * u_size / u_scale; q -= vec2(wig(t, 1.0) * p_x, wig(t, 2.0) * p_y); q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q / max(z, 0.01);
  vec2 at = q * u_scale / u_size + 0.5; return at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 ? vec4(0.0) : texture(u_src, at);
}`],
  });
  api.menus.add({ path: 'E&xtensions/&Wiggle', label: '&Add to Clip', command: 'effect.wiggle' });
}
