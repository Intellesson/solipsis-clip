// Words with their times into captions. Pure.

const END = /[.!?…]["'”’)]*$/, PAUSE = /[,;:–—]["'”’)]*$/;
// Into captions of at most `lines` lines of `chars` letters. -> [{ words, text, from, to }]
export function phrases(words, { chars = 42, lines = 2, gap = 0.7, most = 6 } = {}) {
  const out = []; let now = []; const room = chars * lines, size = (l) => l.reduce((s, w) => s + w[0].length + 1, -1), close = () => { if (now.length) out.push(now); now = []; };
  for (const w of words) {
    const last = now.at(-1);
    if (last && (w[1] - last[2] > gap || size([...now, w]) > room || w[2] - now[0][1] > most || laid([...now, w], chars, lines).length > lines)) close();
    now.push(w);
    if (END.test(w[0]) || (PAUSE.test(w[0]) && size(now) > room * 0.6)) close();
  }
  close();
  // A word left on its own goes with what came before it, if there is room.
  for (let i = 1; i < out.length; i++) if (out[i].length === 1 && lines > 0 && !END.test(out[i - 1].at(-1)[0]) && out[i][0][1] - out[i - 1].at(-1)[2] < gap && size([...out[i - 1], ...out[i]]) <= room * 1.1) { out[i - 1].push(...out[i]); out.splice(i--, 1); }
  return out.map((l, i) => { const next = out[i + 1]?.[0][1] ?? Infinity, end = l.at(-1)[2]; return { words: l, text: laid(l, chars, lines).map((x) => x.map((w) => w[0]).join(' ')).join('\n'), from: l[0][1], to: next - end < 0.8 ? next : end + 0.4 }; });
}
// Lines of about the same length.
function laid(words, chars, lines) {
  const size = (l) => l.reduce((s, w) => s + w[0].length + 1, -1);
  if (size(words) <= chars || lines < 2) return [words];
  let best = null;
  for (let i = 1; i < words.length; i++) { const a = words.slice(0, i), b = words.slice(i), far = Math.max(size(a), size(b)) + (PAUSE.test(a.at(-1)[0]) ? -4 : 0); if (!best || far < best.far) best = { far, a, b }; }
  if (!best) return [words];
  return lines > 2 ? [...laid(best.a, chars, Math.ceil(lines / 2)), ...laid(best.b, chars, Math.floor(lines / 2))] : [best.a, best.b, ...(best.far > chars + 2 ? [[]] : [])].filter((x, i) => i < 2 || x);
}
// Which word is being said, as keyframes: its place in the caption, or -1 - the
// word before in a pause. The app moves them as it moves any keyframes.
export function said(words, from, ticks) {
  const k = [[0, 0]];
  words.forEach(([, a, b], i) => { k.push([Math.max(0, ticks(a - from)), i + 1]); const next = words[i + 1]; if (!next || next[1] - b > 0.05) k.push([Math.max(0, ticks(b - from)), -(i + 1)]); });
  return { k: k.filter((q, i) => !(k[i + 1] && k[i + 1][0] <= q[0])).map(([t, v]) => [t, v, 'hold']) };
}
// At a time: { n: words begun, on: whether the last is being said now, u: how far through it }.
export function sayingAt(v, t) {
  if (!v?.k) return null;
  let i = -1; while (i + 1 < v.k.length && v.k[i + 1][0] <= t) i++;
  if (i < 0) return { n: 0, on: false, u: 0 };
  const q = v.k[i][1], next = v.k[i + 1]?.[0] ?? v.k[i][0] + 2e8;
  return { n: Math.abs(q), on: q > 0, u: q > 0 ? Math.min(1, (t - v.k[i][0]) / Math.max(1, next - v.k[i][0])) : 1, since: (t - v.k[i][0]) / 705600000 };
}
