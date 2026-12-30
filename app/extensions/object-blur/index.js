// Object Blur: hides a box or an oval of the picture. Tracking moves it with
// what it hides (track, read by extensions/tracking).

import { ed, changed, selectedClips } from '/js/editor.js';
import { valueAt, withValue } from '/js/model.js';
import { sizeOf } from '/js/render.js';
import { addEffect } from '/js/apply.js';

// How far inside the shape a place is, 0 to 1 over its soft edge.
const AREA = `
float area(vec2 uv) { vec2 q = own(uv), full = u_size * (1.0 - 2.0 * u_room), d = vec2(q.x * 100.0 - p_x, 100.0 - q.y * 100.0 - p_y) / 100.0 * full; float a = radians(p_angle); d = vec2(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a));
  vec2 r = vec2(p_w, p_h) / 200.0 * full; if (r.x < 0.5 || r.y < 0.5) return p_outside; float f = max(1.0, p_feather * u_scale), s = p_shape < 0.5 ? (length(d / r) - 1.0) * min(r.x, r.y) : max(abs(d.x) - r.x, abs(d.y) - r.y);
  float v = clamp(0.5 - s / f, 0.0, 1.0); return mix(v, 1.0 - v, p_outside); }`;
const blur = (way, from) => `vec4 effect(vec2 uv) { float r = p_style < 0.5 ? p_amount * u_scale : 0.0; if (r < 0.3) return texture(${from}, uv); vec4 s = vec4(0.0); float w = 0.0; for (int i = -24; i <= 24; i++) { float t = float(i) / 24.0, g = exp(-t * t * 3.0); s += texture(${from}, clamp(uv + ${way} * r * t * 1.6 / u_size, u_room, 1.0 - u_room)) * g; w += g; } return s / w; }`;
export function activate(api) {
  const pct = (label, value, min = -50, max = 150) => ({ label, unit: '%', value, min, max, step: 0.1 });
  api.effects.add({
    kind: 'object-blur', name: 'Object Blur', category: 'Blur & Sharpen',
    params: {
      style: { label: 'Hidden By', type: 'choice', value: 'blur', moves: false, options: [['blur', 'Blur'], ['squares', 'Squares'], ['color', 'Colour']] }, amount: { label: 'Amount', unit: 'px', value: 40, min: 1, max: 300, when: (p) => p.style !== 'color' }, color: { label: 'Colour', type: 'color', value: '#000000', when: (p) => p.style === 'color' },
      shape: { label: 'Shape', type: 'choice', value: 'oval', moves: false, options: [['oval', 'Oval'], ['box', 'Box']] }, x: pct('Centre X', 50), y: pct('Centre Y', 50), w: pct('Width', 25, 0, 200), h: pct('Height', 25, 0, 200), angle: { label: 'Angle', unit: '°', value: 0, min: -180, max: 180 }, feather: { label: 'Soft Edge', unit: 'px', value: 20, min: 0, max: 300 },
      outside: { label: 'All But This', type: 'check', value: false, moves: false, tip: 'Hides everything outside the shape' },
    },
    points: [['x', 'y', '']],
    passes: [blur('vec2(1.0, 0.0)', 'u_src'), blur('vec2(0.0, 1.0)', 'u_last'), `${AREA}
      vec4 effect(vec2 uv) { float a = area(uv); vec4 c = texture(u_src, uv); if (a <= 0.0) return c; vec4 b = texture(u_last, uv);
        if (p_style > 1.5) b = vec4(p_color, 1.0) * c.a; else if (p_style > 0.5) { vec2 g = vec2(max(2.0, p_amount * u_scale)) / u_size, o = u_room + vec2(p_x, 100.0 - p_y) / 100.0 * (1.0 - 2.0 * u_room), m = (floor((uv - o) / g) + 0.5) * g + o; b = vec4(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) b += texture(u_src, clamp(m + vec2(i, j) * g * 0.3, u_room, 1.0 - u_room)) / 9.0; }
        return mix(c, b, a); }`],
    // What Tracking needs: the area's corners, and how to move it: k, sizes against the start; turn, degrees.
    track: {
      way: 'turn',
      area: (v, [w, h]) => { const cx = (v('x') * w) / 100, cy = (v('y') * h) / 100, a = (v('angle') * Math.PI) / 180, X = (v('w') * w) / 200, Y = (v('h') * h) / 200; return [[-X, -Y], [X, -Y], [X, Y], [-X, Y]].map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]); },
      move: (v, [w, h], m) => { const [x, y] = m.to((v('x') * w) / 100, (v('y') * h) / 100); return { x: (x / w) * 100, y: (y / h) * 100, ...(m.k && { w: v('w') * m.k, h: v('h') * m.k, angle: v('angle') + m.turn }) }; },
    },
  });
  // A corner to size and turn it by.
  api.stage.handles('object-blur', (clip, time) => clip.effects.filter((e) => e.on && e.kind === 'object-blur' && (e.id === ed.effect || clip.effects.filter((o) => o.kind === 'object-blur').length === 1)).map((e) => {
    const [w, h] = sizeOf(ed.project, clip, time), v = (k) => valueAt(e.params[k], time), cx = (v('x') * w) / 100, cy = (v('y') * h) / 100, a = (v('angle') * Math.PI) / 180, X = (v('w') * w) / 200, Y = (v('h') * h) / 200;
    return { x: cx + X * Math.cos(a) - Y * Math.sin(a), y: cy + X * Math.sin(a) + Y * Math.cos(a), to: [cx, cy], shape: 'dot', name: 'Size', label: 'Object Blur Size', set(px, py, ev) {
      const dx = px - cx, dy = py - cy, put = (k, q) => { e.params[k] = withValue(e.params[k], time, Math.round(q * 100) / 100); };
      if (ev?.altKey) { put('angle', ((Math.atan2(dy, dx) - Math.atan2(Y, X)) * 180) / Math.PI); return; }
      put('w', (Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) * 200) / w); put('h', (Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) * 200) / h);
    } };
  }));
  api.commands.add('object-blur.add', () => { addEffect('object-blur'); changed('style'); }, { label: 'Blur an &Object', menu: 'E&xtensions/&Object Blur', enabled: () => selectedClips().length > 0 });
}
