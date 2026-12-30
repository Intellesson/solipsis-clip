// Tracking: follows something in a clip's picture and moves other things with
// it; Steady takes the shake out; Corner Pin. The sums are in flow.js.

import { ed, changed, checkpoint, selectedClips, select, setTime } from '/js/editor.js';
import { trackOf, valueAt, isAnimated, newClip, nextId, placeClip, addTrack, endOf, findClip } from '/js/model.js';
import { matrixOf, spaceOf, sizeOf } from '/js/render.js';
import { control, el } from '/js/controls.js';
import { timecode, frameTicks, TICKS } from '/js/time.js';
import { working } from '/js/loading.js';
import { chooseTool } from '/js/toolbar.js';
import { toScreen, inClip, outOf, redraw } from '/js/stage.js';
import { addEffect } from '/js/apply.js';
import { flash } from '/js/app.js';
import * as registry from '/js/registry.js';
import { follower, camera, pyramid, times, sized, moved, back, fewer, smooth, STILL } from './flow.js';
import { reader, framesOf, nowIn } from './look.js';

const FILMED = new Set(['video']), filmed = (c) => FILMED.has(c.kind) || !!c.comp, one = () => selectedClips().find((c) => trackOf(ed.project, c)?.kind === 'picture'), here = (c) => ed.t >= c.at && ed.t < endOf(c);
// The footage something is followed in: the clip itself, else the first film under it.
export function footageOf(c) { if (!c || filmed(c)) return c; const l = ed.project.tracks.filter((t) => t.kind === 'picture'); for (const t of l.slice(l.findIndex((x) => x.clips.includes(c)) + 1)) for (const o of t.clips) if (filmed(o) && here(o)) return o; return null; }
const r2 = (v, n = 100) => (Array.isArray(v) ? v.map((x) => r2(x, n)) : Math.round(v * n) / n);
// New keys in a value, those outside their stretch kept: [[t, v]].
function keysIn(o, k, list, near) { list = fewer(list, near).map(([t, v]) => [t, r2(v), 'linear']); const a = list[0][0], b = list.at(-1)[0], had = isAnimated(o[k]) ? o[k].k.filter((q) => q[0] < a || q[0] > b) : []; o[k] = { k: [...had, ...list].sort((x, y) => x[0] - y[0]) }; }
const matrix = (m) => [m.a, m.c, m.e, m.b, m.d, m.f, 0, 0, 1];

