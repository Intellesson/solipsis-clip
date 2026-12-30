// Cut Out: something painted over is found (cut.js) and followed, its outline kept
// as a value with a key for each picture: [[x, y, x, y, …], …] in the clip's pixels.
// strokes are kept too, so that a picture put right by hand stays as it was put.

import { ed, changed, checkpoint, selectedClips, select, setTime } from '/js/editor.js';
import { trackOf, valueAt, isAnimated, endOf, findClip } from '/js/model.js';
import { control, el } from '/js/controls.js';
import { timecode, TICKS } from '/js/time.js';
import { working } from '/js/loading.js';
import { chooseTool } from '/js/toolbar.js';
import { toScreen, inClip, outOf } from '/js/stage.js';
import { addEffect } from '/js/apply.js';
import { flash } from '/js/app.js';
import { reader, framesOf, nowIn } from '/ext/tracking/look.js';
import { pyramid } from '/ext/tracking/flow.js';
import { begin, next, known, painted, filled, plainer } from './cut.js';

const SIDE = 448, one = () => selectedClips().find((c) => trackOf(ed.project, c)?.kind === 'picture' && ed.t >= c.at && ed.t < endOf(c)), effectOf = (c) => c?.effects.find((e) => e.kind === 'cut-out'), near = (a, b) => Math.abs(a - b) < TICKS / 500;
const keyAt = (e, t) => (isAnimated(e.params.shape) ? e.params.shape.k.find((k) => near(k[0], t)) : null), lit = (l, k) => (l || []).map((q) => { const o = []; for (let i = 0; i < q.length; i += 2) o.push([q[i] * k, q[i + 1] * k]); return o; }), kept = (lines, k) => lines.map((l) => plainer(l, 0.3)).filter((l) => l.length > 2).map((l) => l.flat().map((v) => Math.round((v / k) * 10) / 10));
function put(e, t, shape) { const k = (isAnimated(e.params.shape) ? e.params.shape.k : []).filter((q) => !near(q[0], t)); k.push([Math.max(0, t), shape, 'hold']); e.params.shape = { k: k.sort((a, b) => a[0] - b[0]) }; }
async function picture(r, t) { const { ctx, grey } = await r.at(t); return { rgb: ctx.getImageData(0, 0, r.w, r.h).data, w: r.w, h: r.h, grey: pyramid(grey()) }; }
const told = (e, t, k, w, h, only = null) => painted((only || (e.params.strokes || []).filter((s) => near(s.t, t))).map((s) => ({ keep: s.keep, w: s.w * k, pts: s.pts.map((p) => [p[0] * k, p[1] * k]) })), w, h);

