// Media: what a file is, its pictures one at a time, and its sound. The
// original is only ever read, in ranges, through the address files.js gave it.
//
// MP4, MOV, MKV and WebM go through our own index (demux.js) and WebCodecs,
// exact to the frame. Anything else the browser can play goes through a <video>,
// seeking to each picture; what it can't, through a light copy of the file made
// by the main process (lighten). Sound is given at 48 kHz stereo.

import { readIndex, fromMatroska } from './demux.js';
import { ticks, nameRate, TICKS } from './time.js';
import { ed, changed, checkpoint } from './editor.js';
import { nextId, newProject, newClip } from './model.js';

export const RATE = 48000;
const files = new Map();   // path -> { url, bytes, missing } from the main process
const known = new Map();   // keyOf(media) -> Promise of what probe() found
// What was read from a file is kept by the file, never by the media's id: every
// project counts its ids from the same start, and undoing an import gives one back.
const keyOf = (m) => `${m.path}|${m.bytes}|${m.modified}`;

export const urlOf = (m) => files.get(m.path)?.url || '';
export const isMissing = (m) => !!files.get(m.path)?.missing;
const range = async (url, from, to) => {
  const r = await fetch(url, { headers: { Range: `bytes=${from}-${to - 1}` } });
  if (!r.ok) throw new Error('The file could not be read.');
  return new Uint8Array(await r.arrayBuffer());
};

// Asks for the project's files again: after opening, reloading or relinking.
export async function grantMedia() {
  const list = ed.project.media.map((m) => m.path).filter((p) => !files.has(p));
  if (!list.length) return;
  const got = (await window.bridge?.media?.grant?.(list)) || [];
  list.forEach((p, i) => files.set(p, got[i] || { missing: true }));
  changed('media');
  // Copies of what can't be read here are made again if they have gone.
  for (const f of got.filter((x) => x?.foreign)) lighten(f).then(() => { for (const m of ed.project.media) if (m.path === f.path) forget(m); changed('media'); }, (err) => console.warn(`${f.name}: ${err.message}`));
}
const preparing = new Map();   // path -> what is told how far its copy has got
window.bridge?.media?.onLightening?.((file, v) => preparing.get(file)?.(v));
async function lighten(f, progress = () => {}) {
  preparing.set(f.path, progress);
  try { const got = await window.bridge?.media?.lighten?.(f.path); if (!got?.url) throw new Error("This file can't be read here."); files.set(f.path, got); return got; } finally { preparing.delete(f.path); }
}

function elementInfo(url, kind) {
  return new Promise((resolve, reject) => {
    const el = document.createElement(kind);
    el.preload = 'metadata'; el.muted = true; el.src = url;
    const end = (fn, v) => { fn(v); el.removeAttribute('src'); el.load(); };
    el.onloadedmetadata = () => end(resolve, { width: el.videoWidth || 0, height: el.videoHeight || 0, duration: Number.isFinite(el.duration) ? el.duration : 0 });
    el.onerror = () => end(reject, new Error("This file can't be read here."));
  });
}

