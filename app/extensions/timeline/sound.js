// The shape of a clip's sound, on the clip and in Keyframe Rows' Waveform row.

import { TICKS } from '/js/time.js';
import { mediaOf, endOf } from '/js/model.js';
import { wantPeaks } from '/js/media.js';

// What is heard in a clip, a pre-comp's clips among it, in seconds on the timeline:
// [{ m, from, to, start, speed }], start being the second of the file heard at from.
export function soundIn(p, clip) {
  const out = [], walk = (c, k, o, lo, hi) => {
    const at = o + c.at * k, a = Math.max(lo, at), b = Math.min(hi, o + endOf(c) * k), n = k / c.speed, m = mediaOf(p, c);
    if (b <= a) return;
    if (c.comp) { for (const t of c.comp.tracks) if (!t.muted) for (const x of t.clips) walk(x, n, at - c.in * n, a, b); } else if (m?.sound) out.push({ m, from: a / TICKS, to: b / TICKS, start: (c.in + (a - at) / n) / TICKS, speed: 1 / n });
  };
  walk(clip, 1, 0, -Infinity, Infinity);
  return out;
}
// left, right: pixels; secAt(pixel) the time there, per the seconds in a pixel. Upwards from base, or
// both ways from it. Quiet sound is drawn taller than it is, or speech would hardly show.
export function drawSound(ctx, heard, { left, right, base, tall, secAt, per, both = false }) {
  const a = secAt(left), b = secAt(right), here = heard.filter((s) => s.to > a && s.from < b).map((s) => ({ ...s, data: wantPeaks(s.m, s.start + (Math.max(a, s.from) - s.from) * s.speed, s.start + (Math.min(b, s.to) - s.from) * s.speed)?.data })).filter((s) => s.data);
  for (let px = Math.floor(left); px < right; px++) {
    const t = secAt(px); let v = 0;
    for (const s of here) {
      if (t < s.from || t >= s.to) continue;
      const i = Math.floor((s.start + (t - s.from) * s.speed) * 100), to = Math.max(i + 1, Math.ceil((s.start + (t + per - s.from) * s.speed) * 100));
      for (let k = Math.max(0, i); k < to && k < s.data.length; k++) if (s.data[k] > v) v = s.data[k];
    }
    if (v < 0.002) continue;
    const h = Math.min(1, v ** 0.6) * tall;
    if (both) ctx.fillRect(px, base - h, 1, h * 2); else ctx.fillRect(px, base - h, 1, h);
  }
}
