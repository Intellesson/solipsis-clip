// Draws what sim.js works out, on the graphics card: each particle a square with
// its shape cut out of it by distance, so it is sharp at any size.

import { STRIDE, LINE } from './sim.js';

export const SHAPES = [['soft', 'Soft Dot'], ['dot', 'Dot'], ['puff', 'Puff of Smoke'], ['flame', 'Lick of Flame'], ['square', 'Square'], ['triangle', 'Triangle'], ['hexagon', 'Hexagon'], ['star', 'Star'], ['glint', 'Glint'], ['ring', 'Ring'], ['bubble', 'Bubble'], ['snowflake', 'Snowflake'], ['heart', 'Heart'], ['leaf', 'Leaf'], ['confetti', 'Confetti'], ['line', 'Line'], ['text', 'Letters'], ['picture', 'Picture'], ['none', 'None']];
const VS = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 c; layout(location=3) in vec4 i; layout(location=4) in vec4 m; uniform vec2 u_size; uniform float u_kind, u_t; out vec2 v; out vec4 v_c, v_i, v_m; out float v_px;
void main() { v = q * 1.08; v_c = c; v_i = i; v_m = m; v_px = a.z; float s = sin(a.w), k = cos(a.w); vec2 p = v * a.z * 0.5 * vec2(m.x, 1.0); p = vec2(p.x * k - p.y * s, p.x * s + p.y * k) + a.xy; gl_Position = vec4(p / u_size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; in vec2 v; in vec4 v_c, v_i, v_m; in float v_px; uniform float u_kind, u_t, u_add, u_cells, u_scale; uniform sampler2D u_tex; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0)), f.x), f.y); }
float fbm(vec2 p) { return n(p) * 0.5 + n(p * 2.03 + 3.1) * 0.27 + n(p * 4.1 + 7.7) * 0.15 + n(p * 8.3) * 0.08; }
float poly(vec2 p, float k) { float a = atan(p.x, -p.y), r = 6.2831853 / k; return cos(floor(0.5 + a / r) * r - a) * length(p) / cos(r * 0.5) ; }
// 0 in the middle, 1 at the edge.
float dist(vec2 p) {
  if (u_kind < 1.5) return length(p);
  if (u_kind < 4.5) return max(abs(p.x), abs(p.y)) * 1.12;
  if (u_kind < 5.5) return poly(p + vec2(0.0, -0.15), 3.0) * 0.98;
  if (u_kind < 6.5) return poly(p, 6.0) * 1.02;
  if (u_kind < 7.5) { float a = atan(p.x, -p.y), r = 6.2831853 / 5.0; a = abs(mod(a + r * 0.5, r) - r * 0.5); vec2 q = length(p) * vec2(sin(a), cos(a)); vec2 e = vec2(sin(r * 0.5), cos(r * 0.5)) * 0.45, t = vec2(0.0, 1.0); vec2 d = e - t; return 1.0 + ((q.x - t.x) * d.y - (q.y - t.y) * d.x) / length(d) * -1.7; }
  if (u_kind < 8.5) { p = abs(p); return min(1.4, pow(pow(p.x, 0.45) + pow(p.y, 0.45), 2.2)); }
  if (u_kind < 11.5 && u_kind > 10.5) { float a = atan(p.y, p.x), r = length(p), s = 1.0471976; a = abs(mod(a, s) - s * 0.5); vec2 q = r * vec2(cos(a), sin(a)); float d = q.y - 0.055; d = min(d, abs(dot(q - vec2(0.55, 0.0), vec2(-0.866, 0.5))) + max(0.0, length(q - vec2(0.55, 0.0)) - 0.34) - 0.045); d = min(d, abs(dot(q - vec2(0.3, 0.0), vec2(-0.866, 0.5))) + max(0.0, length(q - vec2(0.3, 0.0)) - 0.22) - 0.04); return 1.0 + max(d, r - 1.0) * 6.0; }
  if (u_kind < 12.5) { p = vec2(abs(p.x), -p.y + 0.28) * 0.92; float d = p.x + p.y > 1.0 ? sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - 0.3535 : sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y); return 1.0 + d * 2.0; }
  if (u_kind < 13.5) { float w = (1.0 - p.x * p.x) * 0.42; return abs(p.y - 0.08 * sin(p.x * 3.0)) / max(w, 0.001); }
  if (u_kind < 14.5) { float f = 0.25 + 0.75 * abs(cos(u_t * (3.0 + v_m.y * 6.0) + v_m.y * 40.0)); return max(abs(p.x) * 1.15, abs(p.y) / (0.6 * f)); }
  return max(abs(p.x), abs(p.y) / 0.12);
}
void main() {
  vec2 p = v; float soft = v_i.a, a, r = length(p); vec3 k = mix(v_i.rgb, v_c.rgb, smoothstep(0.0, 0.85, r));
  if (u_kind < 0.5) { a = exp(-r * r * mix(7.0, 3.2, soft)) * smoothstep(1.0, 0.75, r); }
  else if (u_kind > 1.5 && u_kind < 2.5) { float f = fbm(p * 1.7 + v_m.y * 91.0); float e = fbm(p * 1.1 + v_m.y * 37.0 + 5.0) - 0.5; a = smoothstep(1.0, mix(0.55, 0.05, soft), r * 1.12 + e * 0.9) * mix(0.35, 1.0, smoothstep(0.25, 0.7, f)); k *= 0.82 + 0.36 * f - 0.14 * p.y; }
  else if (u_kind > 2.5 && u_kind < 3.5) { vec2 q = p; q.x += (n(vec2(p.y * 2.2 + u_t * 5.0 + v_m.y * 60.0, v_m.y * 9.0)) - 0.5) * 0.7 * (0.6 - p.y * 0.4); float w = mix(0.12, 0.72, smoothstep(-1.0, 0.55, q.y)) * smoothstep(1.0, 0.45, q.y); float d = abs(q.x) / max(w, 0.01) + max(0.0, -0.75 - q.y) * 3.0; a = smoothstep(1.0, mix(0.7, 0.0, soft), d) * (0.6 + 0.4 * fbm(p * 2.0 + vec2(v_m.y * 50.0, u_t * 6.0))); k = mix(v_i.rgb, v_c.rgb, clamp(d * 1.2 - (q.y + 0.2) * 0.5, 0.0, 1.0)); }
  else if (u_kind > 8.5 && u_kind < 9.5) { float w = mix(0.06, 0.4, soft), aa = 2.5 / v_px; a = 1.0 - smoothstep(w * 0.4, w + aa, abs(r - 0.82)); }
  else if (u_kind > 9.5 && u_kind < 10.5) { float aa = 2.5 / v_px; a = (1.0 - smoothstep(0.96 - aa, 0.96, r)) * (0.07 + 0.75 * pow(r, 5.0)); float g = exp(-dot(p - vec2(-0.38, -0.42), p - vec2(-0.38, -0.42)) * 45.0) + 0.4 * exp(-dot(p - vec2(0.42, 0.45), p - vec2(0.42, 0.45)) * 70.0); k = mix(k, 0.6 + 0.4 * cos(vec3(0.0, 2.1, 4.2) + p.y * 4.0 + p.x * 2.0 + v_m.y * 6.0), 0.35 * r) + g; a = min(1.0, a + g); }
  else if (u_kind > 15.5) { vec2 t = p * 0.5 + 0.5; if (t.x < 0.0 || t.y < 0.0 || t.x > 1.0 || t.y > 1.0) discard; vec4 s = texture(u_tex, vec2((t.x + v_m.z) / u_cells, t.y)); a = s.a; k = u_kind < 16.5 ? v_c.rgb : s.rgb / max(s.a, 0.001) * v_c.rgb; }
  else { float d = dist(p), aa = 2.5 / max(v_px, 1.0); a = 1.0 - smoothstep(1.0 - max(soft, aa) * (1.0 - step(0.999, 0.0)), 1.0, d); if (u_kind > 13.5 && u_kind < 14.5) k *= 0.75 + 0.45 * abs(cos(u_t * (3.0 + v_m.y * 6.0) + v_m.y * 40.0)); if (u_kind > 12.5 && u_kind < 13.5) k *= 0.82 + 0.3 * smoothstep(0.0, 0.05, abs(p.y - 0.08 * sin(p.x * 3.0))); }
  a = clamp(a * v_c.a, 0.0, 1.0); if (a < 0.002) discard; k = clamp(k, 0.0, 1.0); o = u_add > 0.5 ? vec4(k * a, a * max(k.r, max(k.g, k.b))) : vec4(k * a, a);
}`;
const LV = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 c; uniform vec2 u_size; out float v_y, v_w; out vec4 v_c;
void main() { vec2 p = a.xy, e = a.zw, d = e - p; float l = max(length(d), 0.0001); d /= l; float s = q.x * 0.5 + 0.5, w = mix(b.x, b.y, s), wide = max(w, 1.0) * 0.5 + 1.0; vec2 r = mix(p, e, s) + vec2(-d.y, d.x) * q.y * wide + d * q.x * min(0.6, l); v_y = q.y * wide; v_w = w; v_c = vec4(b.zw, c.x, mix(c.y, c.z, s) * min(1.0, w)); gl_Position = vec4(r / u_size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }`;
const LF = `#version 300 es
precision highp float; in float v_y, v_w; in vec4 v_c; uniform float u_add, u_soft; out vec4 o; void main() { float h = max(v_w, 1.0) * 0.5, d = abs(v_y), a = mix(1.0 - smoothstep(h - 0.5, h + 0.5, d), exp(-d * d / (h * h) * 3.0), u_soft) * v_c.a; if (a < 0.002) discard; o = u_add > 0.5 ? vec4(v_c.rgb * a, a * max(v_c.r, max(v_c.g, v_c.b))) : vec4(v_c.rgb * a, a); }`;

