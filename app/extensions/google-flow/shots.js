// The words of the shots (no DOM; test/google-flow.mjs).

const words = (s) => new Set(String(s).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
// Whose video a file is, of the shots waiting: Flow names it after what it shows, so
// the shot with most of those words, each counting for less the more of all the
// prompts have it (the same characters are in every one). When that doesn't
// settle it, the one that has waited longest.
export function whose(name, waiting, all = waiting) {
  const said = [...words(name.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' '))], prompts = all.map((w) => words(w.prompt));
  const worth = (x) => { const n = prompts.filter((p) => p.has(x)).length; return n ? Math.log((prompts.length + 1) / n) : 0; };
  const marks = waiting.map((w) => { const own = words(w.prompt); return said.reduce((n, x) => n + (own.has(x) ? worth(x) : 0), 0); }), top = Math.max(...marks), first = marks[0] || 0;
  return waiting.length ? waiting[top > first * 1.25 + 0.2 ? marks.indexOf(top) : 0] : null;
}
// The shots ({ key, at, length }, in order) with one put in place `to`: when each
// then starts, from where the first did, the spaces between them kept as they are.
export function reordered(list, key, to) {
  const next = list.filter((s) => s.key !== key), one = list.find((s) => s.key === key), at = new Map();
  if (!one) return at;
  next.splice(Math.max(0, Math.min(to, next.length)), 0, one);
  let t = list[0].at;
  next.forEach((s, i) => { at.set(s.key, t); t += s.length + (list[i + 1] ? list[i + 1].at - (list[i].at + list[i].length) : 0); });
  return at;
}
// The shots a labelled stretch is made in: none longer than Flow makes, all as long as each other.
export function pieces(at, length, most) { const n = Math.max(1, Math.ceil(length / most - 1e-6)); return Array.from({ length: n }, (_, i) => ({ at: at + (length * i) / n, length: length / n })); }
export const titleOf = (prompt) => { const s = String(prompt).trim().replace(/\s+/g, ' '); return s.length > 40 ? `${s.slice(0, 39).trimEnd()}…` : s || 'Shot'; };

// Where shots begin once their lengths have changed, each as far from the one before as it was;
// close: with no gap at all. slots: [{ at, length }] in order, lengths: the new ones.
export function follow(slots, lengths, close = false) {
  let to = slots[0]?.at || 0;
  return slots.map((s, i) => {
    const at = to, next = slots[i + 1], gap = next ? next.at - (s.at + s.length) : 0;
    to = at + lengths[i] + (close ? Math.min(0, gap) : gap);
    return at;
  });
}
