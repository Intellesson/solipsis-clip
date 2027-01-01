// Google Flow: a shot is a clip with ext.flow = { key, prompt }, an empty one
// (kind 'flow-shot') until its video comes. electron/flow.js opens Flow and
// looks out for what is downloaded; Flow itself is only ever used by the user.

import { ed, checkpoint, changed, asOne, select, setTime } from '/js/editor.js';
import { newClip, nextId, placeClip, endOf, allClips, everyTrack, mediaOf, addTrack } from '/js/model.js';
import { TICKS, frameTicks, snapFrame } from '/js/time.js';
import { freeTrack } from '/js/apply.js';
import { importFiles, thumb, urlOf } from '/js/media.js';
import { isOpen, showPanel } from '/js/dock.js';
import { keep } from '/js/reload.js';
import { ID } from '/js/brand.js';
import { notify } from '/js/dialog.js';
import { flash } from '/js/app.js';
import { el } from '/js/controls.js';
import { stretches } from '/js/labels.js';
import { whose, titleOf, reordered, follow, pieces } from './shots.js';

const KIND = 'flow-shot', LONG = 8, BROWSER = `${ID}.google-flow.browser`;
let browser = ''; try { browser = localStorage.getItem(BROWSER) || ''; } catch { /* the usual one */ }
const TAB = `${ID}.google-flow.tab`; let tab = 'same'; try { tab = localStorage.getItem(TAB) === 'new' ? 'new' : 'same'; } catch { /* the same */ }
const CLOSE = `${ID}.google-flow.close-gaps`; let closing = true; try { closing = localStorage.getItem(CLOSE) !== 'off'; } catch { /* on */ }
let waiting = [];   // the keys of the shots sent, the first sent first
const flowOf = (c) => (typeof c?.ext?.flow?.prompt === 'string' && typeof c.ext.flow.key === 'string' ? c.ext.flow : null);
const newKey = () => crypto.randomUUID().slice(0, 8);
// Each shot once: a clip that was split is still one.
function shots(clips = allClips(ed.project)) {
  const got = new Map();
  for (const c of [...clips].sort((a, b) => a.at - b.at)) { const f = flowOf(c); if (f && !got.has(f.key)) got.set(f.key, c); }
  return [...got.values()];
}
// Called Shot 1, Shot 2… in the order they are in, until the user calls one something else.
function number() {
  const keys = shots().map((c) => flowOf(c).key);
  let any = false;
  for (const t of ed.project.tracks) for (const c of t.clips) {
    const f = flowOf(c); if (!f || !(c.name === titleOf(f.prompt) || /^Shot( \d+)?$/.test(c.name))) continue;
    const name = `Shot ${keys.indexOf(f.key) + 1}`; if (c.name !== name) { c.name = name; any = true; }
  }
  if (any) requestAnimationFrame(() => changed('style'));   // the timeline shows them
}
const shotOf = (key) => { for (const t of everyTrack(ed.whole)) for (const c of t.clips) if (flowOf(c)?.key === key) return { clip: c, track: t }; return null; };
const secondsOf = (c) => Number((c.length / TICKS).toFixed(1));

