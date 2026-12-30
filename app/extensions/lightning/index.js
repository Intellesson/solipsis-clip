// Lightning: a clip kind over the whole frame, from one point to another.
import { ed, changed, checkpoint, selectedClips, setTime } from '/js/editor.js';
import { findClip, valueAt } from '/js/model.js';
import { TICKS, secs } from '/js/time.js';
import { control } from '/js/controls.js';
import { addMade } from '/js/apply.js';
import { toScreen, cssVar } from '/js/stage.js';
import { bolt, flash } from './bolt.js';

const D = { way: 'crackle', x1: 960, y1: 60, x2: 960, y2: 960, reached: 100, rough: 60, forks: 6, reach: 40, width: 7, taper: true, glow: 60, color: '#7fb4ff', core: '#ffffff', often: 16, seed: 1, lit: 0 };
const WAYS = [['crackle', 'Crackles On'], ['strike', 'Strikes and Fades'], ['still', 'Still']];
const LOOKS = { Lightning: { way: 'strike', forks: 9, reach: 45, rough: 60, width: 9, lit: 35, color: '#9cc3ff' }, 'Electric Arc': { way: 'crackle', forks: 4, reach: 22, rough: 38, width: 5, color: '#6fd0ff' }, 'Dark Magic': { way: 'crackle', forks: 7, reach: 28, rough: 42, width: 8, color: '#b34dff', glow: 90 }, Fire: { way: 'crackle', forks: 5, reach: 18, rough: 30, width: 14, color: '#ff6a1a', core: '#fff1c2', glow: 110 }, Laser: { way: 'still', forks: 0, rough: 0, width: 10, color: '#ff2a2a', glow: 60, taper: false }, 'Sword of Light': { way: 'still', forks: 0, rough: 0, width: 26, color: '#3dff6e', glow: 70, taper: false } };
const v = (d, k, t) => valueAt(d[k] ?? D[k], t);