async function probe(f, progress) {
  if (f.foreign) f = await lighten(f, progress);
  try { return await probeAs(f); } catch (err) { if (f.copy) throw err; return probeAs(await lighten(f, progress).catch(() => { throw err; })); }
}
// A GIF or WebP that moves.
async function moves(f) {
  if (!/gif|webp/.test(f.type) || !window.ImageDecoder) return false;
  const d = new ImageDecoder({ type: f.type, data: (await fetch(f.url)).body }); try { await d.completed; return (d.tracks.selectedTrack?.frameCount || 1) > 1; } catch { return false; } finally { d.close(); }
}
async function probeAs(f) {
  const type = f.type.split('/')[0], url = f.url;
  if (type === 'image' && !f.copy && window.bridge?.media?.lighten && await moves(f)) { const c = await lighten(f).catch(() => null); if (c) return probeAs(c); }
  if (type === 'image') {
    const im = new Image();
    im.src = url;
    await im.decode();
    return { kind: 'image', width: im.naturalWidth, height: im.naturalHeight, length: 0 };
  }
  let pictures = false;
  if (/mp4|quicktime|matroska|video\/webm/.test(f.type)) {
    try {
      const ix = /matroska|webm/.test(f.type) ? fromMatroska((await window.bridge.media.index(f.path)) || { tracks: [] }) : await readIndex((a, b) => range(url, a, b), f.size || f.bytes);
      pictures = !!ix.video;
      const { video, audio } = ix;
      if (video && !(video.codec && (await VideoDecoder.isConfigSupported(configOf(video))).supported)) throw new Error(`${video.type} pictures can't be decoded directly`);
      if (audio && !(audio.codec && (await AudioDecoder.isConfigSupported(soundConfig(audio))).supported)) ix.audioElsewhere = true;
      if (video || audio) {
        const turned = video && video.rotation % 180;
        return { kind: video ? 'video' : 'audio', index: ix, width: video ? (turned ? video.height : video.width) : 0, height: video ? (turned ? video.width : video.height) : 0,
          length: ticks(!video || audio?.duration > video.duration + 0.25 ? audio.duration : video.duration), fps: video ? video.samples.n / Math.max(0.001, video.duration) : 0, sound: !!audio };
      }
    } catch (err) { console.info(`${f.name}: ${err.message}; reading it through the browser's player.`); }
  }
  const e = await elementInfo(url, type === 'audio' ? 'audio' : 'video');
  if (pictures && !e.width) throw new Error('Its pictures can\'t be read here.');
  return { kind: e.width ? 'video' : 'audio', width: e.width, height: e.height, length: ticks(e.duration), fps: e.width ? 30 : 0, sound: true };
}
const configOf = (v) => ({ codec: v.codec, codedWidth: v.width, codedHeight: v.height, ...(v.description && { description: v.description }) });
const soundConfig = (a) => ({ codec: a.codec, sampleRate: a.rate, numberOfChannels: a.channels, ...(a.description && { description: a.description }) });

export function infoOf(m) {
  if (!known.has(keyOf(m))) {
    const f = files.get(m.path);
    if (!f?.url) return Promise.reject(new Error(`${m.name} is missing.`));
    known.set(keyOf(m), probe(f).catch((err) => { known.delete(keyOf(m)); throw err; }));
  }
  return known.get(keyOf(m));
}

// Adds files to the project. Returns the media, those already there included.
export async function importFiles(granted) {
  const list = granted.filter((x) => x?.url || x?.foreign), { busy, working } = await import('./loading.js');
  // One that needs a copy made shows how far it has got.
  return list.some((f) => !f.url || /quicktime|gif|webp/.test(f.type)) && !busy() ? working('Importing', (job) => bringIn(list, job)) : bringIn(list, { progress() {}, cancelled: () => false });
}
// A project of one file, as it is: to export it as something else.
export async function projectOf(f, progress = () => {}) {
  files.set(f.path, f);
  const info = await probe(f, progress), p = newProject(), m = asMedia('m1', files.get(f.path) || f, info);
  known.set(keyOf(m), Promise.resolve(info));
  Object.assign(p, { name: f.name.replace(/\.[^.]*$/, ''), media: [m], next: 100, ...(m.width && { size: [m.width, m.height] }), ...(m.fps && { rate: nameRate(m.fps) }) });
  const t = p.tracks.find((x) => x.kind === (m.kind === 'audio' ? 'audio' : 'video'));
  t.clips.push(newClip({ id: 'c99', kind: 'media', name: f.name, media: 'm1', at: 0, in: 0, length: m.length || ticks(5) }));
  return p;
}
const asMedia = (id, f, info) => ({ id, path: f.path, name: f.name, bytes: f.bytes, modified: f.modified, kind: info.kind, width: info.width, height: info.height, length: info.length, fps: info.fps || 0, sound: !!info.sound });
async function bringIn(list, job) {
  const out = [], failed = [];
  for (const f of list) {
    if (job.cancelled()) break;
    files.set(f.path, f);
    const have = ed.project.media.find((m) => m.path === f.path);
    if (have) { out.push(have); continue; }
    try {
      const info = await probe(f, (v) => job.progress(v, f.name));
      checkpoint('Import');
      const m = asMedia(nextId(ed.project, 'm'), f, info);
      known.set(keyOf(m), Promise.resolve(info));
      ed.project.media.push(m);
      out.push(m);
      changed('doc');
    } catch (err) { failed.push(`${f.name}: ${err.message}`); }
  }
  if (failed.length) { const { tell } = await import('./dialog.js'); tell('Not imported', failed); }
  return out;
}
export async function relink(m, f) {
  const info = await probe(f);
  if (info.kind !== m.kind) throw new Error(`${f.name} is ${info.kind}, and ${m.name} was ${m.kind}.`);
  checkpoint('Relink');
  files.set(f.path, f); forget(m);
  Object.assign(m, { path: f.path, bytes: f.bytes, modified: f.modified, width: info.width, height: info.height, length: info.length, fps: info.fps || 0, sound: !!info.sound });
  known.set(keyOf(m), Promise.resolve(info));
  changed('doc'); changed('media');
}

