// A picture cut into small squares that can be moved about: which squares there
// is anything in, how far each is from a pin or a bone by way of the picture
// (an arm beside the body isn't the body), and drawing it bent. bend() and
// distances() are pure; draw() works on the graphics card.

const SIDE = 44;   // squares along the longer side
// The squares of a picture that hold anything: { cols, rows, cell, on, key }; sizes in the clip's pixels.
let small = null;
export function squares(picture, full, scale, edge) {
  const cell = Math.max(...full) / SIDE, cols = Math.max(1, Math.ceil(full[0] / cell)), rows = Math.max(1, Math.ceil(full[1] / cell)), c = small ||= new OffscreenCanvas(1, 1); c.width = cols * 3; c.height = rows * 3; const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'medium'; g.drawImage(picture, edge, edge, cols * cell * scale, rows * cell * scale, 0, 0, cols * 3, rows * 3); const d = g.getImageData(0, 0, cols * 3, rows * 3).data, has = new Uint8Array(cols * rows);
  for (let y = 0; y < rows * 3; y++) for (let x = 0; x < cols * 3; x++) if (d[(y * cols * 3 + x) * 4 + 3] > 6) has[((y / 3) | 0) * cols + ((x / 3) | 0)] = 1;
  return grid(has, cols, rows, cell);
}
export function grid(has, cols, rows, cell) {
  // One more all round, so that soft edges aren't cut.
  const on = new Uint8Array(cols * rows); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (has[y * cols + x]) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = x + i, v = y + j; if (u >= 0 && v >= 0 && u < cols && v < rows) on[v * cols + u] = has[v * cols + u] ? 2 : on[v * cols + u] || 1; }
  let key = `${cols}x${rows}:`; for (let i = 0; i < on.length; i += 12) { let n = 0; for (let k = 0; k < 12; k++) n = n * 3 + (on[i + k] || 0); key += n.toString(36) + '.'; }
  return { cols, rows, cell, on, key };
}
// From things (each a line from a to b; a pin's are the same) to every corner of
// every square, through the picture: [Float32Array], corners being (cols + 1) by (rows + 1).
export function distances(s, lines) {
  const { cols, rows, cell, on } = s, W = cols + 1, N = W * (rows + 1), near = (px, py, [ax, ay, bx, by]) => { const l = (bx - ax) ** 2 + (by - ay) ** 2, u = l ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l)) : 0; return Math.hypot(px - ax - (bx - ax) * u, py - ay - (by - ay) * u); };
  // A corner is in the picture when a square of its with something in is.
  const inside = new Uint8Array(N); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (on[y * cols + x] === 2) for (const k of [0, 1, W, W + 1]) inside[y * W + x + k] = 1;
  return lines.map((l) => {
    const d = new Float32Array(N).fill(Infinity), q = [], push = (v, i) => { let n = q.push([v, i]) - 1; while (n) { const p = (n - 1) >> 1; if (q[p][0] <= q[n][0]) break; [q[p], q[n]] = [q[n], q[p]]; n = p; } }, pop = () => { const t = q[0], e = q.pop(); if (q.length) { q[0] = e; let n = 0; for (;;) { let m = 2 * n + 1; if (m >= q.length) break; if (m + 1 < q.length && q[m + 1][0] < q[m][0]) m++; if (q[n][0] <= q[m][0]) break; [q[n], q[m]] = [q[m], q[n]]; n = m; } } return t; };
    let best = [Infinity, -1]; for (let i = 0; i < N; i++) { const v = near((i % W) * cell, ((i / W) | 0) * cell, l); if (inside[i] && v < cell * 0.95) { d[i] = v; push(v, i); } if (inside[i] && v < best[0]) best = [v, i]; }
    if (!q.length && best[1] >= 0) { d[best[1]] = best[0]; push(best[0], best[1]); }
    while (q.length) { const [v, i] = pop(); if (v > d[i]) continue; const x = i % W, y = (i / W) | 0; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { if (!j && !k) continue; const u = x + k, w = y + j; if (u < 0 || w < 0 || u > cols || w > rows) continue; const n = w * W + u; if (!inside[n]) continue; const e = v + Math.hypot(j, k) * cell; if (e < d[n]) { d[n] = e; push(e, n); } } }
    // What isn't joined to it: as the crow flies, but further.
    for (let i = 0; i < N; i++) if (d[i] === Infinity) { const x = i % W, y = (i / W) | 0; let m = Infinity; if (!inside[i]) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const u = x + k, w = y + j; if (u >= 0 && w >= 0 && u <= cols && w <= rows && inside[w * W + u]) m = Math.min(m, d[w * W + u] + cell * 0.5); } d[i] = m < Infinity ? m : near(x * cell, y * cell, l) * 2 + cell * 4; }
    return d;
  });
}
// How much each has a say at each corner, adding up to one. hard: how sudden the change from one to the next.
export function shares(dist, cell, hard = 4) { const n = dist[0].length, out = dist.map(() => new Float32Array(n)); for (let i = 0; i < n; i++) { let s = 0; for (const [k, d] of dist.entries()) s += out[k][i] = 1 / (d[i] / cell + 0.6) ** hard; for (const o of out) o[i] /= s; } return out; }
// The same with sudden changes evened out between neighbours, so that nothing tears.
export function evened(w, s, times = 4) { const W = s.cols + 1, H = s.rows + 1; return w.map((l) => { for (let n = 0; n < times; n++) { const o = l.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0, c = 0; for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + i, t = y + j; if (u >= 0 && t >= 0 && u < W && t < H) { v += l[t * W + u]; c++; } } o[y * W + x] = v / c; } l = o; } return l; }); }