function draw(ctx, c, t, p) {
  const d = c.data, g = (k) => v(d, k, t), s = secs(t), seed = Math.round(g('seed')), way = g('way'), light = way === 'strike' ? flash(s, secs(c.length), seed) : 1, part = Math.max(0, Math.min(1, g('reached') / 100)); if (light <= 0.004 || part <= 0) return;
  const turn = way === 'crackle' ? Math.floor(s * Math.max(0.1, g('often')) + 1e-3) : 0, unit = Math.min(...p.size) / 1080, wide = g('width') * unit, list = bolt([g('x1'), g('y1')], [g('x2'), g('y2')], { rough: g('rough'), forks: Math.round(g('forks')), reach: g('reach'), seed: seed * 1000 + turn }), taper = g('taper');
  if (g('lit') > 0) { ctx.save(); ctx.globalAlpha *= (g('lit') / 100) * light; ctx.fillStyle = g('color'); ctx.fillRect(0, 0, ...p.size); ctx.restore(); }
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.globalCompositeOperation = 'lighter'; const base = ctx.globalAlpha * light, glow = (g('glow') / 100) * 90 * unit;
  const stroke = (l, k) => {
    // How far this one has got: a fork starts once the bolt has reached it.
    const u = l.from >= part ? 0 : Math.min(1, (part - l.from) / Math.max(0.05, l.wide === 1 ? 1 : 0.3)), n = l.pts.length - 1, end = u * n; if (u <= 0) return;
    const steps = taper ? 6 : 1; for (let j = 0; j < steps; j++) { const a = (j / steps) * n, b = Math.min(end, ((j + 1) / steps) * n); if (b <= a) break; ctx.lineWidth = Math.max(0.5, k * l.wide * (taper ? 1 - (j / steps) * (l.wide === 1 ? 0.45 : 0.85) : 1)); ctx.beginPath(); ctx.moveTo(...l.pts[Math.floor(a)]); for (let i = Math.floor(a) + 1; i <= Math.floor(b); i++) ctx.lineTo(...l.pts[i]); const f = Math.floor(b); if (b > f && l.pts[f + 1]) ctx.lineTo(l.pts[f][0] + (l.pts[f + 1][0] - l.pts[f][0]) * (b - f), l.pts[f][1] + (l.pts[f + 1][1] - l.pts[f][1]) * (b - f)); ctx.stroke(); }
  };
  const color = g('color');
  if (glow > 0.5) for (const [k, blur, a] of [[3.2, glow, 0.5], [1.9, glow * 0.35, 0.8]]) { ctx.globalAlpha = base * a; ctx.strokeStyle = color; ctx.filter = `blur(${Math.max(0.5, blur * 0.45).toFixed(1)}px)`; for (const l of list) stroke(l, wide * k + blur * 0.25); }
  ctx.filter = 'none'; ctx.globalAlpha = base; ctx.strokeStyle = color; for (const l of list) stroke(l, wide * 1.25);
  ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = g('core'); for (const l of list) stroke(l, wide * 0.62);
  ctx.restore();
}
export function activate(api) {
  let look = 'Electric Arc';
  api.clips.add({ kind: 'lightning', name: 'Lightning', defaults: { ...D }, size: (_c, _t, p) => p.size, draw });
  const add = (from, to, name = look, more = {}) => { const { seconds, ...data } = more; return addMade('lightning', { ...LOOKS[name], x1: Math.round(from[0]), y1: Math.round(from[1]), x2: Math.round(to[0]), y2: Math.round(to[1]), seed: 1 + (ed.project.tracks.flatMap((t) => t.clips).filter((c) => c.kind === 'lightning').length % 900), ...data }, { name, blend: 'normal', length: Math.round((seconds || (LOOKS[name]?.way === 'strike' ? 0.9 : 3)) * TICKS) }); };
  const middle = (name) => { const [W, H] = ed.project.size; return add(name === 'Lightning' ? [W * 0.55, -20] : [W * 0.2, H / 2], name === 'Lightning' ? [W * 0.45, H * 0.9] : [W * 0.8, H / 2], name); };
  Object.keys(LOOKS).forEach((name, i) => { api.commands.add(`lightning.add-${i}`, () => { look = name; return middle(name); }, { label: name }); api.menus.add({ path: 'E&xtensions/&Lightning', label: name, command: `lightning.add-${i}` }); });
  api.menus.add({ path: 'Clip/&New', label: '&Lightning', command: 'lightning.add-0' });
  let from = null, to = null;
  api.tools.add({
    id: 'lightning', name: 'Lightning', order: 60, cursor: 'crosshair', icon: '<path d="M13.5 3L7 13.5h5L10.5 21 18 10.5h-5z"/>', description: 'Draws lightning, an arc or a beam. Drag from where it starts to where it ends; Clip > New and Properties have its looks.',
    stage: { down(e) { from = to = e; }, move(e) { to = e; }, up() { const a = from, b = to; from = null; if (a && Math.hypot(b.x - a.x, b.y - a.y) > 8) add([a.x, a.y], [b.x, b.y]); } },
    draw(g) { if (!from) return; g.strokeStyle = cssVar('--accent', '#2f8cff'); g.lineWidth = 1.5; g.beginPath(); g.moveTo(...toScreen(from.x, from.y)); g.lineTo(...toScreen(to.x, to.y)); g.stroke(); },
  });
  const mine = () => selectedClips().filter((c) => c.kind === 'lightning'); let rows = [];
  api.properties.add({
    id: 'lightning', title: 'Lightning', order: 11, when: (l) => l.length > 0 && l.every((c) => c.kind === 'lightning'),
    mount(b) {
      rows = []; const pick = control({ label: 'Look', type: 'choice', moves: false, value: '', options: [['', 'Its Own'], ...Object.keys(LOOKS).map((n) => [n, n])], holders: () => [] }), s = pick.el.querySelector('select');
      s.addEventListener('change', () => { if (!s.value) return; checkpoint('Look'); look = s.value; for (const c of mine()) Object.assign(c.data, { glow: D.glow, core: D.core, lit: 0, taper: true }, LOOKS[s.value]); changed('doc'); }); b.append(pick.el);
      const put = (key, o, when) => { const r = control({ ...o, value: D[key], holders: () => mine().map((c) => [c.data, key, c]) }); rows.push({ r, when }); b.append(r.el); };
      put('way', { label: 'Moves', type: 'choice', options: WAYS, moves: false }); put('often', { label: 'Changes', unit: '/s', min: 1, max: 60 }, (d) => (d.way ?? D.way) === 'crackle');
      for (const [k, n] of [['x1', 'From X'], ['y1', 'From Y'], ['x2', 'To X'], ['y2', 'To Y']]) put(k, { label: n, unit: 'px', slider: false }); put('reached', { label: 'Reaches', unit: '%', min: 0, max: 100, tip: 'How far along it has got' });
      put('rough', { label: 'Jagged', unit: '%', min: 0, max: 150 }); put('forks', { label: 'Forks', min: 0, max: 40, moves: false }); put('reach', { label: 'Fork Length', unit: '%', min: 0, max: 100 }, (d) => (d.forks ?? D.forks) > 0); put('width', { label: 'Width', unit: 'px', min: 0.5, max: 100 }); put('taper', { label: 'Thinner at the End', type: 'check', moves: false }); put('glow', { label: 'Glow', unit: '%', min: 0, max: 300 });
      put('color', { label: 'Colour', type: 'color' }); put('core', { label: 'Middle', type: 'color' }); put('lit', { label: 'Lights the Frame', unit: '%', min: 0, max: 100 }); put('seed', { label: 'Variation', min: 1, max: 999, moves: false });
    },
    render(l) { for (const { r, when } of rows) { r.el.hidden = !!when && !when(l[0].data); r.render(); } },
  });
  api.agent.tool({
    name: 'lightning', kind: 'edit', description: `Lightning, arcs and beams over the frame. look: ${Object.keys(LOOKS).join(', ')}. from and to are [x, y] in the frame's pixels from the top left. at and seconds in seconds. settings: ${Object.entries(D).filter(([k]) => !/^[xy]\d/.test(k)).map(([k, x]) => `${k} (${JSON.stringify(x)})`).join(', ')}; way is ${WAYS.map(([k]) => k).join(', ')}. "clip" changes one that is there. Numbers may be { "k": [[ticks from the clip's start, value, ease], …] }, ${TICKS} ticks a second.`,
    input_schema: { type: 'object', properties: { look: { type: 'string', enum: Object.keys(LOOKS) }, from: { type: 'array', items: { type: 'number' } }, to: { type: 'array', items: { type: 'number' } }, at: { type: 'number' }, seconds: { type: 'number' }, settings: { type: 'object' }, clip: { type: 'string' } } },
    run(i) {
      const ends = { ...(i.from && { x1: i.from[0], y1: i.from[1] }), ...(i.to && { x2: i.to[0], y2: i.to[1] }) }, odd = Object.keys(i.settings || {}).filter((k) => !(k in D)); if (odd.length) throw new Error(`There is no setting ${odd.join(', ')}.`);
      if (i.clip) { const c = findClip(ed.project, i.clip)?.clip; if (c?.kind !== 'lightning') throw new Error(`${i.clip} is not lightning.`); checkpoint('Lightning'); Object.assign(c.data, i.look && LOOKS[i.look], ends, i.settings); changed('doc'); return `Changed ${c.id}.`; }
      const was = ed.t; if (i.at !== undefined) setTime(Math.round(i.at * TICKS));
      const [W, H] = ed.project.size, c = add(i.from || [W / 2, 0], i.to || [W / 2, H], i.look || 'Lightning', { ...i.settings, seconds: i.seconds }); setTime(was); return `Added ${c.id}.`;
    },
  });
}