function put(prompt = '', seconds = LONG, at = null) {
  const p = ed.project, last = shots().at(-1), length = Math.max(1, Math.round((seconds * TICKS) / frameTicks(p.rate))) * frameTicks(p.rate);
  const t = snapFrame(at ?? (last ? endOf(last) : ed.t), p.rate);
  const c = newClip({ id: nextId(p, 'c'), kind: KIND, name: 'Shot', at: t, length: Math.round(length), ext: { flow: { key: newKey(), prompt } } });
  // Each on a track of its own, an empty one if there is one.
  placeClip(p, p.tracks.find((x) => x.kind === 'picture' && !x.locked && !x.clips.length && !x.holds) || addTrack(p, 'picture'), c);
  return c;
}
// ---------- labels ----------
// The label a shot is under: the one most of it is in.
function labelOf(c, all = stretches(ed.project)) { let best = null, most = 0; for (const l of all) { const n = Math.min(endOf(c), l.at + l.length) - Math.max(c.at, l.at); if (n > most) { most = n; best = l; } } return best?.name || ''; }
// The labels with no shot in them yet; two over the same stretch count once.
function unshot() { const now = shots(), out = []; for (const l of stretches(ed.project)) if (!now.some((c) => c.at < l.at + l.length && endOf(c) > l.at) && !out.some((o) => o.at < l.at + l.length && o.at + o.length > l.at)) out.push(l); return out; }
function fromLabels() {
  const list = unshot(), frame = frameTicks(ed.project.rate); if (!list.length) return;
  checkpoint('Shots from Labels');
  for (const l of list) for (const x of pieces(l.at, l.length, LONG * TICKS)) { const a = snapFrame(x.at, ed.project.rate), b = snapFrame(x.at + x.length, ed.project.rate); if (b - a > frame / 2) put('', (b - a) / TICKS, a); }
  changed('doc');
}
function write(c, prompt) { const ours = c.name === titleOf(flowOf(c).prompt); c.ext.flow = { ...c.ext.flow, prompt }; if (ours) c.name = 'Shot'; }

// The shots' clips, and the place of each shot: one that was cut up is one place.
const partsOf = (p) => p.tracks.flatMap((track) => track.clips.filter(flowOf).map((c) => ({ c, track, key: flowOf(c).key })));
function slotsOf(parts) {
  const by = new Map(); for (const x of parts) by.set(x.key, [...(by.get(x.key) || []), x.c]);
  return [...by].map(([key, own]) => { const at = Math.min(...own.map((c) => c.at)); return { key, at, length: Math.max(...own.map(endOf)) - at }; }).sort((a, b) => a.at - b.at);
}
// Each clip put where it now belongs, or on another track where something else is in the way.
function layOut(p, parts, by) {
  const moved = parts.filter((x) => by(x) || !x.track.clips.includes(x.c)); for (const x of moved) { const i = x.track.clips.indexOf(x.c); if (i >= 0) x.track.clips.splice(i, 1); }
  for (const x of moved) x.c.at += by(x);
  for (const { c, track } of moved.sort((a, b) => a.c.at - b.c.at)) placeClip(p, track.clips.some((o) => o.at < endOf(c) && endOf(o) > c.at) ? freeTrack(p, 'picture', c.at, c.length) : track, c);
}
// The shots begin where the one before ends, as they did before it got its length.
const gaps = (p = ed.project) => { const s = slotsOf(partsOf(p)); return s.some((x, i) => s[i + 1] && s[i + 1].at - (x.at + x.length) > frameTicks(p.rate) / 2); };
function closeGaps() {
  const p = ed.project, parts = partsOf(p), slots = slotsOf(parts);
  if (parts.some((x) => x.track.locked)) { flash('A shot is on a locked track'); return; }
  const at = follow(slots, slots.map((s) => s.length), true);
  checkpoint('Close Gaps'); layOut(p, parts, (x) => { const i = slots.findIndex((s) => s.key === x.key); return at[i] - slots[i].at; }); changed('doc');
}

