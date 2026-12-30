// Which word was probably meant, for a caption the recogniser heard wrong: each
// word is covered in turn, a small language model (likely-worker.js) says what
// belongs there, and of those the ones that sound like what was heard are kept.
// Pure: test/likely.mjs.

// ---------- how a word sounds ----------
// Roughly, from its English spelling, a letter a sound.
const RULES = [[/^kn/, 'n'], [/^wr/, 'r'], [/^wh/, 'w'], [/ight/g, 'it'], [/gh/g, ''], [/tch/g, 'C'], [/ch/g, 'C'], [/sh/g, 'S'], [/th/g, 'T'], [/ph/g, 'f'], [/ck/g, 'k'], [/qu/g, 'kw'], [/x/g, 'ks'], [/c(?=[eiy])/g, 's'], [/c/g, 'k'], [/dge/g, 'J'], [/j/g, 'J'], [/ng$/, 'N'], [/([bdfgklmnprstzv])\1/g, '$1'], [/(?<=[aeiouy][^aeiouy]+)e$/, ''],
  [/[aeiouy]+/g, (m) => (/^(ee|ea|ie|ei|i|y|e|ey)$/.test(m) ? 'i' : /^(oo|ou|u|ue|ew)$/.test(m) ? 'u' : /^(a|ai|ay)$/.test(m) ? 'a' : 'o')]];
const ALIKE = ['td', 'sz', 'fv', 'kg', 'pb', 'CJS', 'mnN', 'Td', 'Tf', 'Ts', 'ts'], VOWEL = /[aiou]/;
const other = (a, b) => (a === b ? 0 : VOWEL.test(a) && VOWEL.test(b) ? 0.4 : ALIKE.some((g) => g.includes(a) && g.includes(b)) ? 0.5 : 1.3);
const lost = (c) => (/[aiouhtdr]/.test(c) ? 0.65 : 1);
const sounds = (w) => RULES.reduce((s, [a, b]) => s.replace(a, b), w.toLowerCase().replace(/[^a-z]/g, ''));
// 0 the same, 1 nothing alike.
function apart(x, y) {
  let row = [0]; for (let j = 1; j <= y.length; j++) row[j] = row[j - 1] + lost(y[j - 1]);
  for (let i = 1; i <= x.length; i++) { const next = [row[0] + lost(x[i - 1])]; for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + lost(x[i - 1]), next[j - 1] + lost(y[j - 1]), row[j - 1] + other(x[i - 1], y[j - 1])); row = next; }
  return Math.min(1, row[y.length] / Math.max(1.5, (x.length + y.length) / 2));
}

// ---------- the model's words ----------
class Words {
  constructor(vocab) {
    this.ids = new Map(vocab.map((w, i) => [w, i]));
    this.whole = vocab.flatMap((w, i) => (/^[a-z]+$/.test(w) && (w.length > 1 || w === 'a' || w === 'i') ? [{ w, i, s: sounds(w) }] : []));
  }
  id(w) { return this.ids.get(w) ?? this.ids.get('[UNK]'); }
  // One piece of text without spaces -> ids: the longest piece known, then on.
  pieces(w) {
    const out = [];
    for (let a = 0; a < w.length;) { let b = w.length, got; while (b > a && (got = this.ids.get((a ? '##' : '') + w.slice(a, b))) === undefined) b--; if (b === a) return [this.id('[UNK]')]; out.push(got); a = b; }
    return out;
  }
  tokens(text) { return (text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || []).flatMap((w) => this.pieces(w)); }
}

// ---------- questions and answers ----------
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu, MOST = 32;
// lines: what is said, in order; n: the one asked about. For each word of it that can be: { at, word, ids, mask, place }.
function questions(words, lines, n) {
  const out = [], cls = words.id('[CLS]'), sep = words.id('[SEP]'), mask = words.id('[MASK]'), flat = lines.map((l) => l.replace(/\s/g, ' ')), line = flat[n], shout = line === line.toUpperCase();
  const before = words.tokens(flat.slice(Math.max(0, n - 2), n).join(' ')), after = words.tokens(flat.slice(n + 1, n + 3).join(' '));
  for (const m of line.matchAll(WORD)) {
    const word = m[0], start = !line.slice(0, m.index).trim() || /[.!?…]\W*$/.test(line.slice(0, m.index));
    // Names, numbers and shortened words aren't asked about.
    if (!/^[a-z]+$/i.test(word) || (!shout && !start && /^[A-Z]/.test(word) && word !== 'I')) continue;
    const a = words.tokens(line.slice(0, m.index)), b = words.tokens(line.slice(m.index + word.length)), room = Math.max(0, MOST - a.length - b.length), left = [...before.slice(-Math.ceil(room / 2) || before.length), ...a];
    out.push({ at: m.index, word, ids: [cls, ...left, mask, ...b, ...after.slice(0, Math.floor(room / 2)), sep], mask: left.length + 1, place: a.length });
  }
  return out;
}
// Whether a word is worth asking about, from the scores where it stands uncovered: the model all but
// repeats what belongs. (`us` in "would you do us again" is 99% itself; words that are right are nearer 99.9%.)
function odd(words, q, scores) {
  const i = words.ids.get(q.word.toLowerCase()); if (i === undefined) return true;
  let top = -Infinity, sum = 0; for (const v of scores) if (v > top) top = v; for (const v of scores) sum += Math.exp(v - top);
  return scores[i] - top - Math.log(sum) < -0.003;
}
const SURE = 2.2, FAR = 0.62, WEIGHT = 7;
// scores: the model's for the covered place, one for each of its words. -> up to three better words, best first.
function answer(words, q, scores) {
  let top = -Infinity, sum = 0; for (const v of scores) if (v > top) top = v; for (const v of scores) sum += Math.exp(v - top);
  const chance = (i) => scores[i] - top - Math.log(sum), w = q.word.toLowerCase(), s = sounds(w), own = words.ids.has(w) ? chance(words.ids.get(w)) : Math.min(-12, top);
  if (own > -5.5) return [];   // it fits as it is
  const got = [];
  for (const c of words.whole) { const l = chance(c.i); if (c.w === w || l < -7 || l - own < SURE) continue; const d = apart(s, c.s); if (d > FAR) continue; const k = l - own - WEIGHT * d; if (k > SURE) got.push([c.w, k]); }
  const caps = q.word.length > 1 && q.word === q.word.toUpperCase() ? (x) => x.toUpperCase() : /^[A-Z]/.test(q.word) && q.word !== 'I' ? (x) => x[0].toUpperCase() + x.slice(1) : (x) => (x === 'i' ? 'I' : x);
  return got.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x, k]) => [caps(x), Math.round(k * 10) / 10]);
}
// In a line with one wrong word the ones round it look odd too: only what is about as sure as the surest is kept.
const sift = (found) => { const top = Math.max(...found.map((f) => f.better[0][1])); return found.filter((f) => f.better[0][1] > top / 2).map((f) => ({ ...f, better: f.better.filter((b) => b[1] > f.better[0][1] / 2) })).sort((a, b) => a.at - b.at); };
module.exports = { sounds, apart, Words, questions, odd, answer, sift };
