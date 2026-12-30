// Particles: the kind of clip, its library, and its settings in Properties.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { valueAt, withValue } from '/js/model.js';
import { control, el } from '/js/controls.js';
import { addMade } from '/js/apply.js';
import { ask } from '/js/dialog.js';
import { urlOf } from '/js/media.js';
import { simulate, T } from './sim.js';
import { drawAll } from './draw.js';
import { FIELDS, ALL, DEFAULTS, fitTo } from './params.js';
import { PRESETS } from './presets.js';
import { openLibrary } from './library.js';

const whole = (d) => { const o = { ...DEFAULTS, ...d }; for (const [k, f] of ALL) if (o[k]?.k && f.moves === false) o[k] = valueAt(o[k], 0); return o; };

// ---------- pictures and letters ----------
const made = new Map();
const keep = (key, make) => { if (!made.has(key)) { made.set(key, make()); if (made.size > 40) made.delete(made.keys().next().value); } return made.get(key); };
const pictures = new Map();   // address -> { image, wait }
function imageOf(id, project) {
  const m = project?.media?.find((x) => x.id === id && x.kind === 'image'), url = m && urlOf(m);
  if (!url) return null;
  let p = pictures.get(url);
  if (!p) { p = { image: null }; pictures.set(url, p); p.wait = fetch(url).then((r) => r.blob()).then((b) => (b.type.includes('svg') ? new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(b); }) : createImageBitmap(b))).then((i) => { p.image = i; changed('media'); }).catch((e) => console.error(`${m.name}:`, e.message)); }
  return p.image;
}
const square = (n = 1, s = 256) => new OffscreenCanvas(s * n, s);
function sprites(d, project) {
  if (d.shape === 'text') {
    const list = [...new Intl.Segmenter().segment(d.letters.replace(/\s/g, '') || '*')].map((s) => s.segment).slice(0, 30);
    return keep(`t${d.lettersFont}|${list.join('')}`, () => { const c = square(list.length, 128), x = c.getContext('2d'); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `96px "${d.lettersFont}", "Segoe UI Symbol", sans-serif`; list.forEach((s, i) => x.fillText(s, i * 128 + 64, 68, 124)); return { canvas: c, cells: list.length }; });
  }
  if (d.shape !== 'picture') return null;
  const i = imageOf(d.picture, project);
  return i && keep(`p${d.picture}|${i.width}`, () => { const c = square(1, 512), s = 512 / Math.max(i.width, i.height); c.getContext('2d').drawImage(i, 256 - (i.width * s) / 2, 256 - (i.height * s) / 2, i.width * s, i.height * s); return { canvas: c, cells: 1 }; });
}
// Places inside letters or a picture, from -0.5 to 0.5 of its width.
function placesOf(d, project) {
  if (d.emitter === 'text') return keep(`e${d.wordsFont}|${d.words}`, () => { const c = new OffscreenCanvas(900, 900), x = c.getContext('2d'), lines = d.words.split('\n'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `200px "${d.wordsFont}", sans-serif`; const s = Math.min(1, 880 / Math.max(1, ...lines.map((l) => x.measureText(l).width))); x.font = `${200 * s}px "${d.wordsFont}", sans-serif`; lines.forEach((l, i) => x.fillText(l, 450, 450 + (i - (lines.length - 1) / 2) * 200 * s)); return inside(c); });
  if (d.emitter !== 'picture') return null;
  const i = imageOf(d.from, project);
  return i && keep(`f${d.from}|${i.width}`, () => { const c = new OffscreenCanvas(600, 600), s = 600 / Math.max(i.width, i.height); c.getContext('2d').drawImage(i, 300 - (i.width * s) / 2, 300 - (i.height * s) / 2, i.width * s, i.height * s); return inside(c); });
}
function inside(c) { const { width: w, height: h } = c, a = c.getContext('2d').getImageData(0, 0, w, h).data, out = []; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (a[(y * w + x) * 4 + 3] > 110) out.push((x - w / 2) / w, (y - h / 2) / w); return Float32Array.from(out); }

export function render(ctx, data, t, len, size, project) {
  const d = whole(data), k = ctx.getTransform().a || 1, s = sprites(d, project), points = placesOf(d, project);
  if (['text', 'picture'].includes(d.emitter) && !points) return;
  d.cells = s?.cells || 1;
  const w = ctx.canvas.width, h = ctx.canvas.height, c = drawAll(simulate(d, t, len, size[0], size[1], points), d, t, w, h, k, s);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0); ctx.restore();
}

