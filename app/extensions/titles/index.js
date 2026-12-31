// Titles: a library of designs (designs.js) and the user's own. One on the
// timeline is a pre-comp that keeps its shape as its words and length change (layout.js).

import { ed, changed, checkpoint, select, selectedClips } from '/js/editor.js';
import { addTrackAt, endOf, everyClip, findClip, freshIds, isAnimated, newClip, newProject, newTrack, nextId, placeClip } from '/js/model.js';
import { TICKS, frameTicks, snapFrame } from '/js/time.js';
import { drawFrame, frameCanvas } from '/js/render.js';
import { Pictures, grantMedia } from '/js/media.js';
import { control, el } from '/js/controls.js';
import { freeTrack, makers } from '/js/apply.js';
import { showPanel } from '/js/dock.js';
import { ask, notify } from '/js/dialog.js';
import { popup } from '/js/popup.js';
import { ID } from '/js/brand.js';
import { fontsHere, measure as measured } from '/ext/tool-text/index.js';
import { precompose } from '/ext/pre-comps/work.js';
import { DESIGNS, design } from './designs.js';
import { partsOf, prepare, settle, textsOf, toneName, tonesOf } from './layout.js';

const KEY = `${ID}.titles`;
let own = [];
try { own = JSON.parse(localStorage.getItem(KEY) || '[]').filter((d) => d?.name && Array.isArray(d.tracks)); } catch { /* starts empty */ }
const keep = () => localStorage.setItem(KEY, JSON.stringify(own));
const measure = (c) => { const m = measured(c.data, 0); return [m.w, m.h, m.pad]; };
const isTitle = (c) => !!(c?.comp && c.ext.title);

// ---------- making one ----------
export const list = () => [...DESIGNS.map((d) => ({ name: d.name, group: d.group, from: d })), ...own.map((d) => ({ name: d.name, group: 'My Titles', own: d }))];
// What a title is in a frame of this size: the pre-comp, on no track yet.
function build(d, p, [W, H]) {
  let c;
  if (d.own) {
    const o = structuredClone(d.own), k = Math.min(W, H) / Math.min(...o.frame), swap = new Map();
    // Its pictures come with it.
    for (const m of o.media || []) { const had = p.media.find((x) => x.path === m.path); if (had) swap.set(m.id, had.id); else { const id = nextId(p, 'm'); swap.set(m.id, id); p.media.push({ ...m, id }); } }
    c = newClip({ kind: 'precomp', name: o.name, length: o.length, x: (o.at[0] * W) / o.frame[0], y: (o.at[1] * H) / o.frame[1], scaleX: k * 100, scaleY: k * 100, comp: { size: o.size, tracks: o.tracks, markers: [] } });
    for (const q of partsOf(c)) if (q.media) q.media = swap.get(q.media) || q.media;
  } else {
    const o = design(d.from, W, H);
    c = newClip({ kind: 'precomp', name: d.name, length: o.length, x: Math.round(o.at[0]), y: Math.round(o.at[1]), comp: { size: o.size, tracks: o.clips.map((q, i) => ({ ...newTrack('', 'picture', q.name || `V${i + 1}`), clips: [newClip(q)] })), markers: [] } });
  }
  c.ext.title = { name: d.name, length: c.length }; c.ext.precomp = { open: false };
  freshIds(p, c); settle(c, measure);
  return c;
}
const pick = (name) => list().toReversed().find((d) => d.name.toLowerCase() === String(name).toLowerCase());
export function addTitle(d, { at = ed.t, track = null, point = null, fresh = null, words = [], length = null } = {}) {
  const p = ed.project; checkpoint('Add Title');
  const c = build(d, p, p.size); c.at = snapFrame(at, p.rate); if (length) c.length = Math.max(Math.round(frameTicks(p.rate)), snapFrame(length, p.rate));
  textsOf(c).forEach((q, i) => { if (words[i] !== undefined) q.data.text = String(words[i]); });
  if (point) { c.x = Math.round(point.x - p.size[0] / 2); c.y = Math.round(point.y - p.size[1] / 2); }
  settle(c, measure);
  const want = p.tracks.find((t) => t.id === track && t.kind === 'picture' && !t.locked && !t.clips.some((q) => q.at < endOf(c) && endOf(q) > c.at));
  placeClip(p, fresh !== null ? addTrackAt(p, 'picture', fresh) : want || freeTrack(p, 'picture', c.at, c.length), c);
  select([c.id]); changed('doc'); if (d.own?.media?.length) grantMedia();
  return c;
}
// Another design with the same words, where and when the old one was.
export function restyle(clips, d) {
  checkpoint('Change Title');
  const ids = [];
  for (const c of clips.filter(isTitle)) {
    const { track } = findClip(ed.project, c.id), made = build(d, ed.project, ed.project.size), words = textsOf(c).map((q) => q.data.text);
    textsOf(made).forEach((q, i) => { if (words[i] !== undefined) q.data.text = words[i]; });
    // One the user put somewhere of their own stays there.
    const was = pick(c.ext.title.name), start = was && build(was, structuredClone({ ...newProject(), media: ed.project.media }), ed.project.size), moved = start && (isAnimated(c.x) || isAnimated(c.y) || Math.abs(c.x - start.x) > 1 || Math.abs(c.y - start.y) > 1);
    Object.assign(made, { id: c.id, at: c.at, length: c.length, ...(moved && { x: c.x, y: c.y }) });
    settle(made, measure); track.clips[track.clips.indexOf(c)] = made; ids.push(c.id);
  }
  select(ids); changed('doc');
}
// ---------- the user's own ----------
function takeOwn(clips, name) {
  const p = ed.project, title = clips.length === 1 && clips[0].comp ? structuredClone(clips[0]) : null; let c = title;
  if (!c) { const ids = clips.map((q) => q.id), q = { ...newProject(), size: [...p.size], rate: p.rate, next: 1e6, tracks: structuredClone(p.tracks.map((t) => ({ ...t, locked: false, clips: t.clips.filter((x) => ids.includes(x.id)) })).filter((t) => t.clips.length)) }; c = precompose(q, ids, name); c.x = c.y = 0; }
  prepare(c, measure);
  const used = new Set(partsOf(c).map((q) => q.media).filter(Boolean));
  const at = ['x', 'y'].map((k) => (isAnimated(c[k]) ? 0 : c[k]));
  own = [...own.filter((d) => d.name !== name), { name, frame: [...p.size], size: c.comp.size, at, length: c.length, tracks: c.comp.tracks, media: structuredClone(p.media.filter((m) => used.has(m.id))) }];
  keep();
}
async function save() {
  const clips = selectedClips().filter((c) => c.kind !== 'audio'); if (!clips.length) return null;
  const got = await ask('Save as Title', [{ key: 'name', label: 'Name', text: true, value: clips.length === 1 ? clips[0].name : 'My Title' }], ['Save']), name = got?.button !== 'Cancel' && got?.name?.trim();
  if (!name) return null;
  if (DESIGNS.some((d) => d.name === name)) { notify(`There is a title called ${name} already.`); return null; }
  takeOwn(clips, name); showPanel('titles'); draw();
  return name;
}

