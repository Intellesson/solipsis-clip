// Puppet: pins put in a picture and dragged. rest is where they were put,
// pose where they are, a value whose keyframes are poses: [[x, y]] in the
// clip's own pixels. The bending is in mesh.js.

import { ed, changed, checkpoint, selectedClips, select } from '/js/editor.js';
import { trackOf, valueAt, isAnimated, withValue, endOf, findClip } from '/js/model.js';
import { secs, TICKS } from '/js/time.js';
import { addEffect } from '/js/apply.js';
import { chooseTool } from '/js/toolbar.js';
import { inClip, outOf, toScreen } from '/js/stage.js';
import { clipTime } from '/js/controls.js';
import { squares, shareOf, bend, draw, looped } from './mesh.js';

export const LOOPS = { label: 'Repeat', type: 'choice', value: 'once', moves: false, options: [['once', 'Off'], ['cycle', 'From the Start'], ['swing', 'There and Back']], tip: 'Goes on with the keyframes after the last' };
const rawOf = (clip, kind) => clip.effects.find((e) => e.on && e.kind === kind);
export function activate(api) {
  // Where the pins are at a time, their swaying too.
  const poseAt = (e, t) => { const p = e.params, rest = p.rest || [], q = valueAt(p.pose, looped(p.pose, t, p.loop)); return rest.map((r, i) => (Array.isArray(q) && q[i]) || r); };
  const swayed = (pose, rest, p, t, size) => { if (!p.sway) return pose; const base = Math.max(...rest.map((r) => r[1])); return pose.map(([x, y], i) => { const up = Math.max(0, base - rest[i][1]) / Math.max(1, size[1]), s = Math.sin(secs(t) * p.speed * 0.0628 - up * p.lag * 0.05) + 0.3 * Math.sin(secs(t) * p.speed * 0.0628 * 2.3 - up * 4); return [x + s * up ** 1.4 * p.sway * size[1] * 0.004, y]; }); };
  api.effects.add({
    kind: 'puppet', name: 'Puppet', category: 'Animation',
    params: {
      loop: LOOPS, stiff: { label: 'Stiffness', unit: '%', value: 50, min: 0, max: 100, moves: false }, sway: { label: 'Sway', unit: '%', value: 0, min: 0, max: 200, tip: 'Moves by itself, more the higher up; the lowest pin stays still' }, speed: { label: 'Sway Speed', unit: '%', value: 60, min: 0, max: 400, moves: false, when: (p) => p.sway }, lag: { label: 'Sway Lag', unit: '%', value: 40, min: 0, max: 200, moves: false, when: (p) => p.sway },
      rest: { label: 'Pins', value: [], hidden: true }, pose: { label: 'Pose', value: [], hidden: true },
    },
    spread(p, full, clip, time) { const e = rawOf(clip, 'puppet'); if (!e || !p.rest?.length) return 0; const q = swayed(poseAt(e, time), p.rest, p, time, full), far = Math.max(...q.map((v, i) => Math.hypot(v[0] - p.rest[i][0], v[1] - p.rest[i][1]))); return far < 0.01 ? 0 : far * 1.3 + (q.length > 1 ? Math.max(...full) * 0.2 : 0); },
    canvas(picture, { params: p, clip, time, full, scale, edge }) {
      const e = rawOf(clip, 'puppet'), rest = p.rest; if (!e || !rest?.length) return picture; const pose = swayed(poseAt(e, time), rest, p, time, full); if (pose.every((q, i) => Math.abs(q[0] - rest[i][0]) + Math.abs(q[1] - rest[i][1]) < 0.01)) return picture;
      const s = squares(picture, full, scale, edge), w = shareOf(s, rest.map(([x, y]) => [x, y, x, y]), 2 + (p.stiff / 100) * 2.4); return draw(picture, s, bend(s, w, rest, pose), scale, edge);
    },
  });
  const one = () => selectedClips().find((c) => trackOf(ed.project, c)?.kind === 'picture' && ed.t >= c.at && ed.t < endOf(c)), effectOf = (c) => c?.effects.find((e) => e.kind === 'puppet'), at = (c, [x, y]) => { const o = outOf(c, x, y); return toScreen(o.x, o.y); };
  const near = (c, e) => { const f = effectOf(c), l = f ? poseAt(f, clipTime(c)) : []; return l.map((p) => Math.hypot(...at(c, p).map((v, i) => v - [e.sx, e.sy][i]))).reduce((b, d, i) => (d < b[0] ? [d, i] : b), [12, -1])[1]; };
  let drag = null;
  api.tools.add({
    id: 'puppet', name: 'Puppet', order: 34, cursor: 'crosshair', description: 'Click to put a pin in the picture, drag a pin to bend it: each pose is a keyframe. Alt-click takes a pin out.', icon: '<circle cx="12" cy="5" r="2.500"/><path d="M12 7.500V15M12 9.500L6.500 13M12 9.500L18 7M12 15l-3.500 6M12 15l4 5.500"/><circle cx="18.500" cy="6.500" r="1.500" fill="currentColor"/>',
    stage: {
      down(e) {
        const c = one() || e.clip(); if (!c) return; if (!ed.sel.has(c.id)) select([c.id]); const p = inClip(c, e.x, e.y), i = near(c, e); let f = effectOf(c);
        if (e.alt) { if (i >= 0) { checkpoint('Delete Pin'); const cut = (l) => l.filter((_q, k) => k !== i); f.params.rest = cut(f.params.rest); f.params.pose = isAnimated(f.params.pose) ? { k: f.params.pose.k.map(([t, v, z]) => [t, cut(v), z]) } : cut(poseAt(f, clipTime(c))); changed('doc'); } return; }
        if (i >= 0) { checkpoint('Pose'); drag = { c, f, i, t: clipTime(c), was: poseAt(f, clipTime(c)) }; return; }
        if (!f) { addEffect('puppet', [c]); f = effectOf(c); } else checkpoint('Pin');
        // A pin is put where the picture is now: its rest is there before the bending.
        const t = clipTime(c), here = poseAt(f, t), rest = f.params.rest, r = unbent(rest, here, [p.x, p.y]); f.params.rest = [...rest, r]; f.params.pose = isAnimated(f.params.pose) ? { k: f.params.pose.k.map(([q, v, z]) => [q, [...v, q === t ? [p.x, p.y] : r], z]) } : [...here, [p.x, p.y]]; changed('doc');
      },
      move(e) { if (!drag) return; const p = inClip(drag.c, e.x, e.y), pose = drag.was.map((q, k) => (k === drag.i ? [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10] : q)), v = drag.f.params.pose; drag.f.params.pose = isAnimated(v) ? withValue(v, drag.t, pose, 'ease') : { k: [[drag.t, pose, 'ease']] }; changed('doc'); },
      up() { drag = null; },
    },
    draw(g) { const c = one(), f = effectOf(c); if (!f) return; poseAt(f, clipTime(c)).forEach((p, i) => { const [x, y] = at(c, p); g.beginPath(); g.arc(x, y, 6, 0, 7); g.fillStyle = drag?.i === i ? '#fff' : '#ffd34d'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#000'; g.stroke(); }); },
  });
  // About where a place on the bent picture was before.
  const unbent = (rest, pose, p) => { if (!rest.length) return p; const w = pose.map((q) => 1 / (Math.hypot(q[0] - p[0], q[1] - p[1]) + 1) ** 3), s = w.reduce((a, b) => a + b, 0); return [0, 1].map((k) => Math.round((p[k] - pose.reduce((v, q, i) => v + (w[i] / s) * (q[k] - rest[i][k]), 0)) * 10) / 10); };
  api.agent.tool({
    name: 'pose_pins', kind: 'edit', description: 'Puts pins in a clip\'s picture and moves them, bending it (the Puppet effect). pins: [[x, y]] in the clip\'s own pixels. poses: [{ time: seconds from the clip\'s start, pins: [[x, y] or null for where it was put] }]. loop: once, cycle or swing. sway: percent, moves by itself, the lowest pin staying still.',
    input_schema: { type: 'object', properties: { clip: { type: 'string' }, pins: { type: 'array', items: { type: 'array', items: { type: 'number' } } }, poses: { type: 'array', items: { type: 'object' } }, loop: { type: 'string', enum: ['once', 'cycle', 'swing'] }, sway: { type: 'number' }, speed: { type: 'number' } }, required: ['clip', 'pins'] },
    run(i) { const c = findClip(ed.project, i.clip)?.clip; if (!c) throw new Error(`There is no clip ${i.clip}.`); if (!effectOf(c)) addEffect('puppet', [c]); else checkpoint('Pose'); const p = effectOf(c).params; p.rest = i.pins.map(([x, y]) => [x, y]); p.pose = i.poses?.length ? { k: i.poses.map((q) => [Math.round(q.time * TICKS), p.rest.map((r, n) => q.pins?.[n] || r), q.ease || 'ease']).sort((a, b) => a[0] - b[0]) } : p.rest; for (const k of ['loop', 'sway', 'speed']) if (i[k] !== undefined) p[k] = i[k]; changed('doc'); return `${p.rest.length} pins, ${i.poses?.length || 0} poses.`; },
  });
  api.commands.add('puppet.tool', () => chooseTool('puppet'), { label: '&Puppet Pins', menu: 'E&xtensions/P&uppet' });
  api.commands.add('puppet.rest', () => { const c = one(), f = effectOf(c), t = clipTime(c); checkpoint('Pose'); f.params.pose = isAnimated(f.params.pose) ? withValue(f.params.pose, t, f.params.rest, 'ease') : { k: [[t, f.params.rest, 'ease']] }; changed('doc'); }, { label: 'Back to &Rest Here', menu: 'E&xtensions/P&uppet', enabled: () => !!effectOf(one()) });
}