// ---------- pictures ----------
const KEEP_BACK = 2, KEEP_ON = 4;
// Going backwards: this many pictures are kept from each run up to where it is, or every one would need the run again.
const backBy = (v) => Math.max(4, Math.min(24, Math.floor(4e8 / (v.width * v.height * 4 || 8e6))));

// One place in one file, decoding forwards from the last whole picture.
const AHEAD = 4;
class DecodedReader {
  constructor(m, info) {
    this.m = m; this.v = info.index.video; this.rotation = this.v.rotation;
    const s = this.v.samples;
    this.order = Array.from({ length: s.n }, (_, i) => i).sort((a, b) => s.cts[a] - s.cts[b]);   // shown order -> stored order
    this.shown = new Map(this.order.map((stored, i) => [Math.round((s.cts[stored] * 1e6) / this.v.timescale), i]));
    this.frames = new Map(); this.fed = -1; this.fresh = true; this.want = 0; this.out = -1; this.chain = Promise.resolve(); this.buf = null; this.wake = null; this.failed = null; this.past = new Map(); this.saving = null;
  }
  indexAt(sec) {
    const s = this.v.samples, want = sec * this.v.timescale + this.v.start + 0.5;
    let lo = 0, hi = this.order.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s.cts[this.order[mid]] <= want) lo = mid; else hi = mid - 1; }
    return lo;
  }
  get(sec, offset = 0) {
    const i = Math.max(0, Math.min(this.order.length - 1, this.indexAt(sec) + offset));
    const job = this.chain.then(() => this.load(i, offset === 0));
    // The next few are decoded before they are asked for, so playing isn't held up by one slow picture.
    this.chain = job.then(() => (offset ? null : this.ahead(i))).catch(() => {});
    return job;
  }
  async ahead(i) {
    const last = this.order[Math.min(this.order.length - 1, i + AHEAD)];
    while (!this.closed && !this.fresh && !this.ending && !this.failed && this.want === i && this.fed < last && this.decoder.decodeQueueSize < 6) await this.feed();
  }
  start() {
    this.decoder = new VideoDecoder({
      output: (f) => {
        const i = this.shown.get(f.timestamp);
        if (i !== undefined) this.out = i;
        if (i !== undefined && this.saving && i >= this.saving[0] && i <= this.saving[1] && !this.past.has(i)) this.past.set(i, createImageBitmap(f));
        if (i === undefined || i < this.want - KEEP_BACK || this.frames.has(i)) f.close(); else this.frames.set(i, f);
        this.wake?.();
      },
      error: (err) => { this.failed = err; this.wake?.(); },
    });
    this.decoder.configure({ ...configOf(this.v), ...(this.software && { hardwareAcceleration: 'prefer-software' }) });
    this.fresh = true; this.failed = null; this.ending = null;
  }
  // Has the decoder give out all it was fed. Not awaited: it has only so many
  // pictures to give, and with those kept here it waits for one back for ever.
  finish() {
    const me = this.ending = {};
    this.decoder.flush().then(() => { if (this.ending === me) { this.ending = null; this.fresh = true; } }, (e) => { if (this.ending === me) { this.ending = null; this.failed = e; } }).then(() => this.wake?.());
  }
  forget() { for (const b of this.past.values()) b.then((x) => x.close(), () => {}); this.past.clear(); }
  drop(test) { for (const [i, f] of this.frames) if (test(i)) { f.close(); this.frames.delete(i); } }
  async load(i, main) {
    if (this.closed) throw new Error('Closed');
    if (this.past.has(i)) { if (main) { this.last = i; for (const [k, b] of this.past) if (k > i + 1) { this.past.delete(k); b.then((x) => x.close(), () => {}); } } return this.past.get(i); }
    // The second step back in a row: this run is kept.
    if (main) { const back = this.last !== undefined && i < this.last && this.last - i < 12; this.saving = back ? [i - backBy(this.v), i] : null; if (!back) this.forget(); this.last = i; }
    if (main) { this.want = i; this.drop((k) => k < i - KEEP_BACK || k > i + KEEP_ON); }
    if (this.frames.has(i)) return this.frames.get(i);
    const s = this.v.samples, target = this.order[i];
    let key = target;
    while (key > 0 && !s.key[key]) key--;
    if (!this.decoder || this.decoder.state !== 'configured') this.start();
    // Elsewhere: start again from the whole picture before it.
    if ((this.fed >= target && i <= this.out) || key > this.fed + 1 || this.fresh || (this.ending && target > this.fed)) { this.out = -1; this.ending = null; this.decoder.reset(); this.decoder.configure({ ...configOf(this.v), ...(this.software && { hardwareAcceleration: 'prefer-software' }) }); this.fed = key - 1; this.fresh = false; }
    for (let guard = Date.now() + 8000; !this.frames.has(i);) {
      if (this.failed || Date.now() > guard) {
        if (this.software) throw this.failed || new Error(`${this.m.name} stopped decoding.`);
        this.software = true;   // the graphics card gave up: the processor takes over
        this.drop(() => true);
        try { this.decoder.close(); } catch { /* gone */ }
        this.start();
        return this.load(i, main);
      }
      if (this.fresh) throw new Error('That picture is missing from the file.');   // all given out, and it wasn't there
      if (!this.ending && (this.fed + 1 >= s.n || this.fed > target + 24)) this.finish();
      if (this.ending) { await new Promise((r) => { const t = setTimeout(r, 20); this.wake = () => { clearTimeout(t); r(); }; }); continue; }
      if (this.decoder.decodeQueueSize < 6) await this.feed(); else await new Promise((r) => { const t = setTimeout(r, 20); this.wake = () => { clearTimeout(t); r(); }; });
      if (this.fed >= target) await new Promise((r) => { const t = setTimeout(r, 4); this.wake = () => { clearTimeout(t); r(); }; });
    }
    return this.frames.get(i);
  }
  async feed() {
    const s = this.v.samples, i = this.fed + 1, a = s.offset[i], b = a + s.size[i];
    if (!this.buf || a < this.buf.from || b > this.buf.from + this.buf.data.length) this.buf = { from: a, data: await range(urlOf(this.m), a, Math.max(b, Math.min(files.get(this.m.path)?.size || this.m.bytes, a + (1 << 21)))) };
    if (this.closed) return;
    this.decoder.decode(new EncodedVideoChunk({ type: s.key[i] ? 'key' : 'delta', timestamp: Math.round((s.cts[i] * 1e6) / this.v.timescale), duration: Math.round((s.dur[i] * 1e6) / this.v.timescale), data: this.buf.data.subarray(a - this.buf.from, b - this.buf.from) }));
    this.fed = i;
  }
  close() { this.closed = true; this.forget(); this.drop(() => true); this.buf = null; if (this.decoder && this.decoder.state !== 'closed') this.decoder.close(); }
}