export function activate(api) {
  api.css('particles.css');
  const mine = () => { try { return JSON.parse(localStorage.getItem('particles.mine') || '[]').filter((p) => p?.name && p.data); } catch { return []; } }, setMine = (l) => localStorage.setItem('particles.mine', JSON.stringify(l));
  const list = () => [...mine().map((p) => ({ group: 'Your Own', name: p.name, data: p.data, at: 1.5, own: true })), ...PRESETS.map(([group, name, data, at]) => ({ group, name, data: { ...DEFAULTS, ...data }, at }))];
  const add = (p, more = {}) => addMade('particles', fitTo({ ...DEFAULTS, ...p.data }, ed.project.size), { name: p.name, ...more }, `New ${p.name}`);
  api.clips.add({
    kind: 'particles', name: 'Particles', track: 'Particle System', defaults: DEFAULTS, size: (_c, _t, p) => p.size,
    draw(ctx, clip, t, p) { render(ctx, clip.data, t / T, clip.length / T, p.size, p); },
  });
  api.render.ready('pictures', async (p) => { for (const c of [p, ...Object.values(p.comps || {})].flatMap((q) => q.tracks || []).flatMap((q) => q.clips).filter((q) => q.kind === 'particles')) for (const k of ['picture', 'from']) if (c.data[k]) { imageOf(c.data[k], p); const m = p.media.find((x) => x.id === c.data[k]); await pictures.get(m && urlOf(m))?.wait; } });
  const library = async (clip = null) => {
    const got = await openLibrary(list(), render, { remove: (n) => setMine(mine().filter((p) => p.name !== n)) });
    if (!got) return;
    if (!clip) { add(got); return; }
    checkpoint(got.name); const { x, y } = clip.data; clip.data = { ...fitTo({ ...DEFAULTS, ...got.data }, ed.project.size) }; if (got.data.x === undefined) { clip.data.x = x; clip.data.y = y; } clip.name = got.name; changed('doc');
  };
  api.commands.add('clip.new-particles', () => library(), { label: '&Particles…', menu: 'Clip/&New' });
  api.menus.add({ path: 'Extensions', label: 'Particles…', command: 'clip.new-particles' });

  // Where it comes from, and what draws it in, can be dragged on the picture.
  api.stage.handles('emitter', (clip, t) => {
    if (clip.kind !== 'particles') return [];
    const d = whole(clip.data), v = (k) => valueAt(d[k], t), point = (a, b, name, more) => ({ x: v(a), y: v(b), name, set(x, y) { for (const [k, q] of [[a, x], [b, y]]) clip.data[k] = withValue(clip.data[k] ?? DEFAULTS[k], t, Math.round(q)); }, ...more });
    return [point('x', 'y', 'Emitter'), ...(d.pull?.k || d.pull > 0 ? [point('pullX', 'pullY', 'Attraction', { color: '#ffb02e' })] : [])];
  });

  const ours = () => selectedClips().filter((c) => c.kind === 'particles'), open = new Set(['Emitter', 'Particle']);
  FIELDS.forEach(([title, fields], n) => {
    let rows = [], body, head;
    api.properties.add({
      id: `p${n}`, title: '', order: 10 + n / 100, when: (c) => c.length > 0 && c.every((q) => q.kind === 'particles'),
      mount(b) {
        if (!n) {
          const bar = el('div', 'pt-bar'), name = el('button', 'small', 'Library…'), more = el('button', 'small', 'Save…');
          name.type = more.type = 'button'; name.title = 'Change it for another'; more.title = 'Keep it in your own library';
          name.addEventListener('click', () => ours()[0] && library(ours()[0]));
          more.addEventListener('click', async () => { const c = ours()[0], got = c && (await ask('Save Particles', [{ key: 'name', label: 'Name', text: true, value: c.name }], ['Save'])); const called = got?.name?.trim(); if (!called) return; setMine([...mine().filter((p) => p.name !== called), { name: called, data: fitTo(whole2(c.data), [1920, 1080], ed.project.size) }]); });
          bar.append(name, more); b.append(bar);
        }
        head = el('button', 'pt-head', title); head.type = 'button'; body = el('div', 'pt-body');
        head.addEventListener('click', () => { if (open.has(title)) open.delete(title); else open.add(title); changed('selection'); });
        rows = fields.map(([key, o, when]) => {
          const opts = { ...o, holders: () => ours().map((c) => [c.data, key, c]) };
          if (o.type === 'font') Object.assign(opts, { type: 'choice', options: ['Arial Black', 'Arial', 'Impact', 'Segoe UI', 'Georgia', 'Consolas', 'Comic Sans MS', 'Segoe UI Symbol', 'Segoe UI Emoji'].map((f) => [f, f]) });
          if (o.type === 'media') Object.assign(opts, { type: 'choice', options: [['', 'None']] });
          const r = control(opts); body.append(r.el); return { r, when, media: o.type === 'media' };
        });
        b.append(head, body);
      },
      render(clips) {
        const on = open.has(title), d = whole(clips[0].data); head.setAttribute('aria-expanded', on); body.hidden = !on; if (!on) return;
        for (const { r, when, media } of rows) {
          r.el.hidden = !!when && !when(d); if (r.el.hidden) continue;
          if (media) { const s = r.el.querySelector('select'), want = [['', 'None'], ...ed.project.media.filter((m) => m.kind === 'image').map((m) => [m.id, m.name])]; if (s.dataset.list !== JSON.stringify(want)) { s.dataset.list = JSON.stringify(want); s.replaceChildren(...want.map(([v, t]) => new Option(t, v))); } }
          r.render();
        }
      },
    });
  });
  const whole2 = (d) => structuredClone({ ...DEFAULTS, ...d });

  api.agent.tool({
    name: 'particles', kind: 'edit',
    description: `Particle systems: fire, snow, magic, anything of many small things. action "list" gives the ready-made ones and every setting; "add" puts one on the timeline at the playhead (preset, then any settings over it; seconds for its length); "set" changes settings of a clip. Any setting not marked fixed may be {"k":[[time in ticks (${T} a second) from the clip's start, value, "linear"|"ease"|"in"|"out"|"hold"], …]} to change over time. Gradients are [[0..1, "#rrggbb", opacity 0..1], …], curves [[0..1, 0..1], …].`,
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'set'] }, preset: { type: 'string' }, clip: { type: 'string' }, settings: { type: 'object' }, seconds: { type: 'number' }, name: { type: 'string' } }, required: ['action'] },
    run({ action, preset, clip, settings = {}, seconds, name }) {
      const bad = Object.keys(settings).filter((k) => !ALL.has(k)); if (bad.length) throw new Error(`There is no setting ${bad.join(', ')}. The list action gives them all.`);
      if (action === 'list') return `Ready-made: ${list().map((p) => p.name).join(', ')}.\nSettings (made for a frame 1920 by 1080, fitted when added):\n${FIELDS.map(([t, f]) => `${t}: ${f.map(([k, o]) => `${k} (${o.label}${o.options ? `: ${o.options.map(([v]) => v).join('|')}` : o.type ? `, ${o.type}` : `, ${o.min ?? ''}..${o.max ?? ''}`}${o.moves === false || ['gradient', 'curve'].includes(o.type) ? ', fixed' : ''}; ${JSON.stringify(o.value)})`).join(', ')}`).join('\n')}`;
      if (action === 'add') { const p = preset ? list().find((x) => x.name.toLowerCase() === preset.toLowerCase()) : { name: 'Particles', data: {} }; if (!p) throw new Error(`There is no "${preset}". There are: ${list().map((x) => x.name).join(', ')}.`); const c = add({ name: name || p.name, data: p.data }, seconds ? { length: Math.round(seconds * T) } : {}); Object.assign(c.data, structuredClone(settings)); changed('doc'); return `Added ${c.id}, ${c.name}.`; }
      const c = ed.project.tracks.flatMap((q) => q.clips).find((q) => q.id === clip && q.kind === 'particles'); if (!c) throw new Error(`${clip} is not a particles clip.`);
      checkpoint('Particles'); Object.assign(c.data, structuredClone(settings)); if (name) c.name = name; changed('doc'); return `Changed ${c.id}.`;
    },
  });
}
