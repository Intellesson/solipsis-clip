// Loop Test: plays a stretch round and round with no gap (player.js playRound()),
// and looks at whether its end meets its start.

import { ed, selectedClips, endTime } from '/js/editor.js';
import { el } from '/js/controls.js';
import { isOpen } from '/js/dock.js';
import { Pictures, RATE } from '/js/media.js';
import { frameCanvas, waitReady } from '/js/render.js';
import { Mix } from '/js/mixer.js';
import { endOf } from '/js/model.js';
import { playRound, pause, testing } from '/js/player.js';
import { frameTicks, secs, ticks, snapFrame } from '/js/time.js';
import { apart, pictureJoin, soundJoin } from './join.js';

const WIDE = 240, NEAR = 1.5;   // seconds of each side in Play Join
// What is tried: the selected clips, else the work area, else all of it.
export function stretch() {
  const clips = selectedClips(), snap = (t) => snapFrame(t, ed.project.rate), least = Math.round(frameTicks(ed.project.rate) * 2);
  const [name, a, b] = clips.length ? [clips.length > 1 ? 'Selected Clips' : 'Selected Clip', Math.min(...clips.map((c) => c.at)), Math.max(...clips.map(endOf))] : ed.range ? ['Work Area', ...ed.range] : ['Whole Video', 0, endTime()];
  return b - a < least ? null : { name, a: snap(a), b: snap(b) };
}
export function playLoop(join = false) {
  const s = stretch(); if (!s) return null;
  const near = Math.min(ticks(NEAR), Math.floor((s.b - s.a) / 2));
  return playRound(join ? [[snapFrame(s.b - near, ed.project.rate), s.b], [s.a, snapFrame(s.a + near, ed.project.rate)]] : [[s.a, s.b]]);
}
// { picture, sound, last, first }: the words, and the two frames as canvases.
export async function look({ a, b }) {
  const p = ed.project, f = frameTicks(p.rate), pictures = new Pictures(6), at = (t) => frameCanvas(p, Math.round(t), pictures, { scale: Math.min(1, WIDE / p.size[0]) });
  try {
    await waitReady(p);
    const [before, last, first, after] = [await copy(at(b - 2 * f)), await copy(at(b - f)), await copy(at(a)), await copy(at(a + f))], n = Math.min(2400, Math.floor((secs(b - a) * RATE) / 2)), to = Math.round(secs(b) * RATE), from = Math.round(secs(a) * RATE);
    const shown = p.tracks.some((t) => t.kind === 'picture' && t.clips.length);
    return { last, first, picture: shown ? pictureJoin(apart(last.px, first.px), apart(before.px, last.px), apart(first.px, after.px)) : 'None', sound: soundJoin(await new Mix(p).take(to - n, n), await new Mix(p).take(from, n)) };
  } finally { pictures.close(); }
}
const copy = async (c) => { const x = await c; return { c: x, px: x.getContext('2d').getImageData(0, 0, x.width, x.height).data }; };