// ---------- the panel ----------
let grid = null, search = null, pictures = null, turn = 0;
const DPR = Math.min(2, window.devicePixelRatio || 1);
// A title on its own, close up, on something like a picture.
function stageFor(d) {
  const p = newProject(); p.next = 100;
  const c = build(d, p, [1920, 1080]), [w, h] = c.comp.size, k = c.scaleX / 100, W = Math.max(w * k * 1.08, h * k * 1.12 * (16 / 9), 640);
  p.size = [Math.round(W), Math.round((W * 9) / 16)]; Object.assign(c, { x: 0, y: 0, at: 0 });
  p.tracks = [{ ...newTrack('a', 'picture', ''), clips: [c] }, { ...newTrack('b', 'picture', ''), clips: [newClip({ id: 'bg', kind: 'gradient', length: c.length, data: { from: '#3a4a63', to: '#7d6a5c', angle: 60, radial: false } })] }];
  return p;
}
const still = (p) => { const L = p.tracks[0].clips[0].length; return Math.round(Math.min(L * 0.62, L - 0.6 * TICKS)); };
async function shot(cv, d, p, t) {
  const c = await frameCanvas(p, t, d.own?.media?.length ? pictures ||= new Pictures() : new Map(), { scale: cv.width / p.size[0] });
  if (cv.isConnected) cv.getContext('2d').drawImage(c, 0, 0, cv.width, cv.height);
}
function card(d) {
  const b = el('button', 'ti-card'); b.type = 'button'; b.draggable = true; b.title = `${d.name}: click to add at the playhead, or drag`;
  const cv = el('canvas'); cv.width = 200 * DPR; cv.height = Math.round((cv.width * 9) / 16); b.append(cv, el('span', '', d.name));
  let p = null, run = 0; const stop = () => { run++; if (p) shot(cv, d, p, still(p)); };
  b.show = async () => { p ||= stageFor(d); await shot(cv, d, p, still(p)); };
  b.addEventListener('pointerenter', async () => {
    if (!p || d.own?.media?.length) return; const me = ++run, from = performance.now(), L = p.tracks[0].clips[0].length;
    const g = cv.getContext('2d'), step = () => { if (me !== run || !b.isConnected) return; const t = Math.round(((performance.now() - from) / 1000) * TICKS) % L; drawFrame(g, p, t, new Map(), { scale: cv.width / p.size[0] }); requestAnimationFrame(step); }; step();
  });
  b.addEventListener('pointerleave', stop);
  b.addEventListener('click', () => addTitle(d));
  b.addEventListener('dragstart', (e) => { stop(); e.dataTransfer.setData('application/x-make', `title ${d.name}`); e.dataTransfer.effectAllowed = 'copy'; });
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault(); const on = selectedClips().filter(isTitle);
    popup(e.clientX, e.clientY, [['Add at the Playhead', () => addTitle(d)], ['Use on Selected Titles', on.length ? () => restyle(on, d) : null], ...(d.own ? [null, ['Rename…', async () => { const got = await ask('Rename Title', [{ key: 'name', label: 'Name', text: true, value: d.name }], ['Rename']), name = got?.button !== 'Cancel' && got?.name?.trim(); if (name && !DESIGNS.some((x) => x.name === name)) { d.own.name = name; keep(); draw(); } }], ['Delete', () => { own = own.filter((x) => x !== d.own); keep(); draw(); }]] : [])]);
  });
  return b;
}
async function draw() {
  if (!grid) return;
  const me = ++turn, q = search.value.trim().toLowerCase(), groups = Map.groupBy(list().filter((d) => !q || `${d.name} ${d.group}`.toLowerCase().includes(q)), (d) => d.group), cards = [];
  grid.replaceChildren(...[...groups].flatMap(([g, ds]) => { const box = el('div', 'ti-grid'); for (const d of ds) { const c = card(d); cards.push(c); box.append(c); } return [el('h3', '', g), box]; }));
  // A few at a time, so the window keeps answering.
  for (const c of cards) { if (me !== turn) return; if (!grid.offsetParent) return; await c.show(); await new Promise((r) => setTimeout(r)); }
}