// A shot to another place among them, on the timeline too; one that was cut up moves whole.
function moveShot(key, to) {
  const p = ed.project, keys = shots().map((c) => flowOf(c).key), from = keys.indexOf(key);
  if (from < 0 || to === from || to < 0 || to >= keys.length) return;
  const parts = partsOf(p);
  if (parts.some((x) => x.track.locked)) { flash('A shot is on a locked track'); return; }
  const list = slotsOf(parts), at = reordered(list, key, to);
  checkpoint('Move Shot');
  layOut(p, parts, (x) => at.get(x.key) - list.find((s) => s.key === x.key).at);
  changed('doc');
}
// A video that is for another shot: the two change places, each as long as it is, the shots
// after them following; the prompts stay where they were.
function giveTo(key, other) {
  const a = shotOf(key), b = shotOf(other), p = a && [ed.project, ed.whole].find((q) => q.tracks.includes(a.track)); if (!a || !b || a === b || !p?.tracks.includes(b.track)) return;
  const parts = partsOf(p), slots = slotsOf(parts); if (parts.some((x) => x.track.locked)) { flash('A shot is on a locked track'); return; }
  checkpoint('Move Video');
  const swap = (k) => (k === key ? other : k === other ? key : k), slot = (k) => slots.find((s) => s.key === k), at = closing ? follow(slots, slots.map((s) => slot(swap(s.key)).length)) : slots.map((s) => s.at);
  const flows = { [key]: [a.clip.ext.flow, a.clip.name, a.track], [other]: [b.clip.ext.flow, b.clip.name, b.track] };
  const by = new Map(parts.map((x) => [x, at[slots.findIndex((s) => s.key === swap(x.key))] - slot(x.key).at]));
  for (const x of parts) if (swap(x.key) !== x.key) { const [flow, name, track] = flows[swap(x.key)]; x.c.ext.flow = { ...flow }; x.c.name = name; x.track.clips.splice(x.track.clips.indexOf(x.c), 1); x.track = track; }
  // With the gaps left open a shot is no longer than its place.
  if (!closing) for (const k of [key, other]) { const own = parts.filter((x) => x.key === k); if (own.length === 1) own[0].c.length = Math.min(own[0].c.length, slot(swap(k)).length); }
  layOut(p, parts, (x) => by.get(x));
  changed('doc'); stopWaiting(other);
}
// ---------- pictures ----------
// Every picture in Assets can go with a shot: ext.flow.pictures = [media ids].
const pictures = () => ed.whole.media.filter((m) => m.kind === 'image');
const picturesOf = (c) => (Array.isArray(flowOf(c)?.pictures) ? flowOf(c).pictures : []).map((id) => pictures().find((m) => m.id === id)).filter(Boolean);
function attach(keys, id, on) {
  checkpoint(on ? 'Attach Picture' : 'Detach Picture');
  for (const t of everyTrack(ed.whole)) for (const c of t.clips) if (keys.includes(flowOf(c)?.key)) { const l = (c.ext.flow.pictures || []).filter((x) => x !== id); c.ext.flow = { ...c.ext.flow, pictures: on ? [...l, id] : l }; }
  changed('doc');
}
async function copyPicture(m) {
  try {
    const im = new Image(); im.src = urlOf(m); await im.decode();
    const k = Math.min(1, 4096 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    await window.bridge.flow.copyPicture(new Uint8Array(await (await new Promise((done) => c.toBlob(done, 'image/png'))).arrayBuffer()));
    flash(`${m.name} is copied. Paste it in Flow`);
  } catch (err) { notify(err.message || `${m.name} could not be copied.`); }
}
const face = (m) => { const c = el('canvas', 'gf-face'), im = thumb(m, 0); c.height = 72; c.width = im?.width || 72; if (im) c.getContext('2d').drawImage(im, 0, 0); c.dataset.made = im ? '1' : ''; return c; };
const dragOut = (node, list) => { node.draggable = true; node.addEventListener('dragstart', (e) => { e.preventDefault(); e.stopPropagation(); window.bridge.flow.drag(list().map((m) => m.path)); }); };
let sheet = null, view = 'shots', showView = () => {};
function drawPictures() {
  const all = pictures(), now = shots();
  const was = JSON.stringify([all.map((m) => [m.id, m.name, !!thumb(m, 0)]), now.map((c) => [flowOf(c).key, flowOf(c).pictures])]); if (sheet.dataset.was === was) return; sheet.dataset.was = was;
  sheet.replaceChildren(...all.map((m) => {
    const r = el('div', 'gf-picture'), side = el('div', 'gf-about'), name = el('div', 'gf-file', m.name), who = el('div', 'gf-who'), copy = el('button', '', 'Copy Image'), im = face(m);
    name.title = m.name; im.title = 'Drag it into Flow'; dragOut(im, () => [m]); copy.addEventListener('click', () => copyPicture(m));
    const keys = now.map((c) => flowOf(c).key), on = (c) => (flowOf(c).pictures || []).includes(m.id), every = now.length > 0 && now.every(on);
    const chip = (text, lit, title, act) => { const b = el('button', 'gf-chip', text); b.title = title; b.setAttribute('aria-pressed', String(lit)); b.addEventListener('click', act); who.append(b); };
    if (now.length > 1) chip('All', every, 'In every shot', () => attach(keys, m.id, !every));
    now.forEach((c, i) => chip(`${i + 1}`, on(c), `Goes with shot ${i + 1}`, () => attach([flowOf(c).key], m.id, !on(c))));
    side.append(name, who, copy); r.append(im, side); return r;
  }));
}

// Dragged by its top line; a line shows where it would go.
function draggable(r, top, key) {
  top.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('.gf-drop')) return;
    const y0 = e.clientY; let on = false, to = -1;
    const marks = () => { for (const x of list.children) x.classList.remove('before', 'after'); };
    const move = (v) => {
      if (!on && Math.abs(v.clientY - y0) < 5) return;
      if (!on) { on = true; r.classList.add('dragged'); top.setPointerCapture(e.pointerId); }
      const box = list.getBoundingClientRect(); if (v.clientY < box.top + 24) list.scrollTop -= 12; else if (v.clientY > box.bottom - 24) list.scrollTop += 12;
      const others = [...list.children].filter((x) => x !== r), i = others.findIndex((x) => { const b = x.getBoundingClientRect(); return v.clientY < b.top + b.height / 2; });
      to = i < 0 ? others.length : i; marks(); if (i < 0) others.at(-1)?.classList.add('after'); else others[i].classList.add('before');
    };
    const end = (v) => {
      top.removeEventListener('pointermove', move); top.removeEventListener('pointerup', end); top.removeEventListener('pointercancel', end); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end);
      marks(); r.classList.remove('dragged'); if (!on) return;
      top.addEventListener('click', (c) => c.stopPropagation(), { capture: true, once: true }); setTimeout(() => top.dispatchEvent(new Event('click')));
      if (v.type === 'pointerup' && to >= 0) moveShot(key, to);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); top.addEventListener('pointercancel', end);
  });
}