let box = null, seen = '', later = 0, turn = 0;
function said(k, word) { const e = box.querySelector(`[data-k="${k}"]`); e.textContent = word; e.className = word === 'Smooth' ? 'good' : ['None', '–', '…'].includes(word) ? '' : 'bad'; }
function put(k, c, draw) { const e = box.querySelector(`canvas[data-k="${k}"]`); e.width = c?.width || 160; e.height = c?.height || 90; if (c) draw(e.getContext('2d')); }
async function check() {
  later = 0;
  if (!box?.isConnected || !isOpen('loop-test') || ed.playing) { seen = ''; return; }   // looked at when it is opened, or stops
  const s = stretch(), mine = ++turn;
  if (!s) { for (const k of ['last', 'first', 'apart']) put(k, null); said('picture', '–'); said('sound', '–'); return; }
  said('picture', '…'); said('sound', '…');
  try {
    const r = await look(s); if (mine !== turn || !box?.isConnected) return;
    put('last', r.last.c, (g) => g.drawImage(r.last.c, 0, 0)); put('first', r.first.c, (g) => g.drawImage(r.first.c, 0, 0));
    put('apart', r.last.c, (g) => { const im = g.createImageData(r.last.c.width, r.last.c.height), d = im.data; for (let i = 0; i < d.length; i++) d[i] = i % 4 === 3 ? 255 : Math.abs(r.last.px[i] - r.first.px[i]) * 3; g.putImageData(im, 0, 0); });
    said('picture', r.picture); said('sound', r.sound);
  } catch (err) { console.error('Loop Test:', err); said('picture', '–'); said('sound', '–'); }
}
function state(doc = false) {
  if (!box?.isConnected) return;
  const s = stretch(), on = testing(), key = JSON.stringify(s);
  box.querySelector('.lt-what').textContent = s ? `${s.name}, ${Number(secs(s.b - s.a).toFixed(2))} s` : 'Nothing to loop';
  for (const b of box.querySelectorAll('.lt-play button')) { const mine = !!on && (on.length > 1) === (b.dataset.k === 'join'); b.textContent = mine ? 'Stop' : b.dataset.k === 'join' ? 'Play Join' : 'Play Loop'; b.classList.toggle('default', mine); b.disabled = !s && !mine; }
  if (key !== seen || doc) { seen = key; clearTimeout(later); later = setTimeout(check, 500); }
}
export function activate(api) {
  api.css('loop.css');
  const press = (join) => { const on = testing(), same = on && (on.length > 1) === join; if (same) pause(); else playLoop(join); };
  api.commands.add('loop-test.play', () => press(false), { label: 'Play &Loop', enabled: () => !!stretch() || !!testing() });
  api.commands.add('loop-test.join', () => press(true), { label: 'Play &Join', enabled: () => !!stretch() || !!testing() });
  for (const [label, command] of [['Play &Loop', 'loop-test.play'], ['Play &Join', 'loop-test.join'], ['&Loop Test Panel', 'window.loop-test']]) api.menus.add({ path: 'E&xtensions/&Loop Test', label, command });
  api.panels.add({
    id: 'loop-test', name: 'Loop Test', group: 'look', icon: '<path d="M5 11V9a3 3 0 0 1 3-3h10M15 3l3 3-3 3M19 13v2a3 3 0 0 1-3 3H6M9 21l-3-3 3-3"/>',
    mount(b) {
      box = el('div', 'loop-test');
      const play = el('div', 'lt-play'), pair = el('div', 'lt-pair'), pic = (k, name) => { const f = el('figure'), c = el('canvas'); c.dataset.k = k; c.width = 160; c.height = 90; f.append(c, el('figcaption', '', name)); return f; }, word = (k, name) => { const r = el('div', 'lt-says'), w = el('b', '', '–'); w.dataset.k = k; r.append(el('span', '', name), w); return r; };
      for (const [k, tip] of [['loop', 'The selected clips, else the work area, else the whole video'], ['join', 'Only the end and the start, over and over']]) { const x = el('button', 'small'); x.type = 'button'; x.dataset.k = k; x.title = tip; x.addEventListener('click', () => press(k === 'join')); play.append(x); }
      pair.append(pic('last', 'Last Frame'), pic('first', 'First Frame'));
      box.append(el('div', 'lt-what'), play, pair, pic('apart', 'Difference'), word('picture', 'Picture'), word('sound', 'Sound')); b.append(box);
      seen = ''; setTimeout(state);
    },
    render: () => state(),
  });
  api.onChange((k) => { if (['doc', 'open', 'media', 'selection', 'time', 'play', 'inside', 'panels'].some((x) => k.has(x))) state(k.has('doc') || k.has('open') || k.has('media') || k.has('play')); });
  api.agent.tool({
    name: 'test_loop', kind: 'read', description: 'Whether a stretch of the video loops cleanly: whether its last frame leads into its first as any frame leads into the next, and whether the sound clicks there. Changes nothing. start and end in seconds; left out, the selected clips, else the work area, else the whole video.',
    input_schema: { type: 'object', properties: { start: { type: 'number' }, end: { type: 'number' } } },
    async run({ start, end }) {
      const s = start === undefined && end === undefined ? stretch() : { a: snapFrame(ticks(start || 0), ed.project.rate), b: snapFrame(end === undefined ? endTime() : ticks(end), ed.project.rate) };
      if (!s || s.b - s.a < frameTicks(ed.project.rate) * 1.9) throw new Error('There is nothing there to loop.');
      const r = await look(s); return `${secs(s.a).toFixed(2)} to ${secs(s.b).toFixed(2)} s. Picture: ${r.picture}. Sound: ${r.sound}.`;
    },
  });
}