class ElementReader {
  constructor(m) {
    this.m = m; this.rotation = 0; this.el = document.createElement('video');
    this.el.muted = true; this.el.preload = 'auto'; this.el.src = urlOf(m);
    this.ready = new Promise((ok, no) => { this.el.onloadeddata = ok; this.el.onerror = () => no(new Error(`${m.name} can't be read.`)); });
    this.chain = Promise.resolve();
  }
  get(sec, offset = 0) {
    if (offset) return Promise.resolve(null);   // no neighbours this way
    const job = this.chain.then(async () => {
      await this.ready;
      const at = Math.max(0, Math.min(sec + 0.001, (this.el.duration || 0) - 0.001));
      if (Math.abs(this.el.currentTime - at) > 0.002) {
        await new Promise((r) => { const t = setTimeout(r, 4000); this.el.onseeked = () => { clearTimeout(t); r(); }; this.el.currentTime = at; });
      }
      return this.el;
    });
    this.chain = job.catch(() => {});
    return job;
  }
  close() { this.el.removeAttribute('src'); this.el.load(); }
}

const stills = new Map();   // keyOf(media) -> Promise<ImageBitmap>
function still(m) {
  if (!stills.has(keyOf(m))) {
    stills.set(keyOf(m), fetch(urlOf(m)).then((r) => r.blob()).then(async (b) => {
      if (!/svg/.test(b.type)) return createImageBitmap(b);
      const im = new Image();
      im.src = urlOf(m);
      await im.decode();
      return createImageBitmap(im, { resizeWidth: m.width, resizeHeight: m.height });
    }).catch((e) => { stills.delete(keyOf(m)); throw e; }));
    if (stills.size > 40) { const old = stills.keys().next().value; stills.get(old).then((x) => x.close(), () => {}); stills.delete(old); }
  }
  return stills.get(keyOf(m));
}