export function activate(api) {
  api.css('titles.css');
  makers.set('title', (key, where) => { const d = pick(key); return d && addTitle(d, where); }); api.onDispose(() => makers.delete('title'));
  api.panels.add({
    id: 'titles', name: 'Titles', fill: true, icon: '<rect x="3" y="5" width="18" height="14" rx="1.500"/><path d="M6 13.500h8M6 16h5M8 11V8M6.200 8h3.600"/>',
    mount(b) {
      const top = el('div', 'ti-top'), more = el('button', 'small', 'Save…'); search = el('input', 'search'); search.type = 'search'; search.placeholder = 'Search'; search.setAttribute('aria-label', 'Search'); more.type = 'button'; more.title = 'Keep the selected clips as a title';
      more.addEventListener('click', () => (selectedClips().length ? save() : notify('Select the clips to keep first.')));
      search.addEventListener('input', draw); top.append(search, more); grid = el('div', 'ti-list'); b.append(top, grid);
    },
    render() { if (!grid.childElementCount || !grid.dataset.done) { grid.dataset.done = 1; draw(); } },
  });
  api.commands.add('titles.show', () => showPanel('titles'), { label: '&Title…', menu: 'Clip/&New' });
  api.commands.add('titles.save', save, { label: '&Save as Title…', enabled: () => selectedClips().length > 0 });
  api.menus.add({ path: 'E&xtensions/&Titles', label: '&Library', command: 'titles.show' }); api.menus.add({ path: 'E&xtensions/&Titles', label: '&Save as Title…', command: 'titles.save' });
  // Kept in shape after every change, within the same step.
  api.onChange((kinds) => { if (kinds && !(kinds.has?.('doc') ?? true)) return; let made = false; for (const c of everyClip(ed.whole)) if (isTitle(c)) made = settle(c, measure) || made; if (made) changed('doc'); });

  const mine = () => selectedClips().filter(isTitle); let rows = [], key = '', body = null;
  const fill = (clips) => {
    rows = []; const add = (o) => { const r = control(o); rows.push(r); return r.el; }, one = clips.length === 1 ? clips[0] : null, id = one?.id, find = () => mine().find((c) => c.id === id), parts = [];
    const bar = el('div', 'ti-bar'), change = el('button', 'small', 'Change Design…'), more = el('button', 'small', 'Save…'); change.type = more.type = 'button'; more.title = 'Keep it in your own titles';
    change.addEventListener('click', () => { const r = change.getBoundingClientRect(), g = Map.groupBy(list(), (d) => d.group); popup(r.left, r.bottom + 2, [...g].map(([n, ds]) => [n, null, ds.map((d) => [d.name, () => restyle(mine(), d)])])); }); more.addEventListener('click', save);
    bar.append(change, more); parts.push(bar);
    if (one) for (const q of textsOf(one)) parts.push(add({ label: q.name || 'Text', type: 'text', moves: false, holders: () => { const c = find(), x = c && partsOf(c).find((z) => z.id === q.id); return x ? [[x.data, 'text']] : []; } }));
    for (const name of new Set(clips.flatMap((c) => [...tonesOf(c).keys()]))) parts.push(add({ label: toneName(name), type: 'color', moves: false, holders: () => mine().flatMap((c) => tonesOf(c).get(name) || []) }));
    parts.push(add({ label: 'Font', type: 'choice', moves: false, options: fontsHere().map((f) => [f, f]), holders: () => mine().flatMap((c) => textsOf(c).map((q) => [q.data, 'font'])) }));
    parts.push(add({ label: 'Fits Its Length', tip: 'The ending moves to the end when the title is made longer or shorter', type: 'check', moves: false, value: true, holders: () => mine().map((c) => [c.ext.title, 'fits']) }));
    body.replaceChildren(...parts);
  };
  api.properties.add({
    id: 'title', title: 'Title', order: 9, when: (clips) => clips.length > 0 && clips.every(isTitle), mount(b) { body = b; key = ''; },
    render(clips) { const now = JSON.stringify(clips.map((c) => [c.id, c.ext.title.name, partsOf(c).map((q) => q.id)])); if (now !== key) { key = now; fill(clips); } for (const r of rows) r.render(); },
  });

  api.agent.tool({
    name: 'titles', kind: 'edit',
    description: 'Lower thirds, titles, call-outs and end cards, ready made or saved by the user. action "list" gives them with the words each takes; "add" puts one on the timeline (title, words in order, at and seconds in seconds; the playhead and its own length if left out); "set" changes the words, colours or font of one that is there (clip); "restyle" gives titles another design and keeps their words (clips, title); "save" keeps clips as a title of the user\'s own (clips, name). colours: { "Accent": "#rrggbb", "Text": …, "Background": … }.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'set', 'restyle', 'save'] }, title: { type: 'string' }, words: { type: 'array', items: { type: 'string' } }, at: { type: 'number' }, seconds: { type: 'number' }, clip: { type: 'string' }, clips: { type: 'array', items: { type: 'string' } }, colours: { type: 'object' }, font: { type: 'string' }, name: { type: 'string' } }, required: ['action'] },
    run({ action, title, words, at, seconds, clip, clips = [], colours, font, name }) {
      const known = () => { const d = pick(title); if (!d) throw new Error(`There is no title "${title}". There are: ${list().map((x) => x.name).join(', ')}.`); return d; }, of = (id) => { const c = findClip(ed.project, id)?.clip; if (!isTitle(c)) throw new Error(`${id} is not a title.`); return c; };
      const look = (c) => {
        for (const [n, v] of Object.entries(colours || {})) { const t = [...tonesOf(c)].find(([k]) => toneName(k).toLowerCase() === n.toLowerCase() || k === n); if (!t) throw new Error(`${c.name} has no colour "${n}". It has: ${[...tonesOf(c).keys()].map(toneName).join(', ')}.`); if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error('A colour is #rrggbb.'); for (const [o, k] of t[1]) o[k] = v; }
        if (font) for (const q of textsOf(c)) q.data.font = font;
        settle(c, measure); changed('doc');
      };
      if (action === 'list') return list().map((d) => { const c = build(d, newProject(), [1920, 1080]); return `${d.name} (${d.group}, ${c.length / TICKS} s): ${textsOf(c).map((q) => `${q.name} "${q.data.text.slice(0, 40)}"`).join(', ') || 'no words'}`; }).join('\n');
      if (action === 'add') { const c = addTitle(known(), { at: at === undefined ? ed.t : Math.round(at * TICKS), words, length: seconds ? Math.round(seconds * TICKS) : null }); look(c); return `Added ${c.id}, ${c.name}.`; }
      if (action === 'set') { const c = of(clip); checkpoint('Change Title'); textsOf(c).forEach((q, i) => { if (words?.[i] !== undefined) q.data.text = words[i]; }); look(c); return `Changed ${c.id}.`; }
      if (action === 'restyle') { restyle((clips.length ? clips : [clip]).map(of), known()); return 'Done.'; }
      if (!name || DESIGNS.some((d) => d.name === name)) throw new Error('It needs a name of its own.');
      const got = (clips.length ? clips : [clip]).map((id) => findClip(ed.project, id)?.clip).filter(Boolean); if (!got.length) throw new Error('No such clips.');
      takeOwn(got, name); draw(); return `Saved as ${name}.`;
    },
  });
}