async function send(c, open = true) {
  const { key, prompt } = flowOf(c);
  if (!prompt.trim()) return;
  try { await window.bridge.flow.send(prompt.trim(), browser, open && (tab === 'new' || 'same')); } catch (err) { notify(err.message); return; }
  waiting = [...waiting.filter((k) => k !== key), key];
  flash('Copied. Paste it in Flow');
  draw();
}
function stopWaiting(key) { waiting = waiting.filter((k) => k !== key); if (!waiting.length) window.bridge.flow.stop(); draw(); }

// A video has come: into its shot, which gets its length (one made or cut to another length keeps
// that, if the video is long enough), and the shots after it follow.
let turn = Promise.resolve();
const take = (file) => { turn = turn.then(() => fill(file)).catch((err) => console.error(err)); };
async function fill(file) {
  waiting = waiting.filter((k) => shotOf(k));
  const w = whose(file.name, waiting.map((key) => ({ key, prompt: flowOf(shotOf(key).clip).prompt })), shots().map((c) => flowOf(c)));
  if (!w) { stopWaiting(''); return; }
  await asOne('Flow Video', async () => {
    const [m] = await importFiles([file]), got = shotOf(w.key);
    if (!m?.width || !got) return;
    const { clip: c, track } = got;
    if (track.locked) { flash(`${m.name} is in Assets: its track is locked`); return; }
    const p = ed.whole, frame = frameTicks(p.rate), k = 100 * Math.min(p.size[0] / m.width, p.size[1] / m.height), fresh = c.kind === KIND;
    const whole = Math.max(Math.round(frame), Math.round(Math.floor(m.length / frame + 1e-6) * frame));
    const old = !fresh && mediaOf(p, c), free = fresh ? Math.abs(c.length - LONG * TICKS) < frame : !c.in && c.speed === 1 && !c.time && !!old && Math.abs(old.length - c.length) < frame * 1.5;
    const q = [ed.project, p].find((x) => x.tracks.includes(track)), parts = q ? partsOf(q) : [], slots = slotsOf(parts), at0 = slots.findIndex((s) => s.key === w.key), own = parts.filter((x) => x.key === w.key).length === 1;
    const can = closing && own && !parts.some((x) => x.track.locked && x.c.at > c.at), length = free && can ? whole : Math.min(c.length, whole);
    if (can && length !== c.length) { const at = follow(slots, slots.map((s, i) => (i === at0 ? length : s.length))); c.length = Math.min(c.length, length); layOut(q, parts, (x) => { const i = slots.findIndex((s) => s.key === x.key); return at[i] - slots[i].at; }); }
    Object.assign(c, { kind: m.kind, media: m.id, in: 0, speed: 1, length }, fresh && { scaleX: k, scaleY: k });
    delete c.time;
    changed('doc');
    number(); flash(`${m.name} is in ${c.name}`);
  });
  stopWaiting(w.key);
}

