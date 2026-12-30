// Effects on sound: each makes a small machine that keeps its own state and
// works through the samples as they come (mixer.js), playing and exporting alike.

const lin = (db) => 10 ** (db / 20);
// One filter for both sides (the usual cookbook shapes).
function biquad(rate) {
  let c = [1, 0, 0, 0, 0], key = '';
  const z = [[0, 0], [0, 0]];
  return {
    set(type, f, q, db = 0) {
      const now = `${type}${f}${q}${db}`; if (now === key) return; key = now;
      const w = (2 * Math.PI * Math.min(f, rate * 0.49)) / rate, s = Math.sin(w), k = Math.cos(w), al = s / (2 * q), A = 10 ** (db / 40), r = 2 * Math.sqrt(A) * al;
      let b0, b1, b2, a0, a1, a2;
      if (type === 'high') { b0 = (1 + k) / 2; b1 = -(1 + k); b2 = b0; a0 = 1 + al; a1 = -2 * k; a2 = 1 - al; }
      else if (type === 'low') { b0 = (1 - k) / 2; b1 = 1 - k; b2 = b0; a0 = 1 + al; a1 = -2 * k; a2 = 1 - al; }
      else if (type === 'lowshelf') { b0 = A * (A + 1 - (A - 1) * k + r); b1 = 2 * A * (A - 1 - (A + 1) * k); b2 = A * (A + 1 - (A - 1) * k - r); a0 = A + 1 + (A - 1) * k + r; a1 = -2 * (A - 1 + (A + 1) * k); a2 = A + 1 + (A - 1) * k - r; }
      else if (type === 'highshelf') { b0 = A * (A + 1 + (A - 1) * k + r); b1 = -2 * A * (A - 1 + (A + 1) * k); b2 = A * (A + 1 + (A - 1) * k - r); a0 = A + 1 - (A - 1) * k + r; a1 = 2 * (A - 1 - (A + 1) * k); a2 = A + 1 - (A - 1) * k - r; }
      else { b0 = 1 + al * A; b1 = -2 * k; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * k; a2 = 1 - al / A; }
      c = [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
    },
    run(...sides) { const [b0, b1, b2, a1, a2] = c; sides.forEach((x, n) => { let [p, q] = z[n]; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + p; p = b1 * v - a1 * y + q; q = b2 * v - a2 * y; x[i] = y; } z[n] = [p, q]; }); },
  };
}
// Follows how loud it is, and turns it up or down by shape(dB) in dB.
function leveller(rate, shape) {
  let env = 0, gain = 1;
  return (L, R, attack, release, p) => {
    const a = Math.exp(-1 / (rate * attack)), r = Math.exp(-1 / (rate * release));
    for (let i = 0; i < L.length; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); env = v > env ? a * env + (1 - a) * v : r * env + (1 - r) * v; const g = lin(shape(20 * Math.log10(env + 1e-7), p)); gain += (g - gain) * 0.02; L[i] *= gain; R[i] *= gain; }
  };
}
const num = (label, value, min, max, unit, more = {}) => ({ label, value, min, max, unit, ...more });
export function activate(api) {
  const add = (kind, name, params, make) => api.audio.add({ kind, name, category: 'Audio', params, make });
  const freq = (label, v) => num(label, v, 20, 20000, 'Hz', { slider: false, step: 10 });
  add('eq', 'Parametric EQ', { low: num('Low', 0, -18, 18, 'dB', { step: 0.5 }), lowF: freq('Low Frequency', 120), mid: num('Mid', 0, -18, 18, 'dB', { step: 0.5 }), midF: freq('Mid Frequency', 1200), midQ: num('Mid Width', 1, 0.2, 8, '', { step: 0.1 }), high: num('High', 0, -18, 18, 'dB', { step: 0.5 }), highF: freq('High Frequency', 7000) },
    (rate) => { const f = [biquad(rate), biquad(rate), biquad(rate)]; return { process(L, R, p) { f[0].set('lowshelf', p.lowF, 0.707, p.low); f[1].set('peak', p.midF, p.midQ, p.mid); f[2].set('highshelf', p.highF, 0.707, p.high); for (const x of f) x.run(L, R); } }; });
  for (const [kind, name, type, at] of [['high-pass', 'High Pass', 'high', 90], ['low-pass', 'Low Pass', 'low', 8000]]) add(kind, name, { f: freq('Cutoff', at) }, (rate) => { const a = biquad(rate), b = biquad(rate); return { process(L, R, p) { a.set(type, p.f, 0.541); b.set(type, p.f, 1.307); a.run(L, R); b.run(L, R); } }; });
  add('compressor', 'Compressor', { threshold: num('Threshold', -20, -60, 0, 'dB'), ratio: num('Ratio', 3, 1, 20, ':1', { step: 0.1 }), attack: num('Attack', 10, 0.1, 200, 'ms', { step: 0.1 }), release: num('Release', 150, 10, 1000, 'ms'), makeup: num('Make-up', 4, 0, 24, 'dB', { step: 0.5 }) },
    (rate) => { const go = leveller(rate, (d, p) => (d > p.threshold ? (p.threshold - d) * (1 - 1 / p.ratio) : 0) + p.makeup); return { process: (L, R, p) => go(L, R, p.attack / 1000, p.release / 1000, p) }; });
  add('limiter', 'Limiter', { ceiling: num('Ceiling', -1, -24, 0, 'dB', { step: 0.1 }), gain: num('Input Gain', 0, 0, 24, 'dB', { step: 0.5 }) }, (rate) => { let g = 1; const back = Math.exp(-1 / (rate * 0.12)); return { process(L, R, p) { const top = lin(p.ceiling), k = lin(p.gain); for (let i = 0; i < L.length; i++) { const l = L[i] * k, r = R[i] * k, v = Math.max(Math.abs(l), Math.abs(r)), want = v > top ? top / v : 1; g = want < g ? want : 1 - (1 - g) * back; g = Math.min(g, want); L[i] = l * g; R[i] = r * g; } } }; });
  add('noise-gate', 'Noise Gate', { threshold: num('Threshold', -45, -80, 0, 'dB'), floor: num('Reduction', -40, -80, 0, 'dB'), attack: num('Attack', 5, 0.1, 100, 'ms', { step: 0.1 }), release: num('Release', 200, 10, 1000, 'ms') }, (rate) => { const go = leveller(rate, (d, p) => (d < p.threshold ? Math.max(p.floor, (d - p.threshold) * 3) : 0)); return { process: (L, R, p) => go(L, R, p.attack / 1000, p.release / 1000, p) }; });
  add('delay', 'Delay', { time: num('Delay Time', 350, 10, 2000, 'ms'), feedback: num('Feedback', 35, 0, 90, '%'), mix: num('Mix', 30, 0, 100, '%') }, (rate) => { const n = rate * 2 + 1, b = [new Float32Array(n), new Float32Array(n)]; let at = 0; return { process(L, R, p) { const d = Math.min(n - 1, Math.round((p.time / 1000) * rate)), f = p.feedback / 100, m = p.mix / 100; for (let i = 0; i < L.length; i++) { const from = (at - d + n) % n; [L, R].forEach((x, s) => { const e = b[s][from]; b[s][at] = x[i] + e * f; x[i] = x[i] * (1 - m * 0.5) + e * m; }); at = (at + 1) % n; } } }; });
  add('reverb', 'Reverb', { size: num('Room Size', 60, 0, 100, '%'), damp: num('Damping', 40, 0, 100, '%'), mix: num('Mix', 25, 0, 100, '%') }, (rate) => {
    const k = rate / 44100, combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], alls = [556, 441, 341, 225], side = (off) => ({ c: combs.map((n) => ({ b: new Float32Array(Math.round((n + off) * k)), i: 0, s: 0 })), a: alls.map((n) => ({ b: new Float32Array(Math.round((n + off) * k)), i: 0 })) }), s = [side(0), side(23)];
    return { process(L, R, p) { const fb = 0.7 + (p.size / 100) * 0.28, d = (p.damp / 100) * 0.4, m = p.mix / 100; for (let i = 0; i < L.length; i++) { const x = (L[i] + R[i]) * 0.015; [L, R].forEach((out, n) => { let y = 0; for (const c of s[n].c) { const o = c.b[c.i]; c.s = o * (1 - d) + c.s * d; c.b[c.i] = x + c.s * fb; if (++c.i >= c.b.length) c.i = 0; y += o; } for (const a of s[n].a) { const o = a.b[a.i]; a.b[a.i] = y + o * 0.5; y = o - y; if (++a.i >= a.b.length) a.i = 0; } out[i] = out[i] * (1 - m * 0.5) + y * m * 3; }); } } };
  });
}
