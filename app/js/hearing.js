// What can be heard on the timeline, as numbers: for captions, silences, beats
// and lining up. Mixed exactly as an export mixes it.
import { ed } from './editor.js';
import { Mix } from './mixer.js';
import { RATE } from './media.js';
import { secs } from './time.js';
import { choose, notify } from './dialog.js';
import { working } from './loading.js';

// One channel at `rate` (which RATE is a whole number of times) from a to b in
// ticks. clips: only these are heard, whatever is muted; none: everything as it
// plays. Null if the job is cancelled.
export async function heard(a, b, { clips = null, rate = 16000, job = null, project = ed.project } = {}) {
  const ids = clips && new Set(clips.map((c) => c.id)), k = RATE / rate, block = RATE, n = Math.max(0, Math.round(secs(b - a) * rate)), out = new Float32Array(n);
  const p = ids ? { ...project, master: 1, tracks: project.tracks.map((t) => ({ ...t, muted: false, solo: false, gain: 1, clips: t.clips.filter((c) => ids.has(c.id)) })) } : project;
  const mix = new Mix(p), from = Math.round(secs(a) * RATE);
  for (let i = 0; i < n * k; i += block) {
    if (job?.cancelled()) return null;
    const [L, R] = await mix.take(from + i, block);
    for (let o = i / k, x = 0; o < Math.min(n, (i + block) / k); o++) { let sum = 0; for (let q = 0; q < k; q++, x++) sum += L[x] + R[x]; out[o] = sum / (2 * k); }
    job?.progress((i + block) / (n * k), 'Listening');
    if (i % (block * 20) === 0) await new Promise((r) => setTimeout(r));
  }
  return out;
}
// How loud it is every `step` seconds, 0 to 1.
export function levels(sound, rate, step = 0.01) {
  const w = Math.round(rate * step), out = new Float32Array(Math.floor(sound.length / w));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let k = i * w; k < (i + 1) * w; k++) s += sound[k] * sound[k]; out[i] = Math.sqrt(s / w); }
  return out;
}

// ---------- words ----------
// What the recogniser gives is a little late, and long over a pause: each start
// goes back to where the sound rises. level: how loud, every 10 ms. -> [[word, from, to]]
export function refine(words, level) {
  const at = (s) => level[Math.max(0, Math.min(level.length - 1, Math.round(s * 100)))] || 0, sorted = Float32Array.from(level).sort(), floor = sorted[Math.floor(sorted.length * 0.1)] || 0, loud = sorted[Math.floor(sorted.length * 0.9)] || 0, over = floor + (loud - floor) * 0.12;
  let before = 0;
  const starts = words.map(([, t]) => { let s = Math.max(before, t - 0.08); for (let q = s; q >= Math.max(before, t - 0.4); q -= 0.01) { if (at(q) < over && at(q + 0.02) >= over) { s = q; break; } } before = s + 0.03; return s; });
  return words.map(([w], i) => { const from = starts[i], next = starts[i + 1] ?? Infinity; let to = Math.min(next, Math.max(words[i][2], from + 0.1)); while (to > from + 0.12 && at(to - 0.01) < over) to -= 0.01; if (next - to < 0.12) to = next; return [w, from, to]; });
}
// Whether speech can be recognised now, with nothing to download.
export const canListen = async () => { const s = await window.bridge.listen?.state(); return !!(s?.program && s.model); };
export async function following(job, fn, from = 0, listen = window.bridge.listen) {
  const off = listen.onProgress((v) => job.progress(from + v * (1 - from))), watch = setInterval(() => { if (job.cancelled()) listen.stop(); }, 200);
  try { return await fn(); } finally { off(); clearInterval(watch); }
}
// The same, asking to download the model if that is all it needs.
export async function readyToListen() {
  const { listen } = window.bridge, s = await listen.state(); if (!s?.program) { notify('Speech recognition isn’t in this copy of the app.'); return false; }
  if (s.model) return true;
  if ((await choose('This needs a speech model.', { detail: `${Math.round(s.size / 1e6)} MB, downloaded once from Hugging Face. Speech is recognised on this computer.`, buttons: ['Download', 'Cancel'], defaultId: 0, cancelId: 1 })) !== 0) return false;
  const got = await working('Downloading the Speech Model', (job) => following(job, () => listen.download())); if (got?.error) notify(got.error);
  return !!got?.ok;
}
// The words said in a sound of 16 kHz: { words: [[word, from, to]] } in seconds, { error } or { stopped }.
export async function wordsIn(s, job, from = 0) {
  const out = new Int16Array(s.length); let top = 0; for (const v of s) top = Math.max(top, Math.abs(v)); const k = top > 0.001 ? Math.min(30, 0.9 / top) * 32767 : 0; for (let i = 0; i < s.length; i++) out[i] = Math.max(-32768, Math.min(32767, s[i] * k));
  const r = await following(job, () => window.bridge.listen.words(new Uint8Array(out.buffer)), from); return r?.words ? { words: refine(r.words, levels(s, 16000)) } : r;
}