// What can be moved: [id, name].
export function targets(c) {
  if (!c) return []; const l = filmed(c) ? [['null', 'New Null']] : [['clip', 'This Clip'], ['null', 'New Null']];
  for (const e of c.effects) { const d = registry.effects.get(e.kind); if (d && (d.track || d.points?.length)) l.push([e.id, d.name + (c.effects.filter((o) => o.kind === e.kind).length > 1 ? ` ${c.effects.filter((o) => o.kind === e.kind).indexOf(e) + 1}` : '')]); }
  c.masks.forEach((m) => l.push([`mask:${m.id}`, m.name || 'Mask'])); return l;
}
const mark = { clip: null, quad: null, made: null };   // the area marked, in the footage's pixels
const set = { to: '', way: '' };
const targetOf = (c) => { const l = targets(c), fx = l.find(([id]) => id === ed.effect); return l.some(([id]) => id === set.to) ? set.to : fx ? fx[0] : l.find(([id]) => id !== 'null' && id !== 'clip')?.[0] || l[0]?.[0]; };
const effectOf = (c, id) => c.effects.find((e) => e.id === id), wayOf = (c, id) => set.way || registry.effects.get(effectOf(c, id)?.kind)?.track?.way || (effectOf(c, id) ? 'place' : 'turn');
// Where to look: the area marked, else what the target covers now.
function areaOf(c, f, id) {
  if (mark.clip === f.id && mark.quad) return mark.quad; const t = nowIn(c), e = effectOf(c, id), size = sizeOf(ed.project, c, t); let q = null;
  if (e) { const d = registry.effects.get(e.kind), v = (k) => valueAt(e.params[k] ?? d.params[k].value, t); if (d.track) q = d.track.area(v, size); else { const [x, y] = d.points[0], r = Math.max(...size) * 0.04, a = (v(x) * size[0]) / 100, b = (v(y) * size[1]) / 100; q = [[a - r, b - r], [a + r, b - r], [a + r, b + r], [a - r, b + r]]; } }
  else if (id?.startsWith('mask:')) { const l = valueAt(c.masks.find((m) => `mask:${m.id}` === id).path, t), X = l.map((p) => p[0]), Y = l.map((p) => p[1]); q = [[Math.min(...X), Math.min(...Y)], [Math.max(...X), Math.min(...Y)], [Math.max(...X), Math.max(...Y)], [Math.min(...X), Math.max(...Y)]]; }
  else if (id === 'clip') q = [[0, 0], [size[0], 0], size, [0, size[1]]];
  return q && (c === f ? q : q.map(([x, y]) => { const p = outOf(c, x, y), o = inClip(f, p.x, p.y); return [o.x, o.y]; }));
}
// Follows quad (in the clip's pixels) from time t: [{ t, H, good }], back in time when way is -1.
export async function follow(f, quad, t, way, how, job, share = [0, 1]) {
  const all = framesOf(f), i0 = Math.max(0, all.findIndex((x) => x >= t - 1)), list = way > 0 ? all.slice(i0) : all.slice(0, i0 + 1).reverse(), r = reader(f, Math.max(...quad.map((q) => q[0])) - Math.min(...quad.map((q) => q[0])) < Math.max(...sizeOf(ed.project, f, 0)) * 0.08 ? 960 : 640), out = [];
  try {
    let go = null, lost = 0;
    for (const [n, x] of list.entries()) {
      if (job?.cancelled()) break; const g = (await r.at(x)).grey();
      if (!go) { go = follower(g, quad.map((q) => q.map((v) => v * r.scale)), how); if (go.count() < 4) return { out, plain: true }; out.push({ t: x, H: STILL, good: 1 }); continue; }
      const s = go.next(g); lost = s.good ? 0 : lost + 1; if (lost > 6) { out.length -= Math.min(out.length - 1, lost - 1); return { out, lost: out.at(-1).t }; } out.push({ t: x, H: sized(s.H, 1 / r.scale), good: s.good });
      if (n % 5 === 0) { job?.progress(share[0] + ((n + 1) / list.length) * (share[1] - share[0]), timecode(f.at + x, ed.project.rate)); await new Promise((q) => setTimeout(q)); }
    }
  } finally { r.close(); }
  return { out };
}
// Moves target id of clip c by what was followed in f, the start being at t0.
function moveBy(c, f, id, quad, how, list, t0) {
  const p = ed.project, turn = how !== 'place', mid = [quad.reduce((s, q) => s + q[0], 0) / 4, quad.reduce((s, q) => s + q[1], 0) / 4], put = {}, key = (o, k, t, v, near) => { const l = put[k] ||= { o, k, near, l: [] }; l.l.push([t, v]); };
  // The whole movement in the project, then in the space the target's settings are in.
  const F0 = back(matrix(matrixOf(p, f, t0))), at = list.map((q) => ({ g: f.at + q.t, D: times(times(matrix(matrixOf(p, f, q.t)), q.H), F0) })), start = f.at + t0, near = 0.35;
  const local = (D, x, y) => { const a = moved(D, x, y), b = moved(D, x + 1, y), d = moved(D, x, y + 1), u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - a[0], d[1] - a[1]]; return { to: a, k: Math.sqrt(Math.abs(u[0] * v[1] - u[1] * v[0])), turn: (Math.atan2(u[1] - v[0], u[0] + v[1]) * 180) / Math.PI }; };
  if (id === 'null') {
    const q0 = moved(matrix(matrixOf(p, f, t0)), ...mid); let n = mark.made && findClip(p, mark.made)?.clip;
    if (!n) { n = newClip({ id: nextId(p, 'c'), kind: 'null', name: 'Tracked', at: f.at, length: f.length }); placeClip(p, addTrack(p, 'picture'), n); mark.made = n.id; }
    for (const { g, D } of at) { const m = local(D, ...q0), t = g - n.at; key(n, 'x', t, m.to[0] - p.size[0] / 2, near); key(n, 'y', t, m.to[1] - p.size[1] / 2, near); if (turn) { key(n, 'rotation', t, m.turn, 0.15); key(n, 'scaleX', t, 100 * m.k, 0.3); key(n, 'scaleY', t, 100 * m.k, 0.3); } }
    select([n.id]);
  } else if (id === 'clip') {
    const t1 = start - c.at, v = (k) => valueAt(c[k], t1), was = { x: v('x'), y: v('y'), r: v('rotation'), sx: v('scaleX'), sy: v('scaleY') };
    for (const { g, D } of at) { const t = g - c.at; if (t < 0 || t >= c.length) continue; const S = matrix(spaceOf(p, c, t)), S0 = matrix(spaceOf(p, c, t1)), m = local(times(times(back(S), D), S0), p.size[0] / 2 + was.x, p.size[1] / 2 + was.y); key(c, 'x', t, m.to[0] - p.size[0] / 2, near); key(c, 'y', t, m.to[1] - p.size[1] / 2, near); if (turn) { key(c, 'rotation', t, was.r + m.turn, 0.15); key(c, 'scaleX', t, was.sx * m.k, 0.3); key(c, 'scaleY', t, was.sy * m.k, 0.3); } }
  } else {
    const t1 = start - c.at, M0 = matrix(matrixOf(p, c, t1)), size = sizeOf(p, c, t1), e = effectOf(c, id), d = e && registry.effects.get(e.kind), mask = !e && c.masks.find((m) => `mask:${m.id}` === id), first = e ? Object.fromEntries(Object.keys(d.params).map((k) => [k, valueAt(e.params[k] ?? d.params[k].value, t1)])) : valueAt(mask.path, t1);
    for (const { g, D } of at) {
      const t = g - c.at; if (t < 0 || t >= c.length) continue; const L = times(times(back(matrix(matrixOf(p, c, t))), D), M0), to = (x, y) => moved(L, x, y);
      if (mask) { key(mask, 'path', t, first.map(([x, y, a, b, u, v]) => [...to(x, y), ...to(a, b), ...to(u, v)]), 0.5); continue; }
      const v = (k) => first[k]; let next;
      if (d.track) { const q = d.track.area(v, size), m = local(L, (q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2); next = d.track.move(v, size, { to, k: turn ? m.k : 0, turn: m.turn }); } else { const [x, y] = d.points[0], q = to((v(x) * size[0]) / 100, (v(y) * size[1]) / 100); next = { [x]: (q[0] / size[0]) * 100, [y]: (q[1] / size[1]) * 100 }; }
      for (const [k, x] of Object.entries(next)) key(e.params, k, t, x, 0.03);
    }
  }
  for (const { o, k, l, near: n } of Object.values(put)) if (l.length) keysIn(o, k, l.sort((a, b) => a[0] - b[0]), n);
}
// ways: [1], [-1] or both. Says how it went: { frames, lost } or null.
export async function track(c, ways, opts = {}) {
  const f = footageOf(c); if (!f || !here(f)) { flash('There is no footage here to follow.'); return null; }
  const id = opts.to || targetOf(c), how = opts.way || wayOf(c, id), quad = opts.quad || areaOf(c, f, id); if (!quad) { flash('Mark what to follow'); chooseTool('tracker'); return null; }
  const t = nowIn(f), got = await working('Tracking', async (job) => { const out = []; for (const [i, w] of ways.entries()) { const g = await follow(f, quad, t, w, how, job, [i / ways.length, (i + 1) / ways.length]); if (g.plain) return g; out.push(g); } return out; });
  if (got.plain) { flash('There is too little detail there to follow. Mark something with corners.'); return null; }
  const list = got.flatMap((g) => g.out).sort((a, b) => a.t - b.t).filter((q, i, l) => !i || q.t !== l[i - 1].t); if (list.length < 2) return null;
  checkpoint('Track'); moveBy(c, f, id, quad, how, list, framesOf(f).find((x) => x >= t - 1) ?? t); mark.quad = mark.clip = null; changed('doc');
  const lost = got.find((g) => g.lost !== undefined)?.lost; if (lost !== undefined) { setTime(f.at + lost); flash(`Lost it at ${timecode(f.at + lost, ed.project.rate)}`); }
  return { frames: list.length, lost: lost === undefined ? null : f.at + lost };
}