// Finds it at the playhead from the strokes there; fresh: those just painted. The caller has made the checkpoint.
export async function find(c, fresh = null) {
  const e = effectOf(c), t = nowIn(c), r = reader(c, SIDE);
  try {
    const pic = await picture(r, t), had = keyAt(e, t) || (isAnimated(e.params.shape) ? [0, valueAt(e.params.shape, t)] : null), was = had?.[1]?.length ? filled(lit(had[1], r.scale), r.w, r.h) : null;
    const got = begin(pic, told(e, t, r.scale, r.w, r.h), was, was && fresh ? told(e, t, r.scale, r.w, r.h, fresh) : null); if (got) put(e, t, kept(got.lines, r.scale)); changed('doc'); return !!got?.lines.length;
  } finally { r.close(); }
}
// Follows it from the playhead, on (1) or back (-1), to the next picture put right by hand.
export async function follow(c, ways) {
  const e = effectOf(c), t0 = nowIn(c); if (!e || !isAnimated(e.params.shape)) { flash('Paint over what stays first'); chooseTool('cut-out'); return null; }
  const start = keyAt(e, t0)?.[1] || valueAt(e.params.shape, t0), found = [], said = new Set((e.params.strokes || []).map((s) => s.t)), all = framesOf(c), i0 = all.findIndex((x) => near(x, t0)); let weak = null;
  await working('Cutting out', async (job) => {
    for (const [n, way] of ways.entries()) {
      const list = way > 0 ? all.slice(i0) : all.slice(0, i0 + 1).reverse(), r = reader(c, SIDE);
      try {
        let a = null, cut = null, whole = null; for (const [i, t] of list.entries()) {
          if (job.cancelled()) return; const b = await picture(r, t); if (!a) { const lines = lit(start, r.scale); cut = { x: filled(lines, r.w, r.h), lines }; whole = known(b, cut.x); } else { if ([...said].some((s) => near(s, t))) break; cut = next(cut, a, b, whole); if (!cut.lines.length) { weak ??= t; break; } if (cut.sure < 0.62) weak ??= t; found.push([t, kept(cut.lines, r.scale)]); }
          a = b; if (i % 3 === 0) { job.progress((n + (i + 1) / list.length) / ways.length, timecode(c.at + t, ed.project.rate)); await new Promise((q) => setTimeout(q)); }
        }
      } finally { r.close(); }
    }
  });
  if (!found.length) return null; checkpoint('Cut Out'); for (const [t, s] of found) put(e, t, s); if (!keyAt(e, t0)) put(e, t0, start); changed('doc'); return { frames: found.length, weak: weak === null ? null : c.at + weak };
}
function trace(g, shape) { g.beginPath(); for (const l of shape || []) { for (let i = 0; i < l.length; i += 2) g[i ? 'lineTo' : 'moveTo'](l[i], l[i + 1]); g.closePath(); } }