// ---------- the panel ----------
let list = null, shut = null, byLabel = null; const rows = new Map();
function row(key) {
  const r = el('div', 'gf-shot'), top = el('div', 'gf-top'), name = el('button', 'gf-name'), state = el('span', 'gf-state'), text = el('textarea', 'gf-prompt'), foot = el('div', 'gf-foot'), go = el('button', 'gf-send', 'Copy & Open Flow'), halt = el('button', '', 'Stop Waiting'), copy = el('button', '', 'Copy'), where = el('select', 'gf-where'), strip = el('div', 'gf-strip'), drop = el('button', 'gf-drop', '×');
  const clip = () => shotOf(key)?.clip;
  text.rows = 3; text.placeholder = 'What happens in this shot'; text.setAttribute('aria-label', 'Prompt'); text.spellcheck = true;
  name.title = 'Go to it on the timeline. Drag to move it (Alt+↑ and Alt+↓)';
  draggable(r, top, key);
  name.addEventListener('keydown', (e) => { const way = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!e.altKey || !way) return; e.preventDefault(); e.stopPropagation(); moveShot(key, shots().findIndex((c) => flowOf(c).key === key) + way); draw(); name.focus(); }); drop.title = 'Not a shot any more'; drop.setAttribute('aria-label', drop.title);
  name.addEventListener('click', () => { const c = clip(); if (c && allClips(ed.project).includes(c)) { select([c.id]); setTime(c.at); } });
  // The wheel goes through the shots, unless this one is being written in.
  text.addEventListener('wheel', (e) => { if (document.activeElement === text || e.ctrlKey) return; e.preventDefault(); list.scrollTop += e.deltaMode ? e.deltaY * 32 : e.deltaY; }, { passive: false });
  text.addEventListener('input', () => { const c = clip(); if (!c) return; checkpoint('Edit Shot', `flow ${key}`); write(c, text.value); changed('doc'); });
  go.addEventListener('click', () => { const c = clip(); if (c) send(c); });
  copy.title = 'Copies the prompt and stays here'; copy.addEventListener('click', () => { const c = clip(); if (c) send(c, false); });
  go.title = 'Copies the prompt and goes to Flow, in the browser and tab picked above. Paste it there and download the video'; halt.addEventListener('click', () => stopWaiting(key));
  drop.addEventListener('click', () => {
    const got = shotOf(key); if (!got || got.track.locked) return;
    checkpoint('Remove Shot');
    if (got.clip.kind === KIND) got.track.clips.splice(got.track.clips.indexOf(got.clip), 1); else for (const t of everyTrack(ed.whole)) for (const c of t.clips) if (flowOf(c)?.key === key) delete c.ext.flow;
    ed.sel.delete(got.clip.id); changed('doc'); changed('selection'); stopWaiting(key);
  });
  top.append(name, state, drop); where.title = 'Which shot this video is for'; where.addEventListener('change', () => giveTo(key, where.value)); foot.append(where, halt, copy, go); r.append(top, text, strip, foot);
  return { r, name, state, text, go, copy, halt, where, strip };
}
function draw() {
  if (!list || !isOpen('google-flow')) return;
  if (view === 'pictures') { drawPictures(); return; }
  shut.hidden = !gaps(); byLabel.hidden = !unshot().length;
  const now = shots(), named = stretches(ed.project), keys = now.map((c) => flowOf(c).key);
  for (const [k, x] of rows) if (!keys.includes(k)) { x.r.remove(); rows.delete(k); }
  now.forEach((c, i) => {
    const { key, prompt } = flowOf(c); let x = rows.get(key);
    if (!x) rows.set(key, x = row(key));
    if (list.children[i] !== x.r) list.insertBefore(x.r, list.children[i] || null);
    const wait = waiting.includes(key), done = c.kind !== KIND && !!mediaOf(ed.whole, c);
    x.name.textContent = `Shot ${i + 1}`; if (x.text.value !== prompt) x.text.value = prompt;
    const under = labelOf(c, named); x.state.textContent = `${under ? `${under} · ` : ''}${secondsOf(c)} s${wait ? ' · Waiting' : done ? ' · Done' : ''}`;
    const own = picturesOf(c), of = own.map((m) => `${m.id}${thumb(m, 0) ? '+' : ''}`).join();
    if (x.strip.dataset.of !== of) {
      x.strip.dataset.of = of; const plus = el('button', 'gf-plus', own.length ? '+' : '+ Pictures'); plus.title = 'Pictures to go with this shot'; plus.addEventListener('click', () => showView('pictures'));
      x.strip.replaceChildren(...own.map((m) => { const b = el('button', 'gf-pic'); b.title = `${m.name}\nClick to copy it. Drag to take ${own.length > 1 ? 'all of these' : 'it'} into Flow`; b.append(face(m)); b.addEventListener('click', () => copyPicture(m)); dragOut(b, () => own); return b; }), plus);
    }
    x.go.disabled = x.copy.disabled = !prompt.trim(); x.halt.hidden = !wait;
    x.where.hidden = !done || wait || now.length < 2; const opts = keys.join(); if (!x.where.hidden && x.where.dataset.of !== opts) { x.where.dataset.of = opts; x.where.replaceChildren(...keys.map((k, n) => new Option(`Shot ${n + 1}`, k))); } x.where.value = key;
    x.r.classList.toggle('waiting', wait); x.r.classList.toggle('done', done && !wait);
  });
}