// The pictures one viewer needs: the preview has one, each export its own.
export class Pictures {
  constructor(limit = 6) { this.readers = new Map(); this.limit = limit; this.spare = new Map(); this.held = new Set(); }
  // The clips one frame is made of: none of them is put away for another, however many there are.
  hold(keys) { this.held = new Set(keys); }
  // The picture of m at sec, for the clip (or other place) key. offset: that many pictures on.
  async get(key, m, sec, offset = 0) {
    if (m.kind === 'image') return { image: await still(m), rotation: 0 };
    let r = this.readers.get(key);
    if (!r || r.m !== m || r.closed) {
      const info = await infoOf(m);
      r?.close();
      r = this.readers.get(key);
      if (!r || r.m !== m || r.closed) r = info.index?.video ? new DecodedReader(m, info) : new ElementReader(m);
    }
    this.readers.delete(key); this.readers.set(key, r);
    for (const [old, x] of this.readers) { if (this.readers.size <= this.limit) break; if (old !== key && !this.held.has(old)) { x.close(); this.readers.delete(old); } }
    const image = await r.get(sec, offset);
    return image && { image, rotation: r.rotation };
  }
  has(key) { return this.readers.has(key); }
  // A second place in the same file, got ready while the first is still in use:
  // turn() puts it in the first one's place, so going round doesn't wait for it.
  async ready(key, m, sec) {
    if (m.kind === 'image') { await still(m); return; }
    const had = this.spare.get(key);
    if (had?.m === m && had.sec === sec) return;
    had?.r?.close();
    const s = { m, sec, r: null }; this.spare.set(key, s);
    const info = await infoOf(m);
    if (this.spare.get(key) !== s) return;
    s.r = info.index?.video ? new DecodedReader(m, info) : new ElementReader(m);
    await s.r.get(sec);
  }
  turn() { for (const [key, s] of this.spare) if (s.r) { this.readers.get(key)?.close(); this.readers.delete(key); this.readers.set(key, s.r); } this.spare.clear(); }
  unready() { for (const s of this.spare.values()) s.r?.close(); this.spare.clear(); }
  close() { this.unready(); for (const r of this.readers.values()) r.close(); this.readers.clear(); }
}

// ---------- sound ----------
const blocks = new Map();   // `${keyOf(media)}:${second}` -> Promise<[L, R]> of RATE samples each
const whole = new Map();    // keyOf(media) -> Promise<AudioBuffer>, for what has no index
const MAX_WHOLE = 400 * 1024 * 1024;

function wholeSound(m) {
  if (!whole.has(keyOf(m))) {
    whole.set(keyOf(m), (async () => {
      if (m.bytes > MAX_WHOLE) throw new Error(`${m.name} is too big for its sound to be read this way.`);
      const data = await (await fetch(urlOf(m))).arrayBuffer();
      return new OfflineAudioContext(2, 1, RATE).decodeAudioData(data);
    })());
    if (whole.size > 12) whole.delete(whole.keys().next().value);
  }
  return whole.get(keyOf(m));
}

