// Words that are known, put where they are heard to be said. Pure.
// Used for a chapter of NarrativeFlow (Narrative Studio knows when each line
// starts and ends, but spreads the words between its pauses) and for captions
// with a script.

const plain = (w) => w.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const ROW = new Uint16Array(256);
function alike(a, b) {   // 0 to 1, by the letters that differ
  if (a === b) return 1; if (!a || !b || Math.abs(a.length - b.length) > 0.4 * Math.max(a.length, b.length)) return 0;
  const m = Math.min(b.length, ROW.length - 1); for (let j = 0; j <= m; j++) ROW[j] = j;
  for (let i = 1; i <= a.length; i++) { let up = ROW[0]; ROW[0] = i; const c = a.charCodeAt(i - 1); for (let j = 1; j <= m; j++) { const was = ROW[j]; ROW[j] = Math.min(ROW[j - 1] + 1, was + 1, up + (c === b.charCodeAt(j - 1) ? 0 : 1)); up = was; } }
  return 1 - ROW[m] / Math.max(a.length, b.length);
}
// The letters in a word, a bit each; a letter only one of two words has is at least one that differs.
const letters = (w) => { let m = 0; for (let i = 0; i < w.length; i++) m |= 1 << (w.charCodeAt(i) & 31); return m; };
const count = (v) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
// The pairs that keep both in order and are most alike: [[in a, in b]].
function pairs(a, b) {
  // Only words about as far along in both are compared.
  const n = a.length, m = b.length, W = m + 1, best = new Float32Array((n + 1) * W), sim = new Float32Array(n * m), near = Math.max(80, Math.abs(n - m) * 1.5), A = a.map(letters), B = b.map(letters);
  for (let i = n - 1; i >= 0; i--) {
    const mid = (i * m) / n, lo = Math.max(0, Math.ceil(mid - near)), hi = Math.min(m - 1, Math.floor(mid + near)), row = i * W, x = a[i];
    for (let j = m - 1; j >= 0; j--) {
      let v = Math.max(best[row + W + j], best[row + j + 1]);
      if (j >= lo && j <= hi) { const y = b[j], far = 0.4 * Math.max(x.length, y.length) + 1e-6, s = count(A[i] & ~B[j]) > far || count(B[j] & ~A[i]) > far ? 0 : alike(x, y); sim[i * m + j] = s; if (s >= 0.6) v = Math.max(v, best[row + W + j + 1] + s); }
      best[row + j] = v;
    }
  }
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) { const s = sim[i * m + j], here = i * W + j; if (s >= 0.6 && Math.abs(best[here] - best[here + W + 1] - s) < 1e-3) out.push([i++, j++]); else if (best[here + W] >= best[here + 1]) i++; else j++; }
  return out;
}
// heard: [[word, from, to]] in the chapter's seconds. -> the lines, those that were understood timed by it.
export function fitted(lines, heard) {
  return lines.map((l) => {
    if (l.silent || !l.words.length) return l;
    const near = heard.filter((h) => h[1] >= l.start - 0.25 && h[1] < l.end), said = l.words.map((w) => plain(w.word)), match = pairs(said, near.map((h) => plain(h[0])));
    // Too little of it was understood: as it came.
    if (match.length < Math.max(1, said.filter(Boolean).length * 0.4)) return l;
    const at = new Array(l.words.length).fill(null); for (const [i, j] of match) at[i] = [near[j][1], near[j][2]];
    // Words between two that were understood ("112" for one hundred and twelve) share what was heard there, by their length.
    for (let i = 0, last = -1; i <= at.length; i++) {
      if (i < at.length && !at[i]) continue;
      if (i - last > 1) {
        const p = match.findLast(([k]) => k === last)?.[1] ?? -1, q = match.find(([k]) => k === i)?.[1] ?? near.length, between = near.slice(p + 1, q), from = between.length ? between[0][1] : last >= 0 ? at[last][1] : l.start, to = Math.max(from + 0.05, between.length ? Math.max(between.at(-1)[2], from) : i < at.length ? at[i][0] : l.end), size = l.words.slice(last + 1, i).map((w) => plain(w.word).length + 1.5), all = size.reduce((s, v) => s + v, 0);
        let t = from; for (let k = last + 1; k < i; k++) { const d = ((to - from) * size[k - last - 1]) / all; at[k] = [t, t + d]; t += d; }
      }
      last = i;
    }
    let before = l.start;
    const words = l.words.map((w, i) => { const start = Math.min(l.end - 0.02, Math.max(before, at[i][0])), end = Math.min(l.end, Math.max(start + 0.02, Math.min(at[i][1], at[i + 1]?.[0] ?? Infinity))); before = start + 0.01; return { ...w, start, end }; });
    return { ...l, words, measured: true, method: 'heard' };
  });
}
// script: what was said, as written. words: [[word, from, to]] as heard. -> the script's words with those times,
// or null when it isn't what was said.
export function scripted(script, words) {
  const list = script.trim().split(/\s+/).filter(Boolean); if (!list.length || !words.length) return null;
  const [l] = fitted([{ start: words[0][1] - 0.2, end: words.at(-1)[2] + 0.05, words: list.map((word) => ({ word })) }], words);
  return l.method === 'heard' ? l.words.map((w) => [w.word, w.start, w.end]) : null;
}
