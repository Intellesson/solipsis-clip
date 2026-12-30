// The sound at a time, for the player and the exports alike: Mix gives any
// stretch as two channels at 48 kHz. Clips' levels, fades and transitions,
// then their sound effects, then the track's level and place, then the master.

import * as registry from './registry.js';
import { RATE, soundOf } from './media.js';
import { endOf, mediaOf, valueAt, isAnimated, hasSound, insideOf } from './model.js';
import { ticks, secs, TICKS } from './time.js';

const STEP = 64;   // samples between one look at a changing level and the next
export const dbOf = (gain) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);
export const gainOf = (db) => (db <= -60 ? 0 : 10 ** (db / 20));
const silence = (t) => t.muted;
// A pre-comp's sound: its tracks mixed as a project's are, at any speed. What
// was read past the end of a piece is kept, so the next carries straight on.
class Inner {
  constructor() { this.mix = new Mix(null); this.from = 0; this.L = this.R = new Float32Array(0); }
  async take(p, sample, count, speed) {
    const whole = speed === 1, first = whole ? Math.round(sample) : sample, base = Math.floor(first), n = whole ? count : Math.ceil(count * speed) + 2, had = this.from + this.L.length;
    const kept = base >= this.from && base <= had ? had - base : 0, L = new Float32Array(Math.max(n, kept)), R = new Float32Array(L.length);
    if (kept) { L.set(this.L.subarray(base - this.from)); R.set(this.R.subarray(base - this.from)); }
    if (n > kept) { this.mix.p = p; const [l, r] = await this.mix.take(base + kept, n - kept); L.set(l, kept); R.set(r, kept); }
    Object.assign(this, { from: base, L, R });
    if (whole) return [L.slice(0, count), R.slice(0, count)];
    const x = new Float32Array(count), y = new Float32Array(count);
    for (let i = 0; i < count; i++) { const at = first - base + i * speed, a = Math.floor(at), u = at - a; x[i] = L[a] + (L[a + 1] - L[a]) * u; y[i] = R[a] + (R[a + 1] - R[a]) * u; }
    return [x, y];
  }
}