async function decodeSecond(m, a, n) {
  const L = new Float32Array(RATE), R = new Float32Array(RATE), s = a.samples, scale = a.timescale;
  const from = n * scale + a.start, to = from + scale;
  let i = 0, hi = s.n;
  while (i < hi) { const mid = (i + hi) >> 1; if (s.cts[mid] + s.dur[mid] <= from) i = mid + 1; else hi = mid; }
  if (i >= s.n) return [L, R];
  i = Math.max(0, i - 3);   // a coded piece needs those before it
  let j = i;
  while (j < s.n && s.cts[j] < to + scale / 50) j++;
  const src = Math.round(a.rate * 1.3) + 8192, l = new Float32Array(src), r = new Float32Array(src);
  let base = null, failed = null;
  const dec = new AudioDecoder({
    output(d) {
      const at = Math.round((d.timestamp / 1e6) * d.sampleRate);
      base ??= at;
      for (let c = 0; c < Math.min(2, d.numberOfChannels); c++) {
        const part = new Float32Array(d.numberOfFrames);
        d.copyTo(part, { planeIndex: c, format: 'f32-planar' });
        const o = at - base;
        if (o >= 0 && o < src) (c ? r : l).set(part.subarray(0, src - o), o);
      }
      if (d.numberOfChannels === 1) r.set(l);
      d.close();
    },
    error(e) { failed = e; },
  });
  dec.configure(soundConfig(a));
  const lo = s.offset[i], last = j - 1, near = s.offset[last] + s.size[last] - lo;
  const data = near > 0 && near < 8 << 20 ? await range(urlOf(m), lo, lo + near) : null;
  for (let k = i; k < j; k++) {
    const bytes = data && s.offset[k] >= lo && s.offset[k] + s.size[k] <= lo + near ? data.subarray(s.offset[k] - lo, s.offset[k] - lo + s.size[k]) : await range(urlOf(m), s.offset[k], s.offset[k] + s.size[k]);
    dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round((s.cts[k] / scale) * 1e6), duration: Math.round((s.dur[k] / scale) * 1e6), data: bytes }));
  }
  await dec.flush().catch((e) => { failed = e; });
  if (dec.state !== 'closed') dec.close();
  if (failed) throw failed;
  const off = (from / scale) * a.rate - (base ?? 0), step = a.rate / RATE;
  for (let k = 0; k < RATE; k++) {
    const p = off + k * step, q = Math.floor(p), u = p - q;
    if (q < 0 || q + 1 >= src) continue;
    L[k] = l[q] + (l[q + 1] - l[q]) * u; R[k] = r[q] + (r[q + 1] - r[q]) * u;
  }
  return [L, R];
}
async function second(m, n) {
  const key = `${keyOf(m)}:${n}`;
  if (!blocks.has(key)) {
    blocks.set(key, (async () => {
      const info = await infoOf(m);
      if (info.index?.audio && !info.index.audioElsewhere) return decodeSecond(m, info.index.audio, n);
      const b = await wholeSound(m), L = new Float32Array(RATE), R = new Float32Array(RATE);
      if (n * RATE < b.length) { L.set(b.getChannelData(0).subarray(n * RATE, (n + 1) * RATE)); R.set(b.getChannelData(b.numberOfChannels > 1 ? 1 : 0).subarray(n * RATE, (n + 1) * RATE)); }
      return [L, R];
    })().catch((e) => {
      // The browser's player doesn't say whether a file has sound: now it is known.
      if (m.sound && m.kind === 'video' && !whole.has(`${keyOf(m)}!`)) { whole.set(`${keyOf(m)}!`, null); m.sound = false; changed('style'); } else if (m.sound) console.warn(`No sound from ${m.name}: ${e.message}`); return [new Float32Array(RATE), new Float32Array(RATE)]; }));
    if (blocks.size > 90) blocks.delete(blocks.keys().next().value);
  }
  return blocks.get(key);
}
// count samples from sec, at speed: [L, R].
export async function soundOf(m, sec, count, speed = 1) {
  const L = new Float32Array(count), R = new Float32Array(count);
  const first = sec * RATE, last = first + count * speed, got = new Map();
  for (let n = Math.max(0, Math.floor(first / RATE)); n <= Math.floor((last + 1) / RATE); n++) got.set(n, await second(m, n));
  const whole = speed === 1 && Math.abs(first - Math.round(first)) < 1e-3;
  for (let i = 0; i < count; i++) {
    const p = whole ? Math.round(first) + i : first + i * speed;
    if (p < 0) continue;
    const a = Math.floor(p), u = p - a, n = Math.floor(a / RATE), k = a - n * RATE, b = got.get(n);
    if (!b) continue;
    if (!u) { L[i] = b[0][k]; R[i] = b[1][k]; continue; }
    const c = k + 1 < RATE ? b : got.get(n + 1), q = k + 1 < RATE ? k + 1 : 0;
    L[i] = b[0][k] + ((c ? c[0][q] : 0) - b[0][k]) * u; R[i] = b[1][k] + ((c ? c[1][q] : 0) - b[1][k]) * u;
  }
  return [L, R];
}

