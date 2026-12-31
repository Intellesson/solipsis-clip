// Playing: the sound's clock leads, the picture is drawn for whatever time that
// says and skips when it is late. Sound is mixed a quarter of a second at a
// time by mixer.js, exactly as an export mixes it, and lined up ahead.

import { ed, changed, setTime, endTime, onChange } from './editor.js';
import { Mix } from './mixer.js';
import { RATE } from './media.js';
import { ticks, secs, snapFrame, frameTicks } from './time.js';

const PIECE = 12000, AHEAD = 0.6;
let ctx = null, mix = null, nextSample = 0, nextAt = 0, run = 0, sources = new Set(), level = [];
// Going round has no gap: the sound of the next time round is lined up straight
// after this one's. laps: what is lined up, [{ at (the sound's clock), from (the
// time there), part }], the one playing first. test: stretches played round and
// round whatever Loop says (playRound()).
let laps = [], turns = 0, test = null;
const sampleOf = (t) => Math.round(secs(t) * RATE), clock = () => ctx.currentTime - (ctx.outputLatency || 0);
const parts = () => { const l = (test || (ed.loop ? [[startAt(), stopAt()]] : [])).filter(([a, b]) => sampleOf(b) > sampleOf(a)); return l.length ? l : null; };
function passed() { while (laps[1] && laps[1].at <= clock()) { laps.shift(); turns++; } return laps[0]; }
export const now = () => { if (!ed.playing) return ed.t; const l = passed(); return l.from + ticks(Math.max(0, clock() - l.at)); };
export const meters = () => { const t = ctx?.currentTime || 0; while (level.length > 1 && level[1].at <= t) level.shift(); return ed.playing && level[0]?.at <= t ? level[0].levels : new Map(); };
export const looping = () => !!test || !!ed.loop;
export const testing = () => test;
// How often it has gone round, and where it goes next: { t, left }, null if it just ends.
export const round = () => turns;
export function coming() { const list = ed.playing && parts(), i = list && laps[0].part % list.length; return list ? { t: list[(i + 1) % list.length][0], left: list[i][1] - ed.t } : null; }

async function fill(mine) {
  while (mine === run) {
    const at = nextAt;
    if (at - ctx.currentTime > AHEAD) { await new Promise((r) => setTimeout(r, 40)); continue; }
    const list = parts(), part = list && laps.at(-1).part % list.length, stop = list ? sampleOf(list[part][1]) : Infinity;
    if (Math.abs(nextSample - stop) <= 1) { const to = (part + 1) % list.length; nextSample = sampleOf(list[to][0]); laps.push({ at, from: list[to][0], part: to }); continue; }
    const count = nextSample < stop ? Math.min(PIECE, stop - nextSample) : PIECE;
    const [L, R] = await mix.take(nextSample, count), levels = mix.levels;
    if (mine !== run) return;
    const b = ctx.createBuffer(2, count, RATE), s = ctx.createBufferSource();
    b.copyToChannel(L, 0); b.copyToChannel(R, 1);
    s.buffer = b;
    s.connect(ctx.destination);
    const late = ctx.currentTime - at;
    if (late < count / RATE) { s.start(Math.max(at, ctx.currentTime), Math.max(0, late)); sources.add(s); s.onended = () => sources.delete(s); }
    level.push({ at, levels });
    if (level.length > 40) level.shift();
    nextSample += count; nextAt = at + count / RATE;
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
// Plays these stretches, [[from, to], …], round and round until it is stopped.
export async function playRound(list) {
  if (ed.playing) pause();
  await sound();
  if (ed.playing) pause();
  setTime(list[0][0]); test = list;
  begun();
}
const startAt = () => (ed.range ? ed.range[0] : 0);
const stopAt = () => (ed.range ? ed.range[1] : endTime());
function begun() {
  mix = new Mix(() => ed.project);
  nextSample = sampleOf(ed.t); level = [];
  nextAt = ctx.currentTime + 0.12;
  laps = [{ at: nextAt, from: ed.t, part: 0 }];
  ed.playing = true;
  changed('play');
  fill(++run).catch((err) => { console.error('Sound stopped:', err); });
}
export function pause() {
  if (!ed.playing) return;
  const t = now();
  run++; test = null;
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
  const t = now(), list = parts(), end = list ? list[laps[0].part % list.length][1] : stopAt();
  if (t >= end) {
    if (laps.length > 1) { ed.t = Math.max(0, snapFrame(end, ed.project.rate) - Math.round(frameTicks(ed.project.rate))); return ed.t; }   // the next time round is about to be heard
    if (list) { const was = test; pause(); test = was; ed.t = list[0][0]; begun(); return ed.t; }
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