// Where the corners go when pins move from rest to pose ([[x, y]]): as stiff as
// can be, turning rather than stretching (moving least squares).
export function bend(s, w, rest, pose) {
  const { cols, rows, cell } = s, W = cols + 1, N = W * (rows + 1), out = new Float32Array(N * 2), n = rest.length;
  for (let i = 0; i < N; i++) {
    const x = (i % W) * cell, y = ((i / W) | 0) * cell; let px = 0, py = 0, qx = 0, qy = 0; for (let k = 0; k < n; k++) { const v = w[k][i]; px += v * rest[k][0]; py += v * rest[k][1]; qx += v * pose[k][0]; qy += v * pose[k][1]; }
    let a = 0, b = 0; for (let k = 0; k < n; k++) { const v = w[k][i], ux = rest[k][0] - px, uy = rest[k][1] - py, vx = pose[k][0] - qx, vy = pose[k][1] - qy; a += v * (ux * vx + uy * vy); b += v * (ux * vy - uy * vx); }
    const l = Math.hypot(a, b); if (l < 1e-6) { a = 1; b = 0; } else { a /= l; b /= l; } const dx = x - px, dy = y - py; out[i * 2] = qx + a * dx - b * dy; out[i * 2 + 1] = qy + b * dx + a * dy;
  }
  return out;
}
let gl = null, prog = null, where = null;
function card() {
  if (gl && !gl.isContextLost()) return gl; gl = new OffscreenCanvas(4, 4).getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true }); if (!gl) throw new Error('There is no graphics card to draw it with.');
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }; prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 at, uv; uniform vec2 size; out vec2 v; void main() { v = uv; gl_Position = vec4(at.x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0, 0.0, 1.0); }')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; in vec2 v; uniform sampler2D pic; out vec4 c; void main() { c = texture(pic, v); }')); gl.linkProgram(prog);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  where = { at: gl.createBuffer(), uv: gl.createBuffer(), ids: gl.createBuffer() }; return gl;
}
// The picture with its squares' corners at to (the clip's pixels). order: squares drawn later lie on top: a number for each corner.
export function draw(picture, s, to, scale, edge, order = null) {
  const g = card(), { cols, rows, cell, on } = s, W = cols + 1, N = W * (rows + 1), w = picture.width, h = picture.height, at = new Float32Array(N * 2), uv = new Float32Array(N * 2), list = [];
  for (let i = 0; i < N; i++) { at[i * 2] = to[i * 2] * scale + edge; at[i * 2 + 1] = to[i * 2 + 1] * scale + edge; uv[i * 2] = ((i % W) * cell * scale + edge) / w; uv[i * 2 + 1] = (((i / W) | 0) * cell * scale + edge) / h; }
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (on[y * cols + x]) list.push(y * W + x); if (order) list.sort((a, b) => order[a] - order[b]);
  const ids = new Uint32Array(list.length * 6); list.forEach((i, n) => ids.set([i, i + 1, i + W, i + 1, i + W + 1, i + W], n * 6));
  if (g.canvas.width !== w || g.canvas.height !== h) { g.canvas.width = w; g.canvas.height = h; } g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.useProgram(prog); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, picture); g.uniform2f(g.getUniformLocation(prog, 'size'), w, h);
  for (const [k, v] of [['at', at], ['uv', uv]]) { const l = g.getAttribLocation(prog, k); g.bindBuffer(g.ARRAY_BUFFER, where[k]); g.bufferData(g.ARRAY_BUFFER, v, g.STREAM_DRAW); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0); } g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, where.ids); g.bufferData(g.ELEMENT_ARRAY_BUFFER, ids, g.STREAM_DRAW); g.drawElements(g.TRIANGLES, ids.length, g.UNSIGNED_INT, 0);
  const out = new OffscreenCanvas(w, h); out.getContext('2d').drawImage(g.canvas, 0, 0); return out;
}
const kept = new Map();
// What is worked out from the squares and the pins or bones, kept while neither changes.
export function shareOf(s, lines, hard) { const key = `${s.key}|${s.cell}|${JSON.stringify(lines)}|${hard}`; let v = kept.get(key); if (!v) { v = evened(shares(distances(s, lines), s.cell, hard), s); kept.set(key, v); if (kept.size > 24) kept.delete(kept.keys().next().value); } return v; }

// The time a repeating movement is at: keys, the value's; way: 'once', 'cycle' or 'swing' (there and back).
export function looped(v, t, way) { const k = v?.k; if (!k || k.length < 2 || way === 'once' || !way) return t; const a = k[0][0], n = k.at(-1)[0] - a; if (t <= a || n <= 0) return t; const u = (t - a) % (way === 'swing' ? 2 * n : n); return a + (u > n ? 2 * n - u : u); }
