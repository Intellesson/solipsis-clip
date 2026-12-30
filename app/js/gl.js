// Effects and transitions on the graphics card (WebGL 2). A picture goes in, is
// worked on in half floats with its transparency multiplied in, and comes out
// on a canvas to be laid on the frame. The preview and the export both come
// through here, so they match.
//
// An effect is { name, category, params, passes, pre?, frames?, spread? }:
//   params: { key: { label, type: 'number' | 'color' | 'check' | 'choice' | 'point', value, min, max, step, options } }
//   passes: [GLSL], run in turn. Each defines `vec4 effect(vec2 uv)` and may read
//     u_src     the picture as the effect before left it
//     u_last    what the pass before gave (the first: the same as u_src)
//     u_orig    the clip's original picture
//     u_before, u_after   the neighbouring pictures, worked on as far as u_src
//               (only with frames: true; u_near says whether they are there)
//     u_size (pixels), u_scale (1 at full size), u_time (seconds), and each
//     setting as p_<key> (float, vec3 for a colour, vec2 for a point).
//   tables(params): { u_name: { key, w, h, data } }, numbers a pass can look up: a
//     Float32Array of w * h * 4, kept by its key. The pass declares `uniform sampler2D u_name;`.
//   pre: [GLSL], the same, run on the original before any other effect.
//   spread(params, [w, h], clip, time): how far, in the clip's pixels, it reaches past the picture's
//     edges; the picture then has that much room round it, and own(uv) says
//     where in the picture itself a place is.
// A transition is { name, params, shader } with `vec4 transition(vec2 uv)`,
// getFrom(uv), getTo(uv), progress and ratio, as gl-transitions has it.