export class Mix {
  constructor(project) { this.p = project; this.states = new Map(); this.inner = new Map(); this.next = -1; this.levels = new Map(); }
  // count samples from the sample number from.
  async take(from, count) {
    const p = typeof this.p === 'function' ? this.p() : this.p;
    if (from !== this.next) { this.states.clear(); this.inner.clear(); }   // a jump: echoes and filters start afresh
    this.next = from + count;
    const L = new Float32Array(count), R = new Float32Array(count), solo = p.tracks.some((t) => t.solo && t.clips.some((c) => hasSound(p, c) || c.kind === 'audio'));
    const a = Math.round((from / RATE) * TICKS), b = Math.round(((from + count) / RATE) * TICKS);
    const levels = new Map();
    for (const track of p.tracks) {
      if (silence(track) || (solo && !track.solo)) continue;
      const l = new Float32Array(count), r = new Float32Array(count);
      let any = false;
      for (const c of track.clips) {
        const m = mediaOf(p, c), after = track.clips.find((x) => x.at === endOf(c) && x.transIn), end = endOf(c) + (after ? after.transIn.length : 0);
        if (!hasSound(p, c) || c.at >= b || end <= a) continue;
        any = await this.clip(p, track, c, m, from, count, l, r, end, after) || any;
      }
      if (!any) { levels.set(track.id, 0); continue; }
      const gl = track.gain * Math.min(1, 1 - track.pan), gr = track.gain * Math.min(1, 1 + track.pan);
      let top = 0;
      for (let i = 0; i < count; i++) { L[i] += l[i] *= gl; R[i] += r[i] *= gr; top = Math.max(top, Math.abs(l[i]), Math.abs(r[i])); }
      levels.set(track.id, top);
    }
    let top = 0;
    for (let i = 0; i < count; i++) { L[i] *= p.master; R[i] *= p.master; top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); }
    levels.set('master', top);
    this.levels = levels;
    return [L, R];
  }
  // A clip whose time is bent (slowed, stopped, backwards): read plainly, then
  // played along the curve. Too fast or stopped, it is silent.
  async bent(p, c, m, first, count) {
    const n = Math.ceil(count / STEP) + 1, at = new Float64Array(n), x = new Float32Array(count), y = new Float32Array(count);
    for (let i = 0; i < n; i++) at[i] = secs(valueAt(c.time, ticks((first + i * STEP) / RATE))) * RATE;
    const lo = Math.floor(Math.min(...at)), hi = Math.ceil(Math.max(...at)) + 2;
    if (hi - lo > count * 8 + 8 || hi - lo < 4) return [x, y];
    const [L, R] = c.comp ? await this.inner.get(c.id).take(insideOf(p, c), lo, hi - lo, 1) : await soundOf(m, lo / RATE, hi - lo, 1);
    for (let i = 0; i < count; i++) {
      const k = Math.floor(i / STEP), rate = Math.abs(at[k + 1] - at[k]) / STEP, q = at[k] + (at[k + 1] - at[k]) * ((i % STEP) / STEP) - lo, f = Math.floor(q), u = q - f, g = Math.min(1, rate * 12);
      x[i] = (L[f] + (L[f + 1] - L[f]) * u) * g; y[i] = (R[f] + (R[f + 1] - R[f]) * u) * g;
    }
    return [x, y];
  }
  async clip(p, track, c, m, from, count, l, r, end, after) {
    const start = Math.round(secs(c.at) * RATE), stop = Math.round(secs(end) * RATE), a = Math.max(0, start - from), b = Math.min(count, stop - from);
    if (b <= a) return false;
    if (c.comp && !this.inner.has(c.id)) this.inner.set(c.id, new Inner());
    const [x, y] = c.time !== undefined ? await this.bent(p, c, m, from + a - start, b - a) : c.comp ? await this.inner.get(c.id).take(insideOf(p, c), secs(c.in) * RATE + (from + a - start) * c.speed, b - a, c.speed) : await soundOf(m, secs(c.in) + ((from + a - start) / RATE) * c.speed, b - a, c.speed);
    const list = c.effects.filter((e) => e.on && registry.audioEffects.has(e.kind));
    const at = (i) => ticks((from + a + i - start) / RATE);
    for (const e of list) {
      const def = registry.audioEffects.get(e.kind), key = `${c.id}:${e.id}`;
      if (!this.states.has(key)) this.states.set(key, def.make(RATE));
      try { this.states.get(key).process(x, y, Object.fromEntries(Object.keys(def.params || {}).map((n) => [n, valueAt(e.params[n] ?? def.params[n].value, at(0))]))); } catch (err) { console.error(`${def.name}:`, err); }
    }
    const moving = isAnimated(c.gain) || isAnimated(c.pan), into = c.transIn?.length || 0, before = into && track.clips.some((o) => endOf(o) === c.at);
    let gl = 0, gr = 0;
    for (let i = 0; i < b - a; i++) {
      if (i % STEP === 0) {
        const t = at(i);
        if (moving || !i) { const g = valueAt(c.gain, t), pan = valueAt(c.pan, t); gl = g * Math.min(1, 1 - pan); gr = g * Math.min(1, 1 + pan); }
      }
      const t = ((from + a + i - start) / RATE) * TICKS;
      let f = 1;
      if (c.fadeIn && t < c.fadeIn) f *= t / c.fadeIn;
      if (c.fadeOut && t > c.length - c.fadeOut) f *= Math.max(0, (c.length - t) / c.fadeOut);
      if (into && t < into) f *= before ? Math.sin((t / into) * Math.PI / 2) : t / into;
      if (after && t > c.length) f *= Math.cos(((t - c.length) / after.transIn.length) * Math.PI / 2);
      else if (c.transOut && !after && t > c.length - c.transOut.length) f *= Math.max(0, (c.length - t) / c.transOut.length);
      l[a + i] += x[i] * gl * f; r[a + i] += y[i] * gr * f;
    }
    return true;
  }
}
