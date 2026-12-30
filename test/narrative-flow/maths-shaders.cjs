#!/usr/bin/env node
/*
 * maths-shaders.cjs - everything around the WebGL transitions that runs in
 * Node: the bundle matches the .glsl files, every vendored file names its
 * licence, the uniform parser reads every default, each catalog entry resolves
 * to a shader, every matte is listed in SOURCES.md, and the brush-stamp plans
 * cover the frame.
 *
 *   node test/narrative-flow/maths-shaders.cjs      exit 0 = green
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let failures = 0;
let current = '';
function t(name) { current = name; }
function ok(cond, detail) {
  console.log(`  ${cond ? '✓' : '✗'} ${current}${detail ? ` - ${detail}` : ''}`);
  if (!cond) failures += 1;
}

(async () => {
  const root = path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow');
  const vendor = path.join(root, 'vendor', 'gl-transitions');
  const G = await import(pathToFileURL(path.join(root, 'flow', 'gltransition.js')).href);
  const T = await import(pathToFileURL(path.join(root, 'flow', 'transitions.js')).href);
  const V = await import(pathToFileURL(path.join(vendor, 'index.js')).href);

  console.log('A. the vendored collection');

  t('the bundle is in step with the .glsl files on disk');
  const files = fs.readdirSync(vendor).filter((f) => f.endsWith('.glsl')).sort();
  const stale = files.filter((f) => {
    const src = fs.readFileSync(path.join(vendor, f), 'utf8').replace(/\r\n/g, '\n');
    return V.GL_SOURCES[f.replace(/\.glsl$/, '')] !== src;
  });
  const extra = Object.keys(V.GL_SOURCES).filter((k) => !files.includes(`${k}.glsl`));
  ok(files.length > 0 && stale.length === 0 && extra.length === 0,
    stale.length || extra.length ? `stale: ${stale.join(',')} extra: ${extra.join(',')} - run test/narrative-flow/bundle-shaders.cjs`
      : `${files.length} shaders bundled`);

  t('the MIT licence ships beside the shaders, and every file names its own');
  const lic = fs.existsSync(path.join(vendor, 'LICENSE'))
    && /MIT License/.test(fs.readFileSync(path.join(vendor, 'LICENSE'), 'utf8'));
  const unlicensed = files.filter((f) => !/License:\s*\S/i.test(fs.readFileSync(path.join(vendor, f), 'utf8').slice(0, 600)));
  ok(lic && unlicensed.length === 0, unlicensed.length ? `no licence header: ${unlicensed.join(',')}` : 'LICENSE present, every header names one');

  t('only permissive licences are vendored');
  const odd = files.filter((f) => {
    const head = fs.readFileSync(path.join(vendor, f), 'utf8').slice(0, 600);
    const m = /License:\s*([^\n]+)/i.exec(head);
    return !m || !/MIT|BSD/i.test(m[1]);
  });
  ok(odd.length === 0, odd.join(',') || 'MIT or BSD throughout');

  console.log('B. reading the shaders');

  t('every default in the collection is parsed, in both comment styles');
  const unread = [];
  for (const [name, src] of Object.entries(V.GL_SOURCES)) {
    const declared = (src.match(/^\s*uniform\s+\w+\s+\w+/gm) || []).length;
    const parsed = G.parseUniforms(src);
    if (parsed.length !== declared) unread.push(`${name}:${parsed.length}/${declared}`);
    for (const u of parsed) {
      if (u.type === 'sampler2D') continue;
      if (u.default == null) unread.push(`${name}.${u.name}: no default`);
    }
  }
  ok(unread.length === 0, unread.join(' ') || 'all uniforms and defaults read');

  t('vectors broadcast and colours parse');
  const u1 = G.parseUniforms('uniform vec2 center; // = vec2(0.5)\nuniform vec3 color /* = vec3(0.9, 0.4, 0.2) */;\nuniform bool above; // = false \nuniform float intensity; // = 0.3; // if 0.0, plain');
  ok(u1.length === 4
    && JSON.stringify(u1[0].default) === '[0.5,0.5]'
    && JSON.stringify(u1[1].default) === '[0.9,0.4,0.2]'
    && u1[2].default === false && u1[3].default === 0.3,
  JSON.stringify(u1.map((u) => u.default)));

  t('the matte shader declares its luma sampler and the edge band');
  const mu = G.parseUniforms(G.MATTE_SHADER);
  ok(mu.some((u) => u.name === 'luma' && u.type === 'sampler2D')
    && mu.some((u) => u.name === 'edgeColor' && Array.isArray(u.default))
    && /vec4 transition\s*\(/.test(G.MATTE_SHADER), mu.map((u) => u.name).join(','));

  console.log('C. the catalog');

  t('every GL entry resolves to a shader with a transition function');
  const glEntries = T.TRANSITIONS.filter((x) => x.gl);
  const broken = glEntries.filter((x) => !/vec4 transition\s*\(/.test(G.shaderSource(x.gl) || ''));
  ok(glEntries.length >= 30 && broken.length === 0, broken.map((x) => x.key).join(',') || `${glEntries.length} GL entries`);

  t('keys are unique and every entry belongs to a listed group');
  const keys = T.TRANSITIONS.map((x) => x.key);
  const groups = new Set(T.TRANSITION_GROUPS.map((g) => g.key));
  const homeless = T.TRANSITIONS.filter((x) => !groups.has(x.group || 'basic'));
  ok(new Set(keys).size === keys.length && homeless.length === 0,
    homeless.map((x) => x.key).join(',') || `${keys.length} entries in ${groups.size} groups`);

  t('every GL entry carries a duration and its fields come from the shader');
  const off = [];
  for (const x of glEntries) {
    if (!x.params.some((p) => p.name === 'duration')) off.push(`${x.key}: no duration`);
    const names = new Set(G.parseUniforms(G.shaderSource(x.gl)).map((u) => u.name));
    // Baked into the matte texture, not passed to the shader.
    const baked = ['duration', 'matte', 'pattern', 'density', 'seed'];
    for (const p of x.params) {
      if (baked.includes(p.name)) continue;
      if (!names.has(p.name)) off.push(`${x.key}.${p.name}: not a uniform`);
    }
  }
  ok(off.length === 0, off.join(' ') || 'all from the shader');

  t('a vec3 colour becomes a colour field with a hex default');
  const fb = T.transitionSpec('gl:burn');
  const col = fb.params.find((p) => p.name === 'color');
  ok(col && col.type === 'color' && /^#[0-9a-f]{6}$/.test(col.default), col ? `${col.type} ${col.default}` : 'no colour field');

  t('isGlTransition tells the painter which path to take');
  ok(T.isGlTransition({ type: 'gl:WaterDrop' }) && T.isGlTransition({ type: 'matte:ink-splat' })
    && !T.isGlTransition({ type: 'wipe' }) && !T.isGlTransition(null), 'gl and matte yes, wipe no');

  t('the original drawn reveals are untouched');
  ok(T.transitionSpec('spatter').group === 'drawn' && T.transitionSpec('sketch').group === 'drawn'
    && T.transitionSpec('spatter').params.some((p) => p.name === 'blobs'), 'spatter and sketch still there');

  console.log('D. the mattes');

  t('every shipped matte exists and is recorded with its source in sources.md');
  const mdir = path.join(root, 'flow', 'mattes');
  const sources = fs.readFileSync(path.join(mdir, 'SOURCES.md'), 'utf8');
  const missing = G.SHIPPED_MATTES.filter((m) => !fs.existsSync(path.join(mdir, m.file)) || fs.statSync(path.join(mdir, m.file)).size < 200);
  // A source is a URL, or the project's own drawing.
  const unsourced = G.SHIPPED_MATTES.filter((m) => !new RegExp(`\`${m.file.replace('.', '\\.')}\`\\s*\\|\\s*(https?://|drawn for this project)`).test(sources));
  ok(G.SHIPPED_MATTES.length >= 3 && missing.length === 0 && unsourced.length === 0 && /CC0/.test(sources),
    `${missing.length ? `missing: ${missing.map((m) => m.file).join(',')} ` : ''}${unsourced.length ? `unsourced: ${unsourced.map((m) => m.file).join(',')}` : ''}`.trim() || `${G.SHIPPED_MATTES.length} mattes, all sourced`);

  t('each shipped matte has a catalog entry, plus one for a custom picture');
  ok(G.SHIPPED_MATTES.every((m) => T.transitionSpec(`matte:${m.key}`).key === `matte:${m.key}`)
    && T.transitionSpec('matte:').key === 'matte:'
    && T.transitionSpec('matte:ink-splat').params.some((p) => p.type === 'matte' && p.default === 'ink-splat'),
  'entries present');

  console.log('E. the brush - where every mark goes, and when');

    // A round splat head and a long thin pencil head: planStamps sizes every
    // mark from the head's own proportions.
  const FRAME = { w: 1024, h: 576 };
  const ROUND = { w: 1, h: 1 };
  const THIN = { w: 1, h: 0.12 };
  const plan = (pattern, shape = ROUND, extra = {}) =>
    G.planStamps(pattern, FRAME.w, FRAME.h, { shape, density: 16, seed: 7, ...extra });

  t('every pattern makes many marks, each with its own place, size, turn and moment');
  const bad = [];
  for (const p of G.MATTE_PATTERNS.map((x) => x.key)) {
    const st = plan(p);
    if (st.length < 12) bad.push(`${p}: only ${st.length} marks`);
    if (new Set(st.map((s) => s.t)).size < 8) bad.push(`${p}: marks share moments`);
    if (new Set(st.map((s) => Math.round(s.rot * 50))).size < 2) bad.push(`${p}: no variety of turn`);
    if (st.some((s) => !(s.r > 0) || !Number.isFinite(s.x) || !Number.isFinite(s.y))) bad.push(`${p}: a mark with no size or place`);
    if (st.some((s, i) => i && s.t < st[i - 1].t)) bad.push(`${p}: not in time order`);
    if (st.some((s) => s.t < 0 || s.t > 1)) bad.push(`${p}: a mark outside the transition`);
  }
  ok(bad.length === 0, bad.join(' ') || G.MATTE_PATTERNS.map((p) => `${p.key}:${plan(p.key).length}`).join(' '));

  t('the marks cover the frame - no bald patch left for a fade to close');
    // By the end the frame must be painted. Each mark counts only as the disc it
    // reliably fills, so this is a floor.
  const coverage = (stamps, tBy = 1) => {
    const G2 = 96; const cell = { w: FRAME.w / G2, h: FRAME.h / (G2 / 2) };
    let hit = 0; let total = 0;
    for (let gy = 0; gy < G2 / 2; gy += 1) {
      for (let gx = 0; gx < G2; gx += 1) {
        const px = (gx + 0.5) * cell.w; const py = (gy + 0.5) * cell.h;
        total += 1;
        if (stamps.some((s) => s.t <= tBy && Math.hypot(s.x - px, s.y - py) <= s.r)) hit += 1;
      }
    }
    return hit / total;
  };
  const thin = [];
  for (const p of G.MATTE_PATTERNS.map((x) => x.key)) {
    for (const shape of [ROUND, THIN]) {
      for (const seed of [1, 7, 99]) {
        const c = coverage(plan(p, shape, { seed }));
        if (c < 0.995) thin.push(`${p}/${shape.h}#${seed}:${(c * 100).toFixed(1)}%`);
      }
    }
  }
  ok(thin.length === 0, thin.join(' ') || 'every pattern paints the whole frame');

  t('and they build up - a third of the way through, a third of the frame is painted');
    // Coverage must climb steadily, not jump at the end.
  const build = [];
  for (const p of G.MATTE_PATTERNS.map((x) => x.key)) {
    const st = plan(p);
    const a = coverage(st, 0.25); const b = coverage(st, 0.5); const c = coverage(st, 0.75);
    if (!(a > 0.1 && b > a + 0.1 && c > b + 0.05 && c > 0.6)) {
      build.push(`${p}: ${(a * 100).toFixed(0)}/${(b * 100).toFixed(0)}/${(c * 100).toFixed(0)}%`);
    }
  }
  ok(build.length === 0, build.join(' ') || 'coverage climbs through the whole transition');

  t('a pencil path travels - the marks go where the hand goes, in order');
    // Pencil marks are neighbours in order and turned along the stroke.
  const pen = plan('pencil', THIN);
  let jumps = 0;
  for (let i = 1; i < pen.length; i += 1) {
    if (Math.hypot(pen[i].x - pen[i - 1].x, pen[i].y - pen[i - 1].y) > pen[i].r * 4) jumps += 1;
  }
  const angles = new Set(pen.map((s) => Math.round(Math.cos(s.rot) * 4)));
  ok(jumps <= pen.filter((_, i) => i).length * 0.06 && angles.size <= 3,
    `${jumps} jumps in ${pen.length} marks, ${angles.size} headings`);

  t('drips run downwards, each column starting at its own moment');
  const drip = plan('drip');
  const cols = new Map();
  for (const s of drip) {
    const key = Math.round(s.x / 40);
    if (!cols.has(key)) cols.set(key, []);
    cols.get(key).push(s);
  }
  const wrongWay = [...cols.values()].filter((c) => c.length > 2
    && c.some((s, i) => i && s.y < c[i - 1].y - 1)).length;
  const starts = new Set([...cols.values()].map((c) => Math.round(c[0].t * 20)));
  ok(wrongWay === 0 && starts.size > 1, `${wrongWay} columns run upwards, ${starts.size} distinct starts`);

  t('flung marks land all over, not in a march across the frame');
    // Flung marks sit on a jittered grid in shuffled order, so no bald patch
    // survives to the end.
  const flung = plan('random');
  let marches = 0;
  for (let i = 1; i < flung.length; i += 1) {
    if (Math.hypot(flung[i].x - flung[i - 1].x, flung[i].y - flung[i - 1].y) < flung[i].r) marches += 1;
  }
  ok(marches < flung.length * 0.35, `${marches} of ${flung.length} marks landed beside the last`);

  t('the same seed gives the same marks, a different seed different ones');
  const key = (st) => st.map((s) => `${s.x.toFixed(2)},${s.y.toFixed(2)},${s.scale.toFixed(3)},${s.t.toFixed(4)}`).join('|');
  ok(key(plan('random', ROUND, { seed: 5 })) === key(plan('random', ROUND, { seed: 5 }))
    && key(plan('random', ROUND, { seed: 5 })) !== key(plan('random', ROUND, { seed: 6 })), 'repeatable, and seeded');

  t('a bigger density means more, smaller marks');
  const few = plan('random', ROUND, { density: 6 });
  const many = plan('random', ROUND, { density: 40 });
  ok(many.length > few.length && many[0].r < few[0].r,
    `${few.length}@${few[0].r.toFixed(0)}px vs ${many.length}@${many[0].r.toFixed(0)}px`);

  t('every shipped brush declares a motion the catalog offers');
  const patterns = new Set(G.MATTE_PATTERNS.map((p) => p.key));
  ok(G.SHIPPED_MATTES.every((m) => patterns.has(m.pattern) && m.density > 0)
    && new Set(G.SHIPPED_MATTES.map((m) => m.pattern)).size >= 3,
  G.SHIPPED_MATTES.map((m) => `${m.key}:${m.pattern}`).join(' '));

  t('a flow saved before brushes existed gets its shape\'s own motion');
    // A config naming only a shape takes its defaults from that shape's brush.
  const old = G.matteSettings({ matte: 'paint-drip' });
  ok(old.pattern === 'drip' && old.density === 13 && old.seed === 7, JSON.stringify(old));

  t('and the painter and the builder agree on the key, whatever the config omits');
    // The painter and the builder must compute the same key, or a matte falls
    // back to a fade.
  ok(G.matteRef({ matte: 'paint-drip' })
      === G.matteRef({ matte: 'paint-drip', pattern: 'drip', density: 13, seed: 7 }),
  G.matteRef({ matte: 'paint-drip' }));

  t('a matte is keyed by its whole plan, not just its shape');
    // One shape with different brushes is two mattes.
  ok(G.matteRef({ matte: 'ink-splat', pattern: 'random', density: 16, seed: 7 })
      !== G.matteRef({ matte: 'ink-splat', pattern: 'pencil', density: 16, seed: 7 })
    && G.matteRef({ matte: 'ink-splat', pattern: 'random', density: 16, seed: 7 })
      !== G.matteRef({ matte: 'ink-splat', pattern: 'random', density: 17, seed: 7 })
    && G.matteRef({ matte: 'a', pattern: 'random', density: 1, seed: 2 })
      === G.matteRef({ matte: 'a', pattern: 'random', density: 1, seed: 2 }), 'plan in the key');

  t('what the brush misses closes from its edges, over the tail');
  const map = new Float32Array(16 * 8).fill(1);
  for (let i = 0; i < 16 * 4; i += 1) map[i] = 0.2;      // top half painted
  const missed = G.fillUncovered(map, 16, 8, 0.9);
  ok(Math.abs(missed - 0.5) < 1e-6 && map[16 * 4] > 0.9 && map[16 * 7] > map[16 * 4]
    && map[16 * 7] <= 1.0001, `${(missed * 100).toFixed(0)}% missed, ${map[16 * 4].toFixed(2)}..${map[16 * 7].toFixed(2)}`);

  t('the distance field is exact, and not square-bound');
  const n = 64;
  const ink = new Float32Array(n * n);
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) ink[y * n + x] = Math.hypot(x - 32, y - 32) < 10 ? 1 : 0;
  const df = G.distanceField(ink, n, n, 0.5);
  const wide = new Float32Array(20 * 10); wide[5 * 20 + 3] = 1;   // one ink pixel in a 20x10 field
  const dw = G.distanceField(wide, 20, 10, 0.5);
    // The disc is `< 10`, so its outermost ink is at x = 41: twenty pixels out
    // is eleven from the ink.
  ok(Math.abs(df[32 * n + 52] - 11) < 0.01 && df[32 * n + 32] === 0
    && Math.abs(dw[5 * 20 + 19] - 16) < 0.01 && Math.abs(dw[0 * 20 + 3] - 5) < 0.01,
  `${df[32 * n + 52].toFixed(2)} at 20px; wide ${dw[5 * 20 + 19].toFixed(2)},${dw[3].toFixed(2)}`);

  t('the matte shader perturbs the frontier with animated noise');
  ok(/fbm\(/.test(G.MATTE_SHADER) && /progress \* flow/.test(G.MATTE_SHADER)
    && G.parseUniforms(G.MATTE_SHADER).some((u) => u.name === 'ragged' && u.default > 0), 'ragged, flowing');

  t('and a picture with no transparency is used as its own luminance');
  const lumaMap = G.lumaTimeMap(new Float32Array([1, 0.25, 0]));
  ok(lumaMap[0] === 0 && lumaMap[1] === 0.75 && lumaMap[2] === 1, Array.from(lumaMap).join(','));

  t('the runner declines politely without a canvas');
  ok(G.renderGlTransition({}, 'WaterDrop', {}, 0.5, { x: 0, y: 0, w: 10, h: 10 }, {}, () => {}) === false, 'false, no throw');

  console.log(failures ? `\n${failures} FAILED` : '\nall green');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