// ---------- the timeline's small pictures and sound shapes ----------
const thumbs = new Map(), peaks = new Map();
let queue = [], sounds = [], working = false;   // small pictures wanted; seconds of sound wanted, none ever dropped
const small = new Pictures(1);
async function work() {
  if (working) return;
  working = true;
  while (queue.length || sounds.length) {
    // Playing comes first.
    if (ed.playing) { await new Promise((r) => setTimeout(r, 300)); continue; }
    // A picture, then a few seconds of sound, so neither waits for all of the other.
    await Promise.all([queue.pop(), ...sounds.splice(0, 4)].map(async (job) => { try { await job?.(); } catch { /* shown without */ } }));
    await new Promise((r) => setTimeout(r));
  }
  working = false;
}
let told = 0;
// Not put off by the next one: a long file is drawn as it is read.
const tellSoon = () => { told ||= setTimeout(() => { told = 0; changed('thumbs'); }, 80); };
// A small picture of m near sec, or null until it is made.
export function thumb(m, sec) {
  if (m.kind === 'audio' || !urlOf(m)) return null;
  const step = m.kind === 'image' ? 1e9 : Math.max(1, Math.ceil(m.length / TICKS / 240)), n = Math.floor(sec / step), key = `${keyOf(m)}:${n}`;
  if (thumbs.has(key)) return thumbs.get(key);
  thumbs.set(key, null);
  if (thumbs.size > 600) thumbs.delete(thumbs.keys().next().value);
  queue.push(async () => {
    const got = await small.get('thumb', m, m.kind === 'image' ? 0 : n * step), c = document.createElement('canvas');
    c.height = 72; c.width = Math.max(8, Math.round((72 * m.width) / Math.max(1, m.height)));
    drawTurned(c.getContext('2d'), got, c.width, c.height);
    thumbs.set(key, c);
    tellSoon();
  });
  queue.at(-1).key = key;
  if (queue.length > 200) thumbs.delete(queue.shift().key);   // asked for again when it is next in sight
  work();
  return null;
}
// Loudest of each hundredth of a second, filled in second by second.
export function peaksOf(m) {
  if (!m.sound && m.kind !== 'audio') return null;
  let p = peaks.get(keyOf(m));
  if (!p) {
    const n = Math.ceil(m.length / TICKS) || 1;
    p = { data: new Float32Array(n * 100), asked: new Uint8Array(n) };
    peaks.set(keyOf(m), p);
  }
  return p;
}
export function wantPeaks(m, from, to) {
  const p = peaksOf(m);
  if (!p || !urlOf(m)) return p;
  const now = [];
  for (let n = Math.max(0, Math.floor(from)); n < Math.min(p.asked.length, Math.ceil(to)); n++) {
    if (p.asked[n]) continue;
    p.asked[n] = 1;
    now.push(async () => {
      const [L, R] = await second(m, n);
      for (let i = 0; i < 100; i++) { let top = 0; for (let k = i * 480; k < (i + 1) * 480; k += 2) top = Math.max(top, Math.abs(L[k]), Math.abs(R[k])); p.data[n * 100 + i] = top; }
      tellSoon();
    });
  }
  if (now.length) sounds.unshift(...now);   // what is in sight now comes first
  work();
  return p;
}
function forget(m) {
  const id = keyOf(m);
  for (const map of [thumbs, blocks]) for (const k of [...map.keys()]) if (k.startsWith(`${id}:`)) map.delete(k);
  peaks.delete(id); whole.delete(id); stills.delete(id);
}

// Draws a picture filling w by h, turned as the file says it should be.
export function drawTurned(ctx, got, w, h) {
  if (!got) return;
  const { image, rotation } = got;
  if (!rotation) { ctx.drawImage(image, 0, 0, w, h); return; }
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  if (rotation % 180) ctx.drawImage(image, -h / 2, -w / 2, h, w); else ctx.drawImage(image, -w / 2, -h / 2, w, h);
  ctx.restore();
}