const HEAD = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o_color;
uniform sampler2D u_src, u_last, u_orig, u_before, u_after;
uniform vec2 u_size, u_room; uniform float u_scale, u_time, u_near;
// Where in the clip's own picture uv is: 0 to 1, whatever room is round it.
vec2 own(vec2 uv) { return (uv - u_room) / (1.0 - 2.0 * u_room); }
vec4 flat_(vec4 c) { return c.a > 0.0001 ? vec4(c.rgb / c.a, c.a) : vec4(0.0); }
vec4 mult_(vec4 c) { return vec4(c.rgb * c.a, c.a); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec2 chroma(vec3 c) { float y = luma(c); return vec2((c.b - y) / 1.8556, (c.r - y) / 1.5748); }
vec3 fromYC(float y, vec2 c) { float r = y + 1.5748 * c.y, b = y + 1.8556 * c.x; return vec3(r, (y - 0.2126 * r - 0.0722 * b) / 0.7152, b); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;
const VERT = `#version 300 es
in vec2 a_at; out vec2 v_uv; void main() { v_uv = a_at * 0.5 + 0.5; gl_Position = vec4(a_at, 0.0, 1.0); }`;
const TRANS = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o_color;
uniform sampler2D u_from, u_to; uniform float progress, ratio;
vec4 getFrom(vec2 uv) { return uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ? vec4(0.0) : texture(u_from, uv); }
vec4 getTo(vec2 uv) { return uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ? vec4(0.0) : texture(u_to, uv); }
`;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) / 255 || 0);

export class Gpu {
  constructor() {
    this.canvas = new OffscreenCanvas(16, 16);
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('The graphics card is not available for effects.');
    this.float = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.programs = new Map(); this.pool = []; this.errors = new Map();
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  program(source) {
    if (this.programs.has(source)) return this.programs.get(source);
    const gl = this.gl, p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, source]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const why = gl.getShaderInfoLog(s); this.programs.set(source, null); throw new Error(`Shader: ${why}`); }
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'a_at');
    gl.linkProgram(p);
    const made = { p, at: new Map() };
    this.programs.set(source, made);
    return made;
  }
  texture(w, h) {
    const gl = this.gl, i = this.pool.findIndex((t) => t.w === w && t.h === h);
    if (i >= 0) return this.pool.splice(i, 1)[0];
    const t = { w, h, tex: gl.createTexture(), fb: gl.createFramebuffer() };
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, this.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return t;
  }
  free(...list) {
    for (const t of new Set(list)) if (t && !this.pool.includes(t)) this.pool.push(t);
    while (this.pool.length > 14) { const t = this.pool.shift(); this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fb); }
  }
  // A canvas or picture as a texture, w by h.
  upload(image, w, h) {
    const gl = this.gl;
    this.up ||= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.up);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const out = this.texture(w, h);
    this.draw(`${HEAD}void main() { o_color = texture(u_src, v_uv); }`, { u_src: { tex: this.up } }, {}, out);
    return out;
  }
  draw(source, textures, values, out) {
    const gl = this.gl, prog = this.program(source);
    if (!prog) throw new Error('That shader does not compile.');
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null);
    gl.viewport(0, 0, out ? out.w : this.canvas.width, out ? out.h : this.canvas.height);
    const at = (n) => { if (!prog.at.has(n)) prog.at.set(n, gl.getUniformLocation(prog.p, n)); return prog.at.get(n); };
    let unit = 0;
    for (const [n, t] of Object.entries(textures)) {
      if (!t || at(n) === null) continue;
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(at(n), unit++);
    }
    gl.activeTexture(gl.TEXTURE0);
    for (const [n, v] of Object.entries(values)) {
      if (at(n) === null) continue;
      if (Array.isArray(v)) gl[`uniform${v.length}f`](at(n), ...v); else gl.uniform1f(at(n), Number(v));
    }
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // The settings as uniforms, and their declarations.
  settings(def, params) {
    const values = {};
    let text = '';
    for (const [k, d] of Object.entries(def.params || {})) {
      if (d.preview) continue;   // for the backdrop, not the picture
      const v = params[k] ?? d.value;
      text += `uniform ${d.type === 'color' ? 'vec3' : d.type === 'point' ? 'vec2' : 'float'} p_${k};\n`;
      values[`p_${k}`] = d.type === 'color' ? rgb(v) : d.type === 'choice' ? Math.max(0, d.options.findIndex((o) => o[0] === v)) : v === true ? 1 : v === false ? 0 : v;
    }
    return { values, text };
  }
  table({ key, w, h, data }) {
    this.tables ||= new Map();
    let t = this.tables.get(key);
    if (!t) {
      const gl = this.gl; t = { tex: gl.createTexture() };
      gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      if (this.tables.size > 15) { const [old, o] = this.tables.entries().next().value; gl.deleteTexture(o.tex); this.tables.delete(old); }
    } else this.tables.delete(key);
    this.tables.set(key, t);   // the last used is the last to go
    return t;
  }
  passes(list, def, params, tex, info, near = {}) {
    const { values, text } = this.settings(def, params), tables = def.tables ? Object.fromEntries(Object.entries(def.tables(params)).map(([k, v]) => [k, this.table(v)])) : {};
    let last = tex.src;
    for (const body of list) {
      const out = this.texture(info.w, info.h);
      this.draw(`${HEAD}${text}${body}\nvoid main() { o_color = effect(v_uv); }`,
        { ...tables, u_src: tex.src, u_orig: tex.orig, u_last: last, u_before: near.before || tex.src, u_after: near.after || tex.src },
        { ...values, u_size: [info.w, info.h], u_room: info.room || [0, 0], u_scale: info.scale, u_time: info.time, u_near: near.before || near.after ? 1 : 0 }, out);
      if (last !== tex.src) this.free(last);
      last = out;
    }
    return last;
  }
  // Runs effects over pictures: images is { now, before?, after? } (canvases, w
  // by h); list is [{ def, params }]. Returns the canvas holding the result,
  // good until the next call.
  run(images, list, w, h, info) {
    const all = { ...info, w, h }, neighbours = list.some((e) => e.def.frames), runs = [];
    for (const k of neighbours ? ['now', 'before', 'after'] : ['now']) {
      if (!images[k]) continue;
      const orig = this.upload(images[k], w, h);
      let src = orig;
      for (const e of list) if (e.def.pre) { const out = this.passes(e.def.pre, e.def, e.params, { src, orig }, all); if (src !== orig) this.free(src); src = out; }
      runs.push({ k, orig, src });
    }
    const now = runs[0], lastNear = list.findLastIndex((e) => e.def.frames);
    list.forEach((e, i) => {
      const near = e.def.frames ? { before: runs.find((r) => r.k === 'before')?.src, after: runs.find((r) => r.k === 'after')?.src } : {};
      const outs = runs.map((r) => (r === now || i < lastNear ? this.passes(e.def.passes, e.def, e.params, r, all, r === now ? near : {}) : r.src));
      runs.forEach((r, n) => { if (outs[n] !== r.src) { if (r.src !== r.orig) this.free(r.src); r.src = outs[n]; } });
    });
    this.show(now.src, w, h);
    this.free(...runs.flatMap((r) => [r.src, r.orig]));
    return this.canvas;
  }
  show(tex, w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.draw(`${HEAD}void main() { o_color = clamp(texture(u_src, v_uv), 0.0, 1.0); o_color.rgb = min(o_color.rgb, vec3(o_color.a)); }`, { u_src: tex }, {}, null);
  }
  transition(def, from, to, progress, params, w, h) {
    const { values, text } = this.settings(def, params || {}), a = this.upload(from, w, h), b = this.upload(to, w, h), out = this.texture(w, h);
    this.draw(`${TRANS}${text}${def.shader}\nvoid main() { o_color = transition(v_uv); }`, { u_from: a, u_to: b }, { ...values, progress, ratio: w / h }, out);
    this.show(out, w, h);
    this.free(a, b, out);
    return this.canvas;
  }
}
