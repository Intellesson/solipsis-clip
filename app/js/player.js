// Playing: the sound's clock leads, the picture is drawn for whatever time that
// says and skips when it is late. Sound is mixed a quarter of a second at a
// time by mixer.js, exactly as an export mixes it, and lined up ahead.

import { ed, changed, setTime, endTime, onChange } from './editor.js';
import { Mix } from './mixer.js';
import { RATE } from './media.js';
import { ticks, secs, snapFrame, frameTicks } from './time.js';

const PIECE = 12000, AHEAD = 0.6;
let ctx = null, mix = null, from = 0, startedAt = 0, nextSample = 0, run = 0, sources = new Set(), level = [], speed = 1;
export const now = () => (ed.playing ? from + ticks(Math.max(0, ctx.currentTime - startedAt - (ctx.outputLatency || 0)) * speed) : ed.t);
export const meters = () => { const t = ctx?.currentTime || 0; while (level.length > 1 && level[1].at <= t) level.shift(); return ed.playing && level[0]?.at <= t ? level[0].levels : new Map(); };
export const looping = () => !!ed.loop;

async function fill(mine) {
  while (mine === run) {
    const at = startedAt + (nextSample - Math.round(secs(from) * RATE)) / RATE;
    if (at - ctx.currentTime > AHEAD) { await new Promise((r) => setTimeout(r, 40)); continue; }
    const [L, R] = await mix.take(nextSample, PIECE), levels = mix.levels;
    if (mine !== run) return;
    const b = ctx.createBuffer(2, PIECE, RATE), s = ctx.createBufferSource();
    b.copyToChannel(L, 0); b.copyToChannel(R, 1);
    s.buffer = b;
    s.connect(ctx.destination);
    const late = ctx.currentTime - at;
    if (late < PIECE / RATE) { s.start(Math.max(at, ctx.currentTime), Math.max(0, late)); sources.add(s); s.onended = () => sources.delete(s); }
    level.push({ at, levels });
    if (level.length > 40) level.shift();
    nextSample += PIECE;
  }
}
// Opening the sound device takes most of a second, so it is done before the first play.
const sound = () => { ctx ||= new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' }); return ctx.resume(); };
setTimeout(() => sound().catch(() => {}), 1000);
export async function play() {
  if (ed.playing) return;
  await sound();
  const end = stopAt(), begin = startAt();
  if (ed.t >= end - frameTicks(ed.project.rate) || ed.t < begin) setTime(begin);
  begun();
}
const startAt = () => (ed.range ? ed.range[0] : 0);
const stopAt = () => (ed.range ? ed.range[1] : endTime());
function begun() {
  mix = new Mix(() => ed.project);
  from = ed.t; nextSample = Math.round(secs(from) * RATE); level = [];
  startedAt = ctx.currentTime + 0.12;
  ed.playing = true;
  changed('play');
  fill(++run).catch((err) => { console.error('Sound stopped:', err); });
}
export function pause() {
  if (!ed.playing) return;
  const t = now();
  run++;
  for (const s of sources) { try { s.stop(); } catch { /* ended */ } }
  sources.clear();
  ed.playing = false;
  ed.t = snapFrame(Math.min(t, Math.max(0, endTime())), ed.project.rate);
  changed('play'); changed('time');
}
export const toggle = () => (ed.playing ? pause() : play());
// Asked for each picture drawn while playing: moves the playhead, or stops at the end.
export function tick() {
  if (!ed.playing) return ed.t;
  const t = now(), end = stopAt();
  if (t >= end) {
    if (ed.loop) { pause(); ed.t = startAt(); begun(); return ed.t; }
    pause(); ed.t = Math.max(0, snapFrame(end, ed.project.rate) - Math.round(frameTicks(ed.project.rate))); changed('time');
    return ed.t;
  }
  ed.t = Math.floor(t / frameTicks(ed.project.rate) + 1e-6) * frameTicks(ed.project.rate);
  ed.t = Math.round(ed.t);
  return ed.t;
}
// Going somewhere while playing carries on from there.
export function seek(t) {
  if (!ed.playing) { setTime(t); return; }
  pause(); setTime(t); begun();
}
// An edit while playing is heard from the next piece on.
let shape = 0;
onChange((k) => { if (k.has('open') || k.has('inside')) pause(); if (k.has('doc')) shape++; });
