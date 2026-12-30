// Reads the index of a Matroska or WebM file: where each picture and piece of
// sound is and when it shows, so it is decoded to the frame like an MP4
// (app/js/demux.js) and not through the browser's player. The file has no list
// of its own, so its blocks are gone through; only their heads are read. No
// Electron: test/matroska.mjs. IETF RFC 9559.

const fsp = require('fs/promises');

const MASTER = new Set([0x18538067, 0x1654ae6b, 0xae, 0xe0, 0xe1, 0x1f43b675, 0xa0, 0x1549a966, 0x55b0]);
class Reader {
  constructor(h, size) { this.h = h; this.size = size; this.buf = Buffer.alloc(0); this.from = 0; }
  // The bytes from at, n of them, in the buffer.
  async need(at, n) {
    if (at < this.from || at + n > this.from + this.buf.length) { const len = Math.min(Math.max(n, 1 << 16), this.size - at); if (len < n) return null; const b = Buffer.alloc(len); const { bytesRead } = await this.h.read(b, 0, len, at); if (bytesRead < n) return null; this.buf = b.subarray(0, bytesRead); this.from = at; }
    return at - this.from;
  }
  // An element's id and size: { id, at (its contents), len (-1: not known) }.
  async head(at) {
    const o = await this.need(at, Math.min(12, this.size - at)), b = this.buf; if (o === null || at >= this.size) return null;
    let k = 1; while (k < 5 && !(b[o] & (0x80 >> (k - 1)))) k++; if (k > 4) return null;
    let id = 0; for (let i = 0; i < k; i++) id = id * 256 + b[o + i];
    let l = 1; while (l < 9 && !(b[o + k] & (0x80 >> (l - 1)))) l++; if (l > 8) return null;
    let len = b[o + k] & (0xff >> l), all = len === (0xff >> l); for (let i = 1; i < l; i++) { len = len * 256 + b[o + k + i]; all = all && b[o + k + i] === 255; }
    return { id, at: at + k + l, len: all ? -1 : len };
  }
}
const uint = (b) => b.reduce((n, x) => n * 256 + x, 0), float = (b) => (b.length === 4 ? b.readFloatBE() : b.length === 8 ? b.readDoubleBE() : 0);
const vint = (b, o) => { let l = 1; while (l < 9 && !(b[o] & (0x80 >> (l - 1)))) l++; let n = b[o] & (0xff >> l); for (let i = 1; i < l; i++) n = n * 256 + b[o + i]; return [n, l]; };