// ---------- steady ----------
// The camera's way through a clip, [x, y, turn, size] a frame, measured at its middle.
export async function cameraPath(f, job) {
  const r = reader(f, 640), out = []; let was = null, H = STILL; const [w, h] = r.size, c = [w / 2, h / 2];
  try { const l = framesOf(f); for (const [n, t] of l.entries()) { if (job?.cancelled()) return null; const g = pyramid((await r.at(t)).grey()); if (was) { const m = camera(was, g); if (m) H = times(sized(m, 1 / r.scale), H); } was = g; const p = moved(H, ...c); out.push([t, [r2(p[0] - c[0]), r2(p[1] - c[1]), r2(Math.atan2(H[3], H[0]) * 57.29578, 1000), r2(Math.log(Math.hypot(H[0], H[3])), 1e5)], 'linear']); if (n % 5 === 0) { job?.progress((n + 1) / l.length, timecode(f.at + t, ed.project.rate)); await new Promise((q) => setTimeout(q)); } } } finally { r.close(); }
  return { k: out };
}
const sim = ([x, y, a, s], [cx, cy]) => { const k = Math.exp(s), t = a / 57.29578, c = k * Math.cos(t), d = k * Math.sin(t); return [c, -d, cx + x - c * cx + d * cy, d, c, cy + y - d * cx - c * cy, 0, 0, 1]; };
const plans = new WeakMap();   // the path -> { key, moves, zoom }
export function steadyPlan(path, params, full, frame) {
  const key = `${params.way}|${params.smooth}|${full}`, had = plans.get(path); if (had?.key === key) return had;
  const v = path.k.map((q) => q[1]), n = (params.smooth / 100) ** 1.5 * (2.5 * TICKS / frame), want = params.way === 'still' ? v.map(() => v[0]) : (() => { const c = [0, 1, 2, 3].map((i) => smooth(v.map((q) => q[i]), n)); return v.map((_q, i) => c.map((l) => l[i])); })(), mid = [full[0] / 2, full[1] / 2];
  const moves = v.map((q, i) => times(sim(want[i], mid), back(sim(q, mid))));
  // How much larger it has to be for no edge to show.
  let zoom = 1; for (const m of moves) { const b = back(m), ok = (z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, c]) => { const [x, y] = moved(b, mid[0] + (a * mid[0]) / z, mid[1] + (c * mid[1]) / z); return x >= 0 && y >= 0 && x <= full[0] && y <= full[1]; }); if (ok(zoom)) continue; let lo = zoom, hi = 3; for (let i = 0; i < 14; i++) { const z = (lo + hi) / 2; if (ok(z)) hi = z; else lo = z; } zoom = hi; }
  const plan = { key, moves, zoom, at: (t) => { const k = path.k; let a = 0, b = k.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (k[m][0] <= t + 1) a = m; else b = m - 1; } return moves[a]; } }; plans.set(path, plan); return plan;
}


