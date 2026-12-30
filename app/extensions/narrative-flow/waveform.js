/*
 * waveform.js - draws a min/max audio trace onto a canvas. Shared by the
 * Compile tab and NarrativeFlow so both place a peak at the same spot. The caller
 * passes the colour, since only it knows which surface it draws on.
 */

// Cap on canvas width: past a few thousand columns there is no more detail to
// show, and a deep zoom would otherwise request a huge canvas per clip.
export const MAX_WAVE_W = 4000;

// `gain` scales only the drawing; `off`/`dur` pick a window in seconds (`dur`
// null = to the end) so a trimmed piece needs no sliced buffer.
export function drawWave(canvas, data, fs, { gain = 1, off = 0, dur = null, colour } = {}) {
  const w = canvas.width; const h = canvas.height;
  if (!w || !h || !data || !data.length) return;
  const cx = canvas.getContext('2d');
  cx.clearRect(0, 0, w, h);
  const base = Math.max(0, Math.floor((off || 0) * fs));
  const n = dur != null ? Math.max(1, Math.floor(dur * fs)) : (data.length - base);
  const end = Math.min(data.length, base + n);
  const mid = h / 2;
  cx.fillStyle = colour || 'rgba(255,255,255,0.5)';
  for (let x = 0; x < w; x += 1) {
    const i0 = base + Math.floor((x / w) * n);
    const i1 = base + Math.floor(((x + 1) / w) * n);
    let mn = 1; let mx = -1;
    for (let i = i0; i < i1 && i < end; i += 1) {
      const v = data[i];
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    if (mn > mx) { mn = 0; mx = 0; }   // empty column: flat line, not a full-height bar
    const top = mid - Math.max(-1, Math.min(1, mx * gain)) * mid * 0.92;
    const bot = mid - Math.max(-1, Math.min(1, mn * gain)) * mid * 0.92;
    cx.fillRect(x, top, 1, Math.max(1, bot - top));
  }
}

// Trace colour for the clip surface: clips are pastel in light mode, dark otherwise.
export function traceColour(light) {
  return light ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.5)';
}
