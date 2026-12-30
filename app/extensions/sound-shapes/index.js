// Sound Shapes: a clip kind drawn from what the project sounds like while it is on.
import { ed, changed, selectedClips } from '/js/editor.js';
import { trackName } from '/js/track-names.js';
import { valueAt, endOf } from '/js/model.js';
import { secs } from '/js/time.js';
import { heard } from '/js/hearing.js';
import { control } from '/js/controls.js';
import { addMade } from '/js/apply.js';
import { BANDS, FPS, RATE, bands } from './hear.js';

const D = { look: 'bars', w: 1200, h: 300, count: 48, color: '#ffffff', color2: '#46d3c4', thick: 60, round: true, gain: 100, from: '' };
const LOOKS = [['bars', 'Bars'], ['mirror', 'Mirrored Bars'], ['line', 'Wave'], ['area', 'Filled Wave'], ['ring', 'Ring'], ['dots', 'Dots']];
// What a clip hears: kept until the sound under it changes.
const kept = new Map(), going = new Map(), at = new WeakMap();
const soundsUnder = (p, clip) => p.tracks.filter((t) => (clip.data.from ? t.id === clip.data.from : !t.muted)).flatMap((t) => t.clips.filter((c) => (c.media || c.comp) && c.at < endOf(clip) && endOf(c) > clip.at).map((c) => [c.id, c.at, c.length, c.in, c.speed, c.media, c.gain, c.fadeIn, c.fadeOut, c.time, t.gain, t.muted, c.comp && c.comp.tracks]));
const keyOf = (p, clip) => JSON.stringify([clip.at, clip.length, clip.data.from || '', soundsUnder(p, clip)]);
function hear(p, clip) {
  const key = keyOf(p, clip); at.set(clip, key);
  if (kept.has(key)) return Promise.resolve(kept.get(key)); if (going.has(key)) return going.get(key);
  const track = clip.data.from && p.tracks.find((t) => t.id === clip.data.from);
  const run = (async () => { const x = await heard(clip.at, endOf(clip), { rate: RATE, project: p, ...(track && { clips: track.clips }) }), got = { x, bands: await bands(x, () => new Promise((r) => setTimeout(r))) }; kept.set(key, got); if (kept.size > 8) kept.delete(kept.keys().next().value); return got; })().finally(() => going.delete(key));
  going.set(key, run); return run;
}
const nothing = { x: new Float32Array(1), bands: new Float32Array(BANDS) };
let last = null, wait = 0;
function now(p, clip) {
  // Asked for at every frame, so the key is only made again when the project has changed.
  const key = at.get(clip), got = key && kept.get(key); if (got) return last = got;
  if (!wait) wait = setTimeout(() => { wait = 0; hear(p, clip).then(() => changed('view'), () => {}); }, 60);
  return last || nothing;
}
export function activate(api) {
  const v = (d, k, t) => valueAt(d[k] ?? D[k], t);
  api.render.ready('sounds', async (p) => { for (const c of p.tracks.flatMap((t) => t.clips)) if (c.kind === 'sound-shape') await hear(p, c); });
  api.onChange((kinds) => { if (kinds?.has && !kinds.has('doc')) return; for (const c of ed.project.tracks.flatMap((t) => t.clips)) if (c.kind === 'sound-shape' && at.has(c) && at.get(c) !== keyOf(ed.project, c)) at.delete(c); });
  api.clips.add({
    kind: 'sound-shape', name: 'Sound Shape', defaults: { ...D }, size: (c, t) => [Math.max(2, v(c.data, 'w', t)), Math.max(2, v(c.data, 'h', t))],
    draw(ctx, c, t, p) {
      const d = c.data, s = now(p, c), look = v(d, 'look', t), W = v(d, 'w', t), H = v(d, 'h', t), n = Math.max(2, Math.round(v(d, 'count', t))), k = v(d, 'gain', t) / 100, f = Math.max(0, Math.min(s.bands.length / BANDS - 1, Math.floor(secs(t) * FPS + 1e-3))) * BANDS;
      const level = (i) => { const q = (i / Math.max(1, n - 1)) * (BANDS - 1), a = Math.floor(q), u = q - a; return Math.min(1, (s.bands[f + a] * (1 - u) + s.bands[f + Math.min(BANDS - 1, a + 1)] * u) * k); };
      const g = look === 'ring' ? ctx.createConicGradient(-Math.PI / 2, W / 2, H / 2) : ctx.createLinearGradient(0, H, 0, 0); g.addColorStop(0, v(d, 'color', t)); g.addColorStop(look === 'ring' ? 0.5 : 1, v(d, 'color2', t)); if (look === 'ring') g.addColorStop(1, v(d, 'color', t)); ctx.fillStyle = ctx.strokeStyle = g; ctx.lineCap = ctx.lineJoin = v(d, 'round', t) ? 'round' : 'butt'; if (ctx.lineJoin !== 'round') ctx.lineJoin = 'miter';
      const step = W / n, thick = Math.max(1, (step * v(d, 'thick', t)) / 100), round = v(d, 'round', t);
      if (look === 'line' || look === 'area') {
        const from = Math.round(secs(t) * RATE), m = 220, pt = (i) => { const a = from - 400 + Math.round((i / m) * 800); let q = 0; for (let j = 0; j < 4; j++) q += s.x[a + j] || 0; return H / 2 - Math.max(-0.5, Math.min(0.5, (q / 4) * 1.6 * k)) * H * Math.sin((i / m) * Math.PI) ** 0.6; };
        ctx.lineWidth = Math.max(1, (H * v(d, 'thick', t)) / 1500); ctx.beginPath(); for (let i = 0; i <= m; i++) ctx[i ? 'lineTo' : 'moveTo']((i / m) * W, pt(i)); if (look === 'area') { for (let i = m; i >= 0; i--) ctx.lineTo((i / m) * W, H - pt(i)); ctx.fill(); } ctx.stroke(); return;
      }
      if (look === 'ring') { const R = Math.min(W, H) / 2, r = R * 0.55; ctx.lineWidth = Math.max(1, ((r * Math.PI * 2) / n) * (v(d, 'thick', t) / 100)); for (let i = 0; i < n; i++) { const half = i < n / 2 ? i * 2 : (n - 1 - i) * 2 + 1, a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2, e = r + ctx.lineWidth / 2 + level(Math.min(n - 1, half)) * (R - r - ctx.lineWidth); ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r); ctx.lineTo(W / 2 + Math.cos(a) * e, H / 2 + Math.sin(a) * e); ctx.stroke(); } return; }
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * step, h = Math.max(thick, level(i) * H);
        if (look === 'dots') { const m = Math.max(1, Math.floor(H / step)), up = Math.max(1, Math.round(level(i) * m)); for (let j = 0; j < up; j++) { ctx.beginPath(); ctx.arc(x, H - (j + 0.5) * step, thick / 2, 0, 7); ctx.fill(); } continue; }
        ctx.beginPath(); ctx.roundRect(x - thick / 2, look === 'mirror' ? (H - h) / 2 : H - h, thick, h, round ? thick / 2 : 0); ctx.fill();
      }
    },
  });
  const add = () => { const [W, H] = ed.project.size; return addMade('sound-shape', { w: Math.round(W * 0.7), h: Math.round(Math.min(W, H) * 0.28) }, { length: Math.max(1, Math.max(ed.t + 5 * 705600000, ...ed.project.tracks.flatMap((t) => t.clips.map(endOf))) - ed.t) }); };
  api.commands.add('sound-shapes.add', add, { label: 'Sound &Shape', menu: 'Clip/&New' }); api.menus.add({ path: 'E&xtensions/Sound S&hapes', label: '&Add', command: 'sound-shapes.add' });
  let rows = [], from; const mine = () => selectedClips().filter((c) => c.kind === 'sound-shape');
  api.properties.add({
    id: 'sound-shape', title: 'Sound Shape', order: 11, when: (l) => l.length > 0 && l.every((c) => c.kind === 'sound-shape'),
    mount(b) {
      rows = []; const put = (key, o, when) => { const r = control({ ...o, value: D[key], holders: () => mine().map((c) => [c.data, key, c]) }); rows.push({ r, when }); b.append(r.el); return r; };
      put('look', { label: 'Look', type: 'choice', options: LOOKS, moves: false }); from = put('from', { label: 'Listens To', type: 'choice', options: [['', 'Everything']], moves: false });
      put('w', { label: 'Width', min: 10, max: 8192, slider: false }); put('h', { label: 'Height', min: 10, max: 8192, slider: false }); put('count', { label: 'How Many', min: 4, max: 200, moves: false }, (d) => !['line', 'area'].includes(d.look)); put('thick', { label: 'Thickness', unit: '%', min: 2, max: 100 }); put('gain', { label: 'Strength', unit: '%', min: 0, max: 400 });
      put('color', { label: 'Colour', type: 'color' }); put('color2', { label: 'Second Colour', type: 'color' }); put('round', { label: 'Round Ends', type: 'check', moves: false });
    },
    render(l) { const s = from.el.querySelector('select'), want = [['', 'Everything'], ...ed.project.tracks.filter((t) => t.clips.some((c) => c.media || c.comp)).map((t) => [t.id, trackName(ed.project, t)])]; if (s.dataset.list !== JSON.stringify(want)) { s.dataset.list = JSON.stringify(want); s.replaceChildren(...want.map(([a, n]) => new Option(n, a))); } for (const { r, when } of rows) { r.el.hidden = !!when && !when(l[0].data); r.render(); } },
  });
}
