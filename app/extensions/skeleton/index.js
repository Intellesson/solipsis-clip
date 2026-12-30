// Skeleton: bones drawn in a clip's picture and posed. Setting up, dragging
// draws bones; after that it turns them. The sums are in bones.js, the bending
// in extensions/puppet/mesh.js.

import { ed, changed, checkpoint, selectedClips, select } from '/js/editor.js';
import { trackOf, valueAt, isAnimated, withValue, endOf, findClip } from '/js/model.js';
import { secs, TICKS } from '/js/time.js';
import { addEffect } from '/js/apply.js';
import { chooseTool } from '/js/toolbar.js';
import { inClip, outOf, toScreen } from '/js/stage.js';
import { clipTime } from '/js/controls.js';
import { flash } from '/js/app.js';
import { clipKinds } from '/js/registry.js';
import { squares, shareOf, draw, looped } from '/ext/puppet/mesh.js';
import { LOOPS } from '/ext/puppet/index.js';
import { placed, put, reach, lineOff, depthOf, without, skinned, nearest } from './bones.js';

const none = (b) => b.map(() => [0, 0, 0]);
export function activate(api) {
  const poseAt = (e, t) => { const p = e.params, q = valueAt(p.pose, looped(p.pose, t, p.loop)); return p.bones.map((_b, i) => (Array.isArray(q) && q[i]) || [0, 0, 0]); };
  // Swaying: more towards the ends, each bone a little after the one it hangs on.
  const swayed = (bones, pose, p, t) => { if (!p.sway) return pose; const w = secs(t) * p.speed * 0.0628; return pose.map(([r, x, y], i) => { const n = depthOf(bones, i); return [r + (Math.sin(w - n * p.lag * 0.02) + 0.35 * Math.sin(w * 1.7 - n * 1.1 + 1)) * p.sway * (0.35 + n * 0.3), x, y]; }); };
  api.effects.add({
    kind: 'skeleton', name: 'Skeleton', category: 'Animation',
    params: {
      setup: { label: 'Set Up Bones', type: 'check', value: true, moves: false, tip: 'On: dragging draws bones and the picture is at rest. Off: dragging poses them' }, loop: LOOPS, bend: { label: 'Joint Softness', unit: '%', value: 50, min: 0, max: 100, moves: false },
      sway: { label: 'Sway', unit: '°', value: 0, min: 0, max: 60, tip: 'Moves by itself, more towards the ends' }, speed: { label: 'Sway Speed', unit: '%', value: 60, min: 0, max: 400, moves: false, when: (p) => p.sway }, lag: { label: 'Sway Lag', unit: '%', value: 40, min: 0, max: 200, moves: false, when: (p) => p.sway },
      bones: { label: 'Bones', value: [], hidden: true }, pose: { label: 'Pose', value: [], hidden: true },
    },
    // As far as the bones' ends go past the edges, and what lies round them.
    spread(p, full, clip, time) {
      const e = clip.effects.find((x) => x.on && x.kind === 'skeleton'); if (!e || p.setup || !p.bones?.length) return 0; const M = placed(p.bones, swayed(p.bones, poseAt(e, time), p, time));
      return Math.max(...full) * 0.2 + Math.max(0, ...p.bones.flatMap((b, i) => [b.a, b.b].flatMap((q) => { const [x, y] = put(M[i], q); return [-x, -y, x - full[0], y - full[1]]; })));
    },
    canvas(picture, { params: p, clip, time, full, scale, edge }) {
      const e = clip.effects.find((x) => x.on && x.kind === 'skeleton'), bones = p.bones; if (!e || p.setup || !bones?.length) return picture; const pose = swayed(bones, poseAt(e, time), p, time);
      const own = clipKinds.get(clip.kind)?.skin, M = placed(bones, pose);
      // What can bend its own outlines does, and stays sharp.
      if (own) { const out = new OffscreenCanvas(picture.width, picture.height), g = out.getContext('2d'); g.setTransform(scale, 0, 0, scale, edge, edge); own(g, clip, time, { bones, M, put, hard: 7 - p.bend * 0.045 }); return out; }
      const s = squares(picture, full, scale, edge), w = shareOf(s, bones.map((b) => [...b.a, ...b.b]), 7 - p.bend * 0.045); return draw(picture, s, skinned(s, w, M), scale, edge, nearest(w));
    },
  });
  const one = () => selectedClips().find((c) => trackOf(ed.project, c)?.kind === 'picture' && ed.t >= c.at && ed.t < endOf(c)), effectOf = (c) => c?.effects.find((e) => e.kind === 'skeleton'), at = (c, [x, y]) => { const o = outOf(c, x, y); return toScreen(o.x, o.y); };
  const shown = (c, f) => { const { bones, setup } = f.params, M = placed(bones, setup ? none(bones) : poseAt(f, clipTime(c))); return bones.map((b, i) => [at(c, put(M[i], b.a)), at(c, put(M[i], b.b))]); };
  const r1 = (p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10], off = (a, e) => Math.hypot(a[0] - e.sx, a[1] - e.sy), joined = (b, up) => !!up && Math.hypot(b.a[0] - up.b[0], b.a[1] - up.b[1]) < 4;
  let drag = null;
  const pose = (d, v) => { const p = d.f.params.pose; d.f.params.pose = isAnimated(p) ? withValue(p, d.t, v, 'ease') : { k: [[d.t, v, 'ease']] }; changed('doc'); };
  api.tools.add({
    id: 'skeleton', name: 'Skeleton', order: 35, cursor: 'crosshair', description: 'Drag to draw bones, each from the end of another or near it; with Set Up Bones off, drag to turn them, or an end to reach with it (Shift: only turn). Ctrl-drag moves a joint, Alt-click takes a bone out.', icon: '<path d="M6.500 4a2 2 0 1 0-2 2.500c1 0 1.500 0 2 .500l9.500 9.500c.500.500.500 1 .500 2a2 2 0 1 0 2.500-2 2 2 0 1 0-2-2.500c-1 0-1.500 0-2-.500L7 5.500c-.500-.500-.500-.500-.500-1.500z"/>',
    stage: {
      down(e) {
        const c = one() || e.clip(); if (!c) return; if (!ed.sel.has(c.id)) select([c.id]); const at_ = r1(inClip(c, e.x, e.y)); let f = effectOf(c); if (!f) { addEffect('skeleton', [c], { setup: true }); f = effectOf(c); }
        const { bones } = f.params, S = shown(c, f), tip = S.reduce((m, [, b], i) => (off(b, e) < m[0] ? [off(b, e), i] : m), [13, -1])[1], line = S.reduce((m, [a, b], i) => { const d = lineOff([e.sx, e.sy], a, b); return d < m[0] ? [d, i] : m; }, [9, -1])[1], t = clipTime(c);
        if (e.alt) { const i = tip >= 0 ? tip : line; if (i < 0) return; checkpoint('Delete Bone'); const { keep, bones: left } = without(bones, i), cut = (l) => (Array.isArray(l) ? keep.map((k) => l[k]) : l); f.params.bones = left; f.params.pose = isAnimated(f.params.pose) ? { k: f.params.pose.k.map(([q, v, z]) => [q, cut(v), z]) } : cut(f.params.pose); changed('doc'); return; }
        if (!f.params.setup) {
          if (!bones.length) return; const root = off(S[0][0], e) < 12 ? 0 : -1, i = tip >= 0 ? tip : root >= 0 ? root : line; if (i < 0) { flash('Drag a bone, or turn Set Up Bones on to draw one'); return; }
          checkpoint('Pose'); const leaf = !bones.some((b) => b.p === i), M = placed(bones, poseAt(f, t)); drag = { how: tip < 0 && root >= 0 ? 'move' : tip >= 0 && leaf && joined(bones[i], bones[bones[i].p]) ? 'reach' : 'turn', c, f, i, t, was: poseAt(f, t), from: at_, grip: put(M[i], bones[i].b), M }; return;
        }
        if (e.ctrl && (tip >= 0 || S.some(([a]) => off(a, e) < 12))) { checkpoint('Move Joint'); const p = tip >= 0 ? bones[tip].b : bones[S.findIndex(([a]) => off(a, e) < 12)].a; drag = { how: 'joint', c, f, ends: bones.flatMap((b, i) => ['a', 'b'].filter((k) => Math.hypot(b[k][0] - p[0], b[k][1] - p[1]) < 0.5).map((k) => [i, k])) }; return; }
        checkpoint('Bone'); const near = bones.reduce((m, b, i) => { const d = lineOff(at_, b.a, b.b); return d < m[0] ? [d, i] : m; }, [Infinity, -1])[1], a = tip >= 0 ? bones[tip].b : at_;
        f.params.bones = [...bones, { p: tip >= 0 ? tip : near, a: [...a], b: [...at_] }]; if (isAnimated(f.params.pose)) f.params.pose = { k: f.params.pose.k.map(([q, v, z]) => [q, [...v, [0, 0, 0]], z]) }; drag = { how: 'new', c, f, i: bones.length }; changed('doc');
      },
      move(e) {
        const d = drag; if (!d) return; const p = r1(inClip(d.c, e.x, e.y)), { bones } = d.f.params;
        if (d.how === 'new') { d.f.params.bones = bones.map((b, i) => (i === d.i ? { ...b, b: p } : b)); changed('doc'); }
        else if (d.how === 'joint') { d.f.params.bones = bones.map((b, i) => { const n = { ...b }; for (const [k, w] of d.ends) if (k === i) n[w] = p; return n; }); changed('doc'); }
        else if (d.how === 'move') pose(d, d.was.map((v, i) => (i ? v : [v[0], v[1] + p[0] - d.from[0], v[2] + p[1] - d.from[1]])));
        else { const a = put(d.M[d.i], bones[d.i].a), t = Math.atan2(p[1] - a[1], p[0] - a[0]) - Math.atan2(d.from[1] - a[1], d.from[0] - a[0]), g = d.grip, to = d.how === 'reach' && !e.shift ? [g[0] + p[0] - d.from[0], g[1] + p[1] - d.from[1]] : [a[0] + (g[0] - a[0]) * Math.cos(t) - (g[1] - a[1]) * Math.sin(t), a[1] + (g[0] - a[0]) * Math.sin(t) + (g[1] - a[1]) * Math.cos(t)]; pose(d, reach(bones, d.was, d.i, to, d.how === 'reach' && !e.shift).map((v) => v.map((n) => Math.round(n * 100) / 100))); }
      },
      up() { const d = drag; drag = null; if (d?.how === 'new') { const b = d.f.params.bones[d.i], [p, q] = [at(d.c, b.a), at(d.c, b.b)]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 6) { d.f.params.bones = d.f.params.bones.slice(0, -1); changed('doc'); } } },
    },
    draw(g) {
      const c = one(), f = effectOf(c); if (!f) return; const set = f.params.setup; g.lineJoin = 'round';
      shown(c, f).forEach(([a, b], i) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, w = Math.min(8, l * 0.2), k = Math.min(l * 0.25, 16); g.beginPath(); g.moveTo(...a); g.lineTo(a[0] + x * k - y * w, a[1] + y * k + x * w); g.lineTo(...b); g.lineTo(a[0] + x * k + y * w, a[1] + y * k - x * w); g.closePath(); g.fillStyle = drag?.i === i ? '#ffffffcc' : set ? '#7fd8ff99' : '#ffd34d99'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#000'; g.stroke(); for (const p of [a, b]) { g.beginPath(); g.arc(p[0], p[1], 4, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke(); } });
    },
  });
  const menu = 'E&xtensions/S&keleton', has = () => !!effectOf(one());
  api.commands.add('skeleton.tool', () => chooseTool('skeleton'), { label: '&Draw Bones', menu });
  api.commands.add('skeleton.setup', () => { const f = effectOf(one()); checkpoint('Set Up Bones'); f.params.setup = !f.params.setup; changed('doc'); }, { label: '&Set Up Bones', menu, enabled: has, checked: () => !!effectOf(one())?.params.setup });
  api.commands.add('skeleton.rest', () => { const c = one(), f = effectOf(c), p = f.params, t = clipTime(c), v = none(p.bones); checkpoint('Pose'); p.pose = isAnimated(p.pose) ? withValue(p.pose, t, v, 'ease') : { k: [[t, v, 'ease']] }; changed('doc'); }, { label: 'Back to &Rest Here', menu, enabled: has });
  api.agent.tool({
    name: 'pose_bones', kind: 'edit', description: 'Puts a skeleton in a clip\'s picture and poses it. bones: [{ name, from: [x, y], to: [x, y], parent: name or null }] in the clip\'s own pixels, at rest, parents first; later ones are drawn over earlier. poses: [{ time: seconds from the clip\'s start, turns: { <name>: degrees, clockwise, against rest }, move: [dx, dy] of the first bone, ease? }]. loop: once, cycle (a walk: end on the first pose) or swing. sway: degrees it moves by itself.',
    input_schema: { type: 'object', properties: { clip: { type: 'string' }, bones: { type: 'array', items: { type: 'object' } }, poses: { type: 'array', items: { type: 'object' } }, loop: { type: 'string', enum: ['once', 'cycle', 'swing'] }, sway: { type: 'number' }, speed: { type: 'number' }, softness: { type: 'number' } }, required: ['clip', 'bones'] },
    run(i) {
      const c = findClip(ed.project, i.clip)?.clip; if (!c) throw new Error(`There is no clip ${i.clip}.`); const names = i.bones.map((b) => b.name), bones = i.bones.map((b, n) => { const p = b.parent ? names.indexOf(b.parent) : -1; if (b.parent && (p < 0 || p >= n)) throw new Error(`${b.name} hangs on ${b.parent}, which must come before it.`); return { p, a: [...b.from], b: [...b.to] }; });
      if (!effectOf(c)) addEffect('skeleton', [c]); else checkpoint('Pose'); const p = effectOf(c).params; Object.assign(p, { bones, setup: false, pose: i.poses?.length ? { k: i.poses.map((q) => [Math.round(q.time * TICKS), names.map((n, k) => [q.turns?.[n] || 0, k ? 0 : q.move?.[0] || 0, k ? 0 : q.move?.[1] || 0]), q.ease || 'ease']).sort((a, b) => a[0] - b[0]) } : none(bones) });
      for (const [k, to] of [['loop', 'loop'], ['sway', 'sway'], ['speed', 'speed'], ['softness', 'bend']]) if (i[k] !== undefined) p[to] = i[k]; changed('doc'); return `${bones.length} bones, ${i.poses?.length || 0} poses.`;
    },
  });
}