let gl = null, dots, lines, quad, data, tex, texOf = null, canvas;
function begin() {
  canvas = new OffscreenCanvas(16, 16);
  gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('No graphics card to draw particles with.');
  const make = (v, f) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return { p, u: (n) => gl.getUniformLocation(p, n) }; };
  dots = make(VS, FS); lines = make(LV, LF);
  quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); data = gl.createBuffer(); tex = gl.createTexture(); texOf = null;
  canvas.addEventListener('webglcontextlost', () => { gl = null; });
}
// w by h: what to draw on; k: its pixels to one of the project's.
export function drawAll(sim, d, t, w, h, k, picture) {
  if (!gl || gl.isContextLost()) begin();
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND);
  const add = d.mode === 'add';
  if (add) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const batch = (prog, b, stride, n4) => { gl.useProgram(prog.p); gl.uniform2f(prog.u('u_size'), w / k, h / k); gl.uniform1f(prog.u('u_add'), add ? 1 : 0); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, data); gl.bufferData(gl.ARRAY_BUFFER, b.a.subarray(0, b.n * stride), gl.STREAM_DRAW); for (let i = 0; i < 4; i++) { if (i >= n4) { gl.disableVertexAttribArray(i + 1); continue; } gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, stride * 4, i * 16); gl.vertexAttribDivisor(i + 1, 1); } };
  const shape = (b, kind) => {
    if (!b.n || kind === 'none') return;
    batch(dots, b, STRIDE, 4);
    gl.uniform1f(dots.u('u_kind'), Math.max(0, SHAPES.findIndex(([v]) => v === kind))); gl.uniform1f(dots.u('u_t'), t); gl.uniform1f(dots.u('u_scale'), k); gl.uniform1f(dots.u('u_cells'), picture?.cells || 1);
    if (['text', 'picture'].includes(kind)) { if (!picture) return; gl.bindTexture(gl.TEXTURE_2D, tex); if (texOf !== picture.canvas) { texOf = picture.canvas; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texOf); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); } }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n);
  };
  shape(sim.sub, d.sub_shape);
  if (sim.lines.n) { batch(lines, sim.lines, LINE, 3); gl.uniform1f(lines.u('u_soft'), d.shape === 'soft' ? 0.6 : 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.lines.n); }
  shape(sim.main, d.shape);
  return canvas;
}