export function activate(api) {
  api.css('flow.css');
  api.clips.add({ kind: KIND, name: 'Shot', track: 'Video', made: false, defaults: {}, size: (_c, _t, p) => p.size, draw() {} });
  // What an empty shot is to be, over the preview only: never in an export.
  api.stage.overlay('google-flow', (g, v) => {
    const c = v.project.tracks.filter((t) => t.kind === 'picture' && !t.hidden).map((t) => t.clips.find((x) => x.at <= ed.t && ed.t < endOf(x))).find(Boolean);
    if (c?.kind !== KIND || !flowOf(c)) return;
    const [W, H] = v.project.size, [x, y] = v.toScreen(0, 0), w = W * v.zoom, h = H * v.zoom, size = Math.max(11, Math.min(w, h) * 0.05), lines = [''];
    g.setLineDash([7, 6]); g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.5; g.strokeRect(x + 10, y + 10, w - 20, h - 20);
    g.font = `500 ${size}px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,0.8)';
    for (const word of `${c.name}: ${flowOf(c).prompt.trim().slice(0, 400)}`.split(/\s+/)) { const next = `${lines.at(-1)} ${word}`.trim(); if (lines.at(-1) && g.measureText(next).width > w * 0.8) lines.push(word); else lines[lines.length - 1] = next; }
    const fits = Math.max(1, Math.floor((h * 0.8) / (size * 1.35))), shown = lines.slice(0, fits); if (lines.length > fits) shown[fits - 1] += '…';
    shown.forEach((s, i) => g.fillText(s, x + w / 2, y + h / 2 + (i - (shown.length - 1) / 2) * size * 1.35));
  });
  const add = () => { checkpoint('New Shot'); const c = put(); select([c.id]); changed('doc'); showPanel('google-flow'); requestAnimationFrame(() => rows.get(flowOf(c).key)?.text.focus()); };
  api.panels.add({
    id: 'google-flow', name: 'Google Flow', icon: '<path d="M3 7c2.5-2.5 4.5-2.5 7 0s4.5 2.5 7 0M3 12c1.5-1.5 3-2 4.5-1.6"/><rect x="10" y="11" width="11" height="8.5" rx="1.8"/><path d="M14.3 13.300v4l3.3-2z" class="solid"/>',
    mount(b) {
      const bar = el('div', 'gf-bar'), more = el('button', '', 'Add Shot'); shut = el('button', '', 'Close Gaps'); shut.title = 'Each shot begins where the one before ends'; shut.hidden = true; shut.addEventListener('click', closeGaps);
      more.addEventListener('click', add);
      list = el('div', 'gf-list'); rows.clear(); byLabel = el('button', '', 'Shots from Labels'); byLabel.title = 'An empty shot for each label on the timeline, or several where it is longer than 8 seconds'; byLabel.hidden = true; byLabel.addEventListener('click', fromLabels); bar.append(more, byLabel, shut);
      const which = el('label', 'gf-browser', 'Browser'), pick = el('select'); which.title = 'Which browser Flow opens in. Each has its own Google sign-in'; which.append(pick); pick.append(new Option('Default', ''));
      const look = () => window.bridge.flow.browsers().then((l) => { const now = [...pick.options].slice(1).map((o) => o.value); if (now.join() === l.map((x) => x.id).join()) return; pick.replaceChildren(new Option('Default', ''), ...l.map((x) => new Option(x.name, x.id))); pick.value = browser; if (pick.selectedIndex < 0) pick.value = ''; }).catch(() => { /* not in the window that exports */ });
      look(); pick.addEventListener('pointerenter', look);
      pick.addEventListener('change', () => { browser = pick.value; try { localStorage.setItem(BROWSER, browser); } catch { /* for now */ } });
      const tabs = el('label', 'gf-browser', 'Tab'), same = el('select'); same.append(new Option('Reuse the Flow tab', 'same'), new Option('Always open a new tab', 'new')); same.value = tab; tabs.append(same); tabs.title = 'The Flow tab you have open remembers your characters. A new one starts afresh';
      same.addEventListener('change', () => { tab = same.value; try { localStorage.setItem(TAB, tab); } catch { /* for now */ } });
      const views = el('div', 'gf-views'), pics = el('div', 'gf-pics'), more2 = el('button', '', 'Add Pictures…'), made = {}; sheet = el('div', 'gf-sheet'); pics.append(more2, sheet);
      const shotsPart = el('div'); shotsPart.append(bar, which, tabs, list);
      for (const [id, label] of [['shots', 'Shots'], ['pictures', 'Pictures'], ['options', 'Options']]) { const v = made[id] = el('button', '', label); v.setAttribute('role', 'tab'); v.addEventListener('click', () => showView(id)); views.append(v); } views.setAttribute('role', 'tablist');
      showView = (id) => { view = id; shotsPart.hidden = id !== 'shots'; pics.hidden = id !== 'pictures'; opts.hidden = id !== 'options'; for (const k in made) made[k].setAttribute('aria-selected', String(k === id)); draw(); };
      more2.addEventListener('click', async () => { const got = await window.bridge.media.choose(); if (got?.length) await importFiles(got.filter((f) => /^image\//.test(f.type))); draw(); });
      const opts = el('div', 'gf-options'), tick = el('label', 'gf-tick'), box = el('input'); box.type = 'checkbox'; box.checked = closing; tick.append(box, 'Close gaps between shots');
      tick.title = 'When a video is shorter or longer than its shot was planned, the shots after it move to meet it';
      box.addEventListener('change', () => { closing = box.checked; try { localStorage.setItem(CLOSE, closing ? 'on' : 'off'); } catch { /* for now */ } }); opts.append(tick);
      b.append(views, shotsPart, pics, opts); showView(view);
    },
    render: draw,
  });
  api.onChange((k) => { if (k.has('doc') || k.has('open')) number(); }); number();
  api.commands.add('google-flow.add', add, { label: '&Add Shot', menu: 'E&xtensions/&Google Flow' });
  api.commands.add('google-flow.show', () => showPanel('google-flow'), { label: '&Shots', menu: 'E&xtensions/&Google Flow' });
  const off = window.bridge.flow.onFound(take);
  api.onDispose(() => { off(); waiting = []; window.bridge.flow.stop(); });
  keep('google-flow', { save: () => waiting, restore: (v) => { waiting = Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []; if (waiting.length) window.bridge.flow.wait(); draw(); } });
  api.agent.tool({
    name: 'flow_shots', kind: 'edit',
    description: 'Shots for the user to make in Google Flow, each an empty place on the timeline with its prompt. action "list" gives them, and the pictures in Assets; "add" puts shots after the last one (or at a time in seconds), each with a prompt and its seconds (Flow makes 4 to 10; 8 if left out); "set" changes the prompt of one (clip). Write each prompt whole, on its own: the subject, what happens, the camera, the light and the sound, repeating how a person or place looks in every shot it is in. When the user has labelled the parts of a song or story (the labels in get_project), plan the shots by them, with at and seconds so each stays inside its label. Only the user sends them: tell them to press Copy & Open Flow on the first in the Google Flow panel, and Copy on each after it, pasted into the same chat once the one before is made, so Flow keeps the characters. A downloaded video then goes into its shot by itself.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'set'] }, shots: { type: 'array', items: { type: 'object', properties: { prompt: { type: 'string' }, seconds: { type: 'number' }, at: { type: 'number' } }, required: ['prompt'] } }, clip: { type: 'string' }, prompt: { type: 'string' }, pictures: { type: 'array', items: { type: 'string' }, description: 'with set: ids of pictures to go with the shot, which the user puts in Flow with the prompt' } }, required: ['action'] },
    run({ action, shots: more = [], clip, prompt, pictures: with_ }) {
      if (action === 'add') {
        if (!more.length || more.some((s) => !s.prompt?.trim())) throw new Error('Each shot needs a prompt.');
        checkpoint('New Shots'); for (const s of more) put(s.prompt.trim(), Math.min(60, Math.max(1, s.seconds || LONG)), Number.isFinite(s.at) ? Math.max(0, s.at) * TICKS : null); changed('doc'); showPanel('google-flow');
      }
      if (action === 'set') {
        const c = shots().find((x) => x.id === clip); if (!c || (!prompt?.trim() && !with_)) throw new Error(c ? 'prompt is missing.' : `${clip} is not a shot.`);
        const no = with_?.find((id) => !pictures().some((m) => m.id === id)); if (no) throw new Error(`${no} is not a picture in Assets.`);
        checkpoint('Edit Shot'); if (prompt?.trim()) write(c, prompt.trim()); if (with_) c.ext.flow = { ...c.ext.flow, pictures: with_ }; changed('doc');
      }
      return shots().map((c, i) => `${i + 1}. ${c.id} at ${(c.at / TICKS).toFixed(2)} s, ${secondsOf(c)} s${labelOf(c) ? `, under "${labelOf(c)}"` : ''}, ${waiting.includes(flowOf(c).key) ? 'waiting for its video' : c.kind === KIND ? 'not made' : 'made'}${picturesOf(c).length ? `, with ${picturesOf(c).map((m) => m.id).join(', ')}` : ''}: ${flowOf(c).prompt}`).join('\n').concat(pictures().length ? `\nPictures: ${pictures().map((m) => `${m.id} ${m.name}`).join('; ')}` : '') || 'No shots.';
    },
  });
}