export function activate(api) {
  api.effects.add({
    kind: 'cut-out', name: 'Cut Out', category: 'Masks', first: true,
    params: { feather: { label: 'Soft Edge', unit: 'px', value: 2, min: 0, max: 100, step: 0.5 }, grow: { label: 'Expand', unit: 'px', value: 0, min: -60, max: 60, step: 0.5 }, invert: { label: 'All But It', type: 'check', value: false, moves: false }, shape: { label: 'Outline', value: 0, hidden: true }, strokes: { label: 'Strokes', value: [], hidden: true } },
    canvas(pic, { params: p, clip, time, scale, edge }) {
      const e = clip.effects.find((x) => x.on && x.kind === 'cut-out'); if (!isAnimated(e?.params.shape)) return pic; const shape = valueAt(e.params.shape, time + 2), m = new OffscreenCanvas(pic.width, pic.height), g = m.getContext('2d'); g.setTransform(scale, 0, 0, scale, edge, edge); g.lineJoin = 'round'; trace(g, shape); g.fill('evenodd');
      if (p.grow) { if (p.grow < 0) g.globalCompositeOperation = 'destination-out'; g.lineWidth = Math.abs(p.grow) * 2; g.stroke(); } const out = new OffscreenCanvas(pic.width, pic.height), o = out.getContext('2d'); o.drawImage(pic, 0, 0); o.globalCompositeOperation = p.invert ? 'destination-out' : 'destination-in'; if (p.feather) o.filter = `blur(${(p.feather * scale) / 2}px)`; o.drawImage(m, 0, 0); return out;
    },
  });
  const set = { size: 24 }; let drag = null, whole = null, reading = '', busy = false;
  // The whole picture, to paint on what was cut away too.
  const ask = (c, t) => { const k = `${c.id}|${t}`; if (reading === k) return; reading = k; const r = reader(c, 1100); r.at(t).then(() => { if (reading === k) { whole = { k, canvas: r.canvas, size: r.size }; changed('view'); } }).catch(() => {}).finally(() => { r.close(); }); };
  const flat = (g, c) => { const at = (x, y) => { const o = outOf(c, x, y); return toScreen(o.x, o.y); }, o = at(0, 0), u = at(100, 0), v = at(0, 100); g.transform((u[0] - o[0]) / 100, (u[1] - o[1]) / 100, (v[0] - o[0]) / 100, (v[1] - o[1]) / 100, ...o); return Math.hypot(u[0] - o[0], u[1] - o[1]) / 100; };
  api.tools.add({
    id: 'cut-out', name: 'Cut Out', order: 36, cursor: 'crosshair', description: 'Paint over what stays; hold Alt to paint over what goes. [ and ] change the size.', icon: '<path d="M12 4c3 0 4.500 2 4.500 4.500S15 12 14 13c3.500 1 5 3 5 7H5c0-4 1.500-6 5-7-1-1-2.500-2-2.500-4.500S9 4 12 4z" stroke-dasharray="2.500 1.800"/>',
    stage: {
      down(e) { if (busy) return; const c = one() || e.clip(); if (!c) return; if (!ed.sel.has(c.id)) select([c.id]); const p = inClip(c, e.x, e.y); drag = { c, keep: !e.alt, pts: [[p.x, p.y]] }; },
      move(e) { if (!drag) return; const p = inClip(drag.c, e.x, e.y), l = drag.pts.at(-1); if (Math.hypot(p.x - l[0], p.y - l[1]) > 2) { drag.pts.push([Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]); changed('view'); } },
      async up() {
        const d = drag; drag = null; if (!d) return; const c = d.c; let e = effectOf(c); if (!e) { if (!d.keep) { flash('Paint over what stays first'); return; } addEffect('cut-out', [c]); e = effectOf(c); } else checkpoint('Cut Out');
        const s = { t: nowIn(c), keep: d.keep, w: set.size, pts: d.pts }; e.params.strokes = [...(e.params.strokes || []), s]; changed('doc'); busy = true; try { await find(c, [s]); } finally { busy = false; }
      },
    },
    key(e) { if (e.key === '[' || e.key === ']') { set.size = Math.max(2, Math.min(400, Math.round(set.size * (e.key === ']' ? 1.25 : 0.8)))); changed('style'); return true; } return false; },
    draw(g) {
      const c = one(); if (!c) return; const f = effectOf(c), t = nowIn(c), shape = f && isAnimated(f.params.shape) ? valueAt(f.params.shape, t + 2) : null; g.save(); const k = flat(g, c);
      if (shape) { const key = `${c.id}|${t}`; ask(c, t); if (whole?.k === key) { const [w, h] = whole.size; g.drawImage(whole.canvas, 0, 0, w, h); trace(g, [[0, 0, w, 0, w, h, 0, h], ...shape]); g.fillStyle = 'rgba(190, 0, 60, 0.45)'; g.fill('evenodd'); } trace(g, shape); g.lineWidth = 3 / k; g.strokeStyle = '#000a'; g.stroke(); g.lineWidth = 1.4 / k; g.strokeStyle = '#ffd34d'; g.stroke(); }
      g.lineCap = g.lineJoin = 'round'; if (drag) { g.beginPath(); drag.pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); if (drag.pts.length === 1) g.lineTo(drag.pts[0][0] + 0.01, drag.pts[0][1]); g.lineWidth = set.size; g.strokeStyle = drag.keep ? 'rgba(60, 220, 120, 0.6)' : 'rgba(255, 60, 60, 0.6)'; g.stroke(); } g.restore();
    },
  });
  let rows = [], buttons = null; const button = (text, title, fn) => { const b = el('button', 'small', text); b.type = 'button'; b.title = title; b.addEventListener('click', fn); return b; };
  const went = (r) => { if (r?.weak != null) { setTime(r.weak); flash('The edge is hard to see from here. Put it right with a stroke and follow on.'); } }, go = async (ways) => went(await follow(one(), ways));
  const clear = () => { const c = one(), e = effectOf(c), t = nowIn(c); checkpoint('Clear Cut Out'); e.params.strokes = (e.params.strokes || []).filter((s) => !near(s.t, t)); const k = isAnimated(e.params.shape) ? e.params.shape.k.filter((q) => !near(q[0], t)) : []; e.params.shape = k.length ? { k } : 0; changed('doc'); };
  api.properties.add({
    id: 'cut-out', title: 'Cut Out', order: 61, when: (l) => l.some((c) => effectOf(c)),
    mount(b) { rows = [control({ label: 'Brush Size', unit: 'px', min: 2, max: 400, step: 1, value: 24, moves: false, holders: () => [[set, 'size']] })]; buttons = el('div', 'track-buttons'); buttons.append(button('Paint', 'Paint over what stays; hold Alt to paint over what goes', () => chooseTool('cut-out')), button('◀ Back', 'Follow it back from the playhead', () => go([-1])), button('◀ Both ▶', 'Follow it both ways from the playhead', () => go([-1, 1])), button('On ▶', 'Follow it on from the playhead', () => go([1])), button('Clear Here', 'Takes away the strokes and the outline of this picture', clear)); b.append(...rows.map((r) => r.el), buttons); },
    render() { for (const r of rows) r.render(); },
  });
  const has = () => isAnimated(effectOf(one())?.params.shape), menu = 'E&xtensions/&Cut Out';
  api.commands.add('cut-out.paint', () => chooseTool('cut-out'), { label: '&Paint', menu, enabled: () => !!one() }); for (const [id, label, w] of [['on', 'Follow &On', [1]], ['back', 'Follow &Back', [-1]], ['both', 'Follow B&oth Ways', [-1, 1]]]) api.commands.add(`cut-out.${id}`, () => go(w), { label, menu, enabled: has });
  api.agent.tool({
    name: 'cut_out', kind: 'edit', description: 'Cuts something out of a clip (rotoscoping): strokes over what stays and what goes, in the clip\'s own pixels, at a time on the timeline; it finds the edge and follows it. Look at the result, and call it again at another time to put a picture right. The result has a see-through background: put things on the track below.',
    input_schema: { type: 'object', properties: { clip: { type: 'string' }, time: { type: 'number', description: 'Seconds on the timeline' }, keep: { type: 'array', items: { type: 'array' }, description: 'Strokes, each [[x, y], …], well inside it' }, leave: { type: 'array', items: { type: 'array' } }, width: { type: 'number', description: 'Of the strokes, 24' }, follow: { type: 'string', enum: ['on', 'back', 'both', 'no'] }, feather: { type: 'number' }, grow: { type: 'number' }, invert: { type: 'boolean' } }, required: ['clip'] },
    async run(i) {
      const c = findClip(ed.project, i.clip)?.clip; if (!c) throw new Error(`There is no clip ${i.clip}.`); select([c.id]); if (i.time !== undefined) setTime(Math.round(i.time * TICKS)); if (ed.t < c.at || ed.t >= endOf(c)) setTime(c.at); let e = effectOf(c); if (!e) { if (!i.keep?.length) throw new Error('It needs at least one stroke over what stays.'); addEffect('cut-out', [c]); e = effectOf(c); } else checkpoint('Cut Out');
      const t = nowIn(c), mine = [...(i.keep || []).map((pts) => ({ t, keep: true, w: i.width || 24, pts })), ...(i.leave || []).map((pts) => ({ t, keep: false, w: i.width || 24, pts }))]; for (const k of ['feather', 'grow', 'invert']) if (i[k] !== undefined) e.params[k] = i[k];
      if (mine.length) { e.params.strokes = [...(e.params.strokes || []), ...mine]; if (!(await find(c, mine))) return { found: false }; } const w = { on: [1], back: [-1], both: [-1, 1] }[i.follow || 'both'], r = w ? await follow(c, w) : null; changed('doc'); return { found: true, frames: (r?.frames || 0) + 1, hard_to_see_from: r?.weak == null ? null : r.weak / TICKS };
    },
  });
}
