// Text Animation: how a text clip's letters come on, stay and go off. The
// settings are in the clip's data (anim…); tool-text draws the letters.

import { changed, checkpoint, selectedClips } from '/js/editor.js';
import { valueAt } from '/js/model.js';
import { secs } from '/js/time.js';
import { control } from '/js/controls.js';
import { COME, STAY, turns } from './styles.js';

const D = { animIn: 'none', animInBy: 'letter', animInOrder: 'on', animInEach: 0.5, animInGap: 0.04, animInAt: 0, animOut: 'none', animOutBy: 'letter', animOutOrder: 'on', animOutEach: 0.4, animOutGap: 0.03, animStay: 'none', animStayBy: 'letter', animAmount: 100, animSpeed: 100 };
const of = (d, k) => d[k] ?? D[k], live = (d) => ['animIn', 'animOut', 'animStay'].some((k) => d[k] && d[k] !== 'none');
// The boxes of what moves as one, and which each letter is in.
function groups(cells, by, m) {
  const key = by === 'word' ? 'word' : by === 'line' ? 'line' : by === 'all' ? null : 'letter', out = new Map();
  for (const c of cells) { const k = key ? c[key] : 0, g = out.get(k); if (g) { g.r = Math.max(g.r, c.x + c.w); g.l = Math.min(g.l, c.x); g.t = Math.min(g.t, c.y); g.b = Math.max(g.b, c.y); } else out.set(k, { i: out.size, l: c.x, r: c.x + c.w, t: c.y, b: c.y }); }
  for (const g of out.values()) { g.cx = (g.l + g.r) / 2; g.cy = (g.t + g.b) / 2 - m.up * 0.36; }
  return { of: (c) => out.get(key ? c[key] : 0), n: out.size };
}
export function activate(api) {
  api.clips.letters('animation', {
    spread: (clip, t) => (live(clip.data) ? valueAt(clip.data.size, t) * 1.7 : 0),
    state(clip, t, cells, m) {
      const d = clip.data; if (!live(d)) return null;
      const size = m.v('size'), now = secs(t), left = secs(clip.length) - now, sides = [];
      for (const [name, at, table] of [['animIn', now - of(d, 'animInAt'), COME], ['animOut', left, COME]]) { const s = table[d[name]]; if (!s) continue; const g = groups(cells, of(d, `${name}By`), m), o = turns(g.n, of(d, `${name}Order`)), each = Math.max(0.01, of(d, `${name}Each`)), gap = of(d, `${name}Gap`), last = Math.max(...o); sides.push((c) => { const q = g.of(c), u = Math.max(0, Math.min(1, (at - (name === 'animOut' ? last - o[q.i] : o[q.i]) * gap) / each)); return u >= 1 && !s[1](1, size, q.i).char ? null : { cx: q.cx, cy: q.cy, ...s[1](u, size, q.i) }; }); }
      const stay = STAY[d.animStay], sg = stay && groups(cells, of(d, 'animStayBy'), m), k = valueAt(of(d, 'animAmount'), t) / 100, speed = valueAt(of(d, 'animSpeed'), t) / 100;
      return cells.map((c) => {
        const a = sides.map((f) => f(c)).filter(Boolean), q = sg?.of(c), s = q && { cx: q.cx, cy: q.cy, ...stay[1](now * speed, size, q.i, k) };
        // Coming on over staying: moves add up, sizes and strengths multiply.
        return [...a, s].filter(Boolean).reduce((o, x) => ({ cx: o?.cx ?? x.cx, cy: o?.cy ?? x.cy, x: (o?.x || 0) + (x.x || 0), y: (o?.y || 0) + (x.y || 0), rot: (o?.rot || 0) + (x.rot || 0), scale: (o?.scale ?? 1) * (x.scale ?? 1), sx: (o?.sx ?? 1) * (x.sx ?? 1), sy: (o?.sy ?? 1) * (x.sy ?? 1), alpha: (o?.alpha ?? 1) * (x.alpha ?? 1), blur: Math.max(o?.blur || 0, x.blur || 0), color: x.color || o?.color, char: x.char || o?.char }), null);
      });
    },
  });
  const texts = () => selectedClips().filter((c) => c.kind === 'text'), names = (t) => [['none', 'None'], ...Object.entries(t).map(([k, v]) => [k, v[0]])], BY = [['letter', 'Letter'], ['word', 'Word'], ['line', 'Line'], ['all', 'All at Once']], ORDER = [['on', 'In Order'], ['back', 'Backwards'], ['middle', 'From the Middle'], ['edges', 'From the Edges'], ['random', 'Random']];
  let rows = [];
  api.properties.add({
    id: 'text-animation', title: 'Text Animation', order: 12, when: (clips) => clips.some((c) => c.kind === 'text'), applied: () => texts().some((c) => live(c.data)), clear: () => { for (const c of texts()) for (const k of Object.keys(D)) delete c.data[k]; },
    mount(b) {
      rows = []; const add = (key, o, when) => { const r = control({ moves: false, ...o, value: D[key], holders: () => texts().map((c) => [c.data, key, o.moves ? c : undefined]) }); rows.push({ r, when }); b.append(r.el); };
      add('animIn', { label: 'Comes On', type: 'choice', options: names(COME) }); const on = (d) => of(d, 'animIn') !== 'none';
      add('animInBy', { label: 'By', type: 'choice', options: BY }, on); add('animInOrder', { label: 'Order', type: 'choice', options: ORDER }, on); add('animInAt', { label: 'Starts After', unit: 's', min: 0, max: 30, step: 0.1 }, on); add('animInEach', { label: 'Each Takes', unit: 's', min: 0.01, max: 4, step: 0.05 }, on); add('animInGap', { label: 'Apart', unit: 's', min: 0, max: 2, step: 0.01 }, on);
      add('animOut', { label: 'Goes Off', type: 'choice', options: names(COME) }); const off = (d) => of(d, 'animOut') !== 'none';
      add('animOutBy', { label: 'By', type: 'choice', options: BY }, off); add('animOutOrder', { label: 'Order', type: 'choice', options: ORDER }, off); add('animOutEach', { label: 'Each Takes', unit: 's', min: 0.01, max: 4, step: 0.05 }, off); add('animOutGap', { label: 'Apart', unit: 's', min: 0, max: 2, step: 0.01 }, off);
      add('animStay', { label: 'Keeps Moving', type: 'choice', options: names(STAY) }); const stay = (d) => of(d, 'animStay') !== 'none';
      add('animStayBy', { label: 'By', type: 'choice', options: BY }, stay); add('animAmount', { label: 'Amount', unit: '%', min: 0, max: 400, moves: true }, stay); add('animSpeed', { label: 'Speed', unit: '%', min: 0, max: 400 }, stay);
    },
    render(clips) { const d = clips.find((c) => c.kind === 'text').data; for (const { r, when } of rows) { r.el.hidden = !!when && !when(d); r.render(); } },
  });
  for (const [k, [name]] of Object.entries(COME)) { api.commands.add(`text-animation.${k}`, () => { checkpoint('Text Animation'); for (const c of texts()) c.data.animIn = k; changed('doc'); }, { label: name, menu: 'E&xtensions/Te&xt Animation', enabled: () => texts().length > 0 }); }

}
