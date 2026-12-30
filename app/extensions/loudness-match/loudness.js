// Loudness by ITU-R BS.1770: K-weighted, in blocks of 400 ms every 100 ms, the
// quiet ones left out. At 48 kHz. add() takes sound as it comes.
const stage = (b0, b1, b2, a1, a2) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
const weigh = () => { const a = stage(1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), b = stage(1, -2, 1, -1.99004745483398, 0.99007225036621); return (x) => b(a(x)); };
const lufs = (power) => -0.691 + 10 * Math.log10(power), STEP = 4800;

export class Loudness {
  constructor() { this.l = weigh(); this.r = weigh(); this.parts = []; this.sum = 0; this.n = 0; this.peak = 0; }
  add(L, R) {
    for (let i = 0; i < L.length; i++) {
      const a = this.l(L[i]), b = this.r(R[i]);
      this.sum += a * a + b * b; this.peak = Math.max(this.peak, Math.abs(L[i]), Math.abs(R[i]));
      if (++this.n === STEP) { this.parts.push(this.sum / STEP); this.sum = this.n = 0; }
    }
  }
  // LUFS, or -Infinity if there is nothing to hear.
  value() {
    const p = this.parts.length >= 4 ? this.parts : null, blocks = [];
    if (p) for (let i = 0; i + 4 <= p.length; i++) blocks.push((p[i] + p[i + 1] + p[i + 2] + p[i + 3]) / 4);
    // Under 400 ms: all there is, as one block.
    else { const n = this.parts.length * STEP + this.n; if (n) blocks.push((this.parts.reduce((s, v) => s + v * STEP, 0) + this.sum) / n); }
    const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length, loud = blocks.filter((v) => lufs(v) > -70);
    if (!loud.length) return -Infinity;
    const gate = lufs(mean(loud)) - 10, kept = loud.filter((v) => lufs(v) > gate);
    return lufs(mean(kept));
  }
}