// { tracks: [{ kind, codec, private, width, height, turn, rate, channels, bits, alpha }], each with timescale and samples }
async function readMatroska(file, limit = 6e6) {
  const h = await fsp.open(file, 'r');
  try {
    const size = (await h.stat()).size, r = new Reader(h, size), top = await r.head(0); if (top?.id !== 0x1a45dfa3) throw new Error('Not a Matroska file.');
    let scale = 1e6, cluster = 0, track = null, key = false, seen = 0; const tracks = [], byNo = new Map(), get = async (e) => { const o = await r.need(e.at, e.len); return Buffer.from(r.buf.subarray(o, o + e.len)); };
    const block = async (e, simple) => {
      const n = Math.min(e.len, 1024), o = await r.need(e.at, n); if (o === null) return; const b = r.buf.subarray(o, o + n), [no, l] = vint(b, 0), t = byNo.get(no); if (!t?.list) return;
      const time = cluster + b.readInt16BE(l), flags = b[l + 2], lace = (flags >> 1) & 3; let p = l + 3; const whole = simple ? !!(flags & 128) : key;
      if (!lace) { t.list.push([time, e.at + p, e.len - p, whole ? 1 : 0]); return; }
      const count = b[p++] + 1, sizes = [];
      if (lace === 1) for (let i = 0; i < count - 1; i++) { let s = 0; while (b[p] === 255) { s += 255; p++; } s += b[p++]; sizes.push(s); }
      else if (lace === 3) { let [s, q] = vint(b, p); p += q; sizes.push(s); for (let i = 1; i < count - 1; i++) { const [d, m] = vint(b, p); p += m; s += d - (2 ** (7 * m - 1) - 1); sizes.push(s); } }
      else for (let i = 0; i < count - 1; i++) sizes.push((e.len - p) / count);
      sizes.push(e.len - p - sizes.reduce((x, y) => x + y, 0)); let at = e.at + p; sizes.forEach((s, i) => { t.list.push([i ? NaN : time, at, s, 1]); at += s; });
    };
    let at = top.at + top.len; const ends = [];
    while (at < size) {
      const e = await r.head(at); if (!e) break; const end = e.len < 0 ? size : e.at + e.len;
      if (MASTER.has(e.id)) {
        if (e.id === 0xae) { track = { kind: '', codec: '', rate: 8000, channels: 1 }; tracks.push(track); }
        if (e.id === 0xa0) { key = true; for (let q = e.at; q < end;) { const x = await r.head(q); if (!x || x.len < 0) break; if (x.id === 0xfb) key = false; q = x.at + x.len; } }
        at = e.at; ends.push(end); continue;
      }
      if (e.len < 0) break;
      if (e.id === 0xa3 || e.id === 0xa1) { await block(e, e.id === 0xa3); if (++seen > limit) throw new Error('It is too long.'); } else if (e.id === 0xe7) cluster = uint(await get(e)); else if (e.id === 0x2ad7b1) scale = uint(await get(e));
      else if (track && e.len < 1 << 20 && [0xd7, 0x83, 0x86, 0x63a2, 0xb0, 0xba, 0xb5, 0x78b5, 0x9f, 0x6264, 0x53c0, 0x6d80, 0x55b2].includes(e.id)) {
        const b = await get(e);
        if (e.id === 0xd7) { const no = uint(b); byNo.set(no, track); } else if (e.id === 0x83) { track.kind = { 1: 'video', 2: 'audio' }[uint(b)] || ''; if (track.kind && !tracks.some((x) => x !== track && x.kind === track.kind)) track.list = []; } else if (e.id === 0x86) track.codec = b.toString('latin1').replace(/\0.*$/, ''); else if (e.id === 0x63a2) track.private = new Uint8Array(b);
        else if (e.id === 0xb0) track.width = uint(b); else if (e.id === 0xba) track.height = uint(b); else if (e.id === 0xb5) track.rate = float(b); else if (e.id === 0x78b5) track.out = float(b); else if (e.id === 0x9f) track.channels = uint(b); else if (e.id === 0x6264 || e.id === 0x55b2) track.bits = uint(b); else if (e.id === 0x53c0) track.alpha = !!uint(b); else track.coded = true;
      }
      at = end;
    }
    return { tracks: tracks.filter((t) => t.list?.length && !t.coded).map((t) => ({ ...t, list: undefined, ...table(t, 1e9 / scale) })) };
  } finally { await h.close(); }
}
function table(t, timescale) {
  const n = t.list.length, s = { n, offset: new Float64Array(n), size: new Uint32Array(n), dts: new Float64Array(n), cts: new Float64Array(n), dur: new Float64Array(n), key: new Uint8Array(n) };
  t.list.forEach(([, at, size, key], i) => { s.offset[i] = at; s.size[i] = size; s.key[i] = key; });
  if (t.kind === 'video') {
    t.list.forEach(([time], i) => { s.cts[i] = time; s.dts[i] = i; });
    const order = [...s.cts.keys()].sort((a, b) => s.cts[a] - s.cts[b]), usual = n > 1 ? (s.cts[order[n - 1]] - s.cts[order[0]]) / (n - 1) : timescale / 25;
    order.forEach((k, i) => { s.dur[k] = i + 1 < n ? s.cts[order[i + 1]] - s.cts[k] : usual; });
    const start = s.cts[order[0]]; return { timescale, start: 0, samples: s, duration: (s.cts[order[n - 1]] + usual) / timescale, first: start / timescale };
  }
  // Sound: the file's times are whole thousandths. Pieces of one length are put end to end, or there would be a click at each.
  const rate = t.rate || 48000, firm = t.list.map((x, i) => [x[0], i]).filter(([x]) => !Number.isNaN(x)), a = firm[0], b = firm.at(-1), seen = b[1] > a[1] ? ((b[0] - a[0]) / (b[1] - a[1]) / timescale) * rate : 1024;
  const usual = /AAC/.test(t.codec) ? (Math.abs(seen - 2048) < 100 ? 2048 : 1024) : /MPEG\/L3/.test(t.codec) ? 1152 : Math.max(1, Math.round(seen)); let next = (a[0] / timescale) * rate;
  t.list.forEach(([time], i) => { const said = (time / timescale) * rate; if (!Number.isNaN(said) && Math.abs(said - next) > rate * 0.02) next = said; s.cts[i] = s.dts[i] = Math.round(next); s.dur[i] = usual; next += usual; });
  return { timescale: rate, start: 0, samples: s, duration: next / rate };
}
module.exports = { readMatroska };