export function activate(api) {
  // ---------- Corner Pin ----------
  const names = ['Top Left', 'Top Right', 'Bottom Right', 'Bottom Left'], corners = [[0, 0], [100, 0], [100, 100], [0, 100]], params = {};
  corners.forEach(([x, y], i) => { params[`x${i}`] = { label: `${names[i]} X`, unit: '%', value: x, min: -300, max: 400, step: 0.1 }; params[`y${i}`] = { label: `${names[i]} Y`, unit: '%', value: y, min: -300, max: 400, step: 0.1 }; });
  api.effects.add({
    kind: 'corner-pin', name: 'Corner Pin', category: 'Distort', params, points: corners.map((_c, i) => [`x${i}`, `y${i}`, names[i]]),
    spread: (p, [w, h]) => Math.max(0, ...[0, 1, 2, 3].flatMap((i) => [(-p[`x${i}`] * w) / 100, ((p[`x${i}`] - 100) * w) / 100, (-p[`y${i}`] * h) / 100, ((p[`y${i}`] - 100) * h) / 100])),
    passes: [`vec4 effect(vec2 uv) { vec2 q = own(uv); q.y = 1.0 - q.y; q *= 100.0; vec2 a = vec2(p_x0, p_y0), b = vec2(p_x1, p_y1), c = vec2(p_x2, p_y2), d = vec2(p_x3, p_y3), s = a - b + c - d, e = b - c, f = d - c; float n = e.x * f.y - f.x * e.y; if (abs(n) < 0.001) return vec4(0.0);
      float g = (s.x * f.y - f.x * s.y) / n, h = (e.x * s.y - s.x * e.y) / n; mat3 m = mat3(vec3(b - a + g * b, g), vec3(d - a + h * d, h), vec3(a, 1.0)); vec3 r = inverse(m) * vec3(q, 1.0); vec2 t = r.xy / r.z; if (r.z <= 0.0) return vec4(0.0);
      vec2 px = max(fwidth(t), vec2(0.00001)), k = clamp(t / px + 0.5, 0.0, 1.0) * clamp((1.0 - t) / px + 0.5, 0.0, 1.0); t = clamp(t, 0.0, 1.0); return texture(u_src, u_room + vec2(t.x, 1.0 - t.y) * (1.0 - 2.0 * u_room)) * k.x * k.y; }`],
    track: { way: 'plane', area: (v, [w, h]) => corners.map((_c, i) => [(v(`x${i}`) * w) / 100, (v(`y${i}`) * h) / 100]), move: (v, [w, h], m) => Object.fromEntries(corners.flatMap((_c, i) => { const [x, y] = m.to((v(`x${i}`) * w) / 100, (v(`y${i}`) * h) / 100); return [[`x${i}`, (x / w) * 100], [`y${i}`, (y / h) * 100]]; })) },
  });
  // ---------- Steady ----------
  api.effects.add({
    kind: 'steady', name: 'Steady', category: 'Tracking', first: true, needs: (c) => (c.kind === 'video' ? '' : 'a video'),
    params: { way: { label: 'Camera', type: 'choice', value: 'smooth', moves: false, options: [['smooth', 'Smooth'], ['still', 'Held Still']] }, smooth: { label: 'Smoothness', unit: '%', value: 50, min: 0, max: 100, moves: false, when: (p) => p.way !== 'still' }, fill: { label: 'Enlarge to Fill', type: 'check', value: true, moves: false, tip: 'So that no edge shows' }, path: { label: 'Path', value: 0, hidden: true } },
    canvas(picture, { params: p, clip, time, p: project, full, scale, edge }) {
      const path = clip.effects.find((e) => e.kind === 'steady' && e.on)?.params.path; if (!isAnimated(path)) return picture; const plan = steadyPlan(path, p, full, frameTicks(project.rate)), m = plan.at(time), out = new OffscreenCanvas(picture.width, picture.height), g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.setTransform(new DOMMatrix().translate(edge, edge).scale(scale).translate(full[0] / 2, full[1] / 2).scale(p.fill ? plan.zoom : 1).translate(-full[0] / 2, -full[1] / 2).multiply(new DOMMatrix([m[0], m[3], m[1], m[4], m[2], m[5]])).scale(1 / scale).translate(-edge, -edge)); g.drawImage(picture, 0, 0); return out;
    },
  });
  const steady = async () => { const c = one(); if (!c || !filmed(c)) return; const path = await working('Reading the camera', (job) => cameraPath(c, job)); if (!path) return; const had = c.effects.find((e) => e.kind === 'steady'); if (had) { checkpoint('Steady'); had.params.path = path; changed('doc'); } else addEffect('steady', [c], { path }); };

  // ---------- the tool, the section, the commands ----------
  let drag = null;
  api.tools.add({
    id: 'tracker', name: 'Tracker', order: 33, cursor: 'crosshair', description: 'Drag a box round something in the footage to follow it.', icon: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><path d="M12 8v8M8 12h8"/>',
    stage: {
      down(e) { const c = one() || e.clip(); if (!c) return; if (!ed.sel.has(c.id)) select([c.id]); const f = footageOf(c); if (!f) { flash('There is no footage here to follow.'); return; } const p = inClip(f, e.x, e.y); drag = { f, a: [p.x, p.y] }; },
      move(e) { if (!drag) return; const p = inClip(drag.f, e.x, e.y), [x, y] = drag.a; mark.clip = drag.f.id; mark.made = null; mark.quad = [[Math.min(x, p.x), Math.min(y, p.y)], [Math.max(x, p.x), Math.min(y, p.y)], [Math.max(x, p.x), Math.max(y, p.y)], [Math.min(x, p.x), Math.max(y, p.y)]]; },
      up() { const q = mark.quad; if (drag && q && (q[2][0] - q[0][0] < 6 || q[2][1] - q[0][1] < 6)) mark.quad = mark.clip = null; drag = null; changed('style'); },
    },
  });
  api.stage.overlay('tracking', (g) => { const f = mark.clip && findClip(ed.project, mark.clip)?.clip; if (!f || !mark.quad || !here(f)) return; const q = mark.quad.map(([x, y]) => { const o = outOf(f, x, y); return toScreen(o.x, o.y); }); for (const [c, w] of [['#000a', 3.5], ['#ffd34d', 1.5]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); q.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.closePath(); g.stroke(); const x = (q[0][0] + q[2][0]) / 2, y = (q[0][1] + q[2][1]) / 2; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7); g.stroke(); } });
  let rows = [], steadyRow = null;
  const button = (text, title, fn) => { const b = el('button', 'small', text); b.type = 'button'; b.title = title; b.addEventListener('click', fn); return b; }, line = (...l) => { const d = el('div', 'track-buttons'); d.append(...l); return d; };
  api.css(new URL('./tracking.css', import.meta.url).href);
  const pickTo = { get to() { return targetOf(one()) || ''; }, set to(v) { set.to = v; set.way = ''; } }, pickWay = { get way() { return wayOf(one(), targetOf(one())); }, set way(v) { set.way = v; } };
  api.properties.add({
    id: 'tracking', title: 'Tracking', order: 60, when: (l) => { const c = l.find((x) => trackOf(ed.project, x)?.kind === 'picture'); return !!c && !!footageOf(c); }, applied: () => ed.tool === 'tracker',
    mount(b) {
      rows = [control({ label: 'Moves', tip: 'What goes with the thing followed', type: 'choice', moves: false, options: () => targets(one()), holders: () => [[pickTo, 'to']] }), control({ label: 'Follows', type: 'choice', moves: false, options: [['place', 'Position'], ['turn', 'Position, Turn and Size'], ['plane', 'Flat Surface']], holders: () => [[pickWay, 'way']] })];
      steadyRow = line(button('Steady the Camera', 'Takes the shake out of the clip', steady));
      b.append(...rows.map((r) => r.el), line(button('Mark', 'Drag a box round what to follow', () => chooseTool('tracker')), button('◀ Back', 'Follow it back from the playhead', () => track(one(), [-1])), button('◀ Both ▶', 'Follow it both ways from the playhead', () => track(one(), [-1, 1])), button('On ▶', 'Follow it on from the playhead', () => track(one(), [1]))), steadyRow);
    },
    render() { for (const r of rows) r.render(); steadyRow.hidden = !filmed(one()); redraw(); },
  });
  const ready = () => { const c = one(); return !!c && !!footageOf(c); }, add = (id, label, fn, o = {}) => { api.commands.add(`tracking.${id}`, fn, { label, menu: 'Clip/&Tracking', enabled: ready, ...o }); api.menus.add({ path: 'E&xtensions/&Tracking', label, command: `tracking.${id}` }); };
  add('mark', '&Mark What to Follow', () => chooseTool('tracker')); add('on', 'Track &Forwards', () => track(one(), [1])); add('back', 'Track &Back', () => track(one(), [-1])); add('both', 'Track B&oth Ways', () => track(one(), [-1, 1])); add('steady', '&Steady the Camera', steady, { enabled: () => !!one() && filmed(one()) });
  api.agent.tool({ name: 'track_motion',
    description: 'Follows something in footage from the playhead and moves something with it. clip: the clip (footage, or a clip above it that should stick to the footage). area: [x, y, w, h] in the footage\'s own pixels at that time. to: "clip" (that clip), "null" (a new null; default for footage), an effect id (Object Blur, Corner Pin, any with a point) or "mask:<id>". way: place, turn (with turning and size) or plane (a flat surface, for Corner Pin). direction: on, back or both. steady: true takes the camera\'s shake out of the clip instead.',
    input_schema: { type: 'object', properties: { clip: { type: 'string' }, time: { type: 'number', description: 'Seconds on the timeline' }, area: { type: 'array', items: { type: 'number' } }, to: { type: 'string' }, way: { type: 'string', enum: ['place', 'turn', 'plane'] }, direction: { type: 'string', enum: ['on', 'back', 'both'] }, steady: { type: 'boolean' } }, required: ['clip'] }, kind: 'edit',
    async run(i) { const c = findClip(ed.project, i.clip)?.clip; if (!c) throw new Error(`There is no clip ${i.clip}.`); select([c.id]); if (i.time !== undefined) setTime(Math.round(i.time * TICKS)); if (i.steady) { await steady(); return { steadied: c.effects.some((e) => e.kind === 'steady') }; } const a = i.area; mark.made = null; const r = await track(c, { on: [1], back: [-1], both: [-1, 1] }[i.direction || 'both'], { to: i.to, way: i.way, quad: a && [[a[0], a[1]], [a[0] + a[2], a[1]], [a[0] + a[2], a[1] + a[3]], [a[0], a[1] + a[3]]] }); return r ? { frames: r.frames, lost_at: r.lost === null ? null : r.lost / TICKS, null: mark.made } : { frames: 0, note: 'Nothing to follow there: mark something with detail and corners.' }; },
  });

}
