// The queue: what is waiting, done one at a time in the export window (background.js)
// while the user carries on.
// Each keeps the project as it was when it was put in.

import { exportThrough } from '/js/export.js';
import { away, times, lasted } from '/js/background.js';
import { ed, wholeRange } from '/js/editor.js';
import { projectEnd, everyClip } from '/js/model.js';
import { timecode } from '/js/time.js';
import { projectOf } from '/js/media.js';
import { shapeOf } from './presets.js';

const enc = window.bridge?.encoder;
export const queue = { items: [], going: null, formats: [], watching: [] };
let n = 0, tell = () => {};
export const onQueue = (fn) => { tell = fn; };
let finished = () => {};
export const onFinished = (fn) => { finished = fn; };
export const formats = async () => (queue.formats.length ? queue.formats : (queue.formats = (await enc?.formats?.()) || []));
export const formatOf = (id) => queue.formats.find((f) => f.id === id);

export const snapshot = () => ({ project: structuredClone(ed.whole), marks: wholeRange()?.slice() || null });
export async function add(settings, { project, marks }, name = project.name, { beside, place } = {}) {
  if (!projectEnd(project)) throw new Error('There is nothing on the timeline to export.');
  if (settings.range === 'marks' && !marks) settings = { ...settings, range: 'whole' };
  place ||= await enc.place({ format: settings.format, options: settings.options, name, beside }); if (!place) return null;
  const item = { id: ++n, name, settings: structuredClone(settings), project, marks, place, path: place.path, state: 'waiting', progress: 0, text: '', error: '' };
  queue.items.push(item); tell(); return item;
}
export async function addFile(file, settings, beside) {
  const [f] = await window.bridge.media.grant([file]); if (!f || f.missing) throw new Error('That file is missing.');
  const project = await projectOf(f);
  return add(settings, { project, marks: null }, project.name, { beside });
}

// One made there. item.path is where it went.
export async function runOne(item, job) {
  const { settings, project, marks, place } = item, r = await away('media', { settings, project, marks, place }, job);
  if (r.path) item.path = r.path;
  return r.ok;
}
// How: run by the export window. Gives { ok, path }.
export async function encode(item, job) {
  await formats();
  let path = null;
  const s = item.settings, f = formatOf(item.settings.format), shape = shapeOf(s, item.project, f), sounds = !f.silent && (f.soundOnly || s.sound) && (f.soundOnly || everyClip(item.project).length > 0);
  const t = await enc.begin({ place: item.place.token, format: f.id, options: s.options, width: shape.width, height: shape.height, fps: shape.fps, sound: sounds });
  let ok = false;
  try {
    // A DVD's pictures are squeezed: they are drawn as wide as they will look.
    ok = await exportThrough({ project: item.project, range: s.range === 'marks' ? item.marks : null, ...shape, ...(shape.squeeze && squeeze(shape)), clear: t.clear, sound: sounds, picture: !f.soundOnly, passes: t.passes, over: s.timecode || s.title ? (g, w, h, at) => burn(g, w, h, [s.title, s.timecode && timecode(at, item.project.rate)]) : null }, {
      sound: (b) => enc.sound(t.token, b), start: (p) => enc.pass(t.token, p), picture: (b) => enc.picture(t.token, b), done: () => enc.passed(t.token),
    }, job);
  } finally { path = await enc.end(t.token, ok); }
  return { ok, path };
}
const squeeze = () => ({ fit: 'stretch' });
function burn(g, w, h, [title, code]) {
  const px = Math.max(12, h * 0.035); g.font = `600 ${px}px "Segoe UI", sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'center';
  for (const [text, y] of [[title, px * 1.6], [code, h - px * 1.6]]) if (text) { const m = g.measureText(text).width + px; g.fillStyle = '#000a'; g.fillRect((w - m) / 2, y - px * 0.8, m, px * 1.6); g.fillStyle = '#fff'; g.fillText(text, w / 2, y); }
}

// An export of the app's own formats, as it is: { name, path, go(job), drop(), later }. Resolves whether it was made.
export const addOwn = ({ name, path, go, drop, later = false }) => new Promise((ok, no) => { queue.items.push({ id: ++n, name, path, go, drop, now: !later, state: 'waiting', progress: 0, text: '', error: '', over: (made, err) => (err ? no(err) : ok(made)) }); tell(); if (!later) start(false); });

// all: everything waiting; otherwise only what was to go straight away.
let everything = false;
export async function start(all = true) {
  everything ||= all;
  if (queue.going) return;
  let item;
  while ((item = queue.items.find((x) => x.state === 'waiting' && (everything || x.now)))) {
    const job = queue.going = { item, stop: false }, from = performance.now(); let last = 0;
    let made = false, wrong = null; Object.assign(item, { state: 'going', error: '', progress: 0, text: '' }); tell();
    try {
      const ok = made = await (item.go || ((j) => runOne(item, j)))({ cancelled: () => job.stop, progress(v, text) { item.progress = v; const t = performance.now(); if (t - last < 200 && v < 1) return; last = t; item.text = `${text}, ${times(from, v, t)}`; window.bridge?.progress?.(v); tell(true); } });
      item.state = ok ? 'done' : 'stopped'; item.text = ok ? `Done in ${lasted(performance.now() - from)}` : '';
    } catch (err) { wrong = err; item.state = 'failed'; item.error = err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); console.warn(`${item.name}: ${item.error}`); }
    window.bridge?.progress?.(-1);
    const halted = job.stop && !job.skip; queue.going = null; item.now = false; tell(); item.over?.(made, wrong); finished(item);
    if (halted) break;
  }
  everything = false;
}
export function stop(item = null) { if (queue.going && (!item || queue.going.item === item)) { queue.going.stop = true; queue.going.skip = !!item; } }
export function remove(item) { stop(item); if (item.go && item.state === 'waiting') Promise.resolve(item.drop()).finally(() => item.over(false)); queue.items = queue.items.filter((x) => x !== item); tell(); }
export const again = (item) => { item.state = 'waiting'; item.progress = 0; item.error = ''; tell(); };
