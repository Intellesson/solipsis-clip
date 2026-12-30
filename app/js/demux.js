// Reads the index of an MP4 or MOV file (also .m4a): where each picture and
// piece of sound is, and when it shows. Only the index is read; the media
// itself is fetched in the ranges asked for. ISO 14496-12 and -15.
//
// readIndex(read, size) -> { video?, audio? }, each { codec, description,
// timescale, start, samples: { n, offset, size, dts, cts, key }, duration,
// width, height, rotation | rate, channels }. read(from, to) -> Uint8Array.

const u32 = (v, o) => v.getUint32(o), u16 = (v, o) => v.getUint16(o), u64 = (v, o) => v.getUint32(o) * 4294967296 + v.getUint32(o + 4);
const name = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
const hex = (n) => n.toString(16).padStart(2, '0');

function boxes(v, from, to) {
  const out = [];
  for (let o = from; o + 8 <= to;) {
    let size = u32(v, o), head = 8;
    if (size === 1) { size = u64(v, o + 8); head = 16; } else if (size === 0) size = to - o;
    if (size < head || o + size > to) break;
    out.push({ type: name(v, o + 4), from: o + head, to: o + size });
    o += size;
  }
  return out;
}
const child = (v, b, type) => b && boxes(v, b.from, b.to).find((x) => x.type === type);
const path = (v, b, ...types) => types.reduce((at, t) => at && child(v, at, t), b);
const bytes = (v, b) => new Uint8Array(v.buffer, v.byteOffset + b.from, b.to - b.from).slice();

export async function readIndex(read, size) {
  let moov = null;
  for (let at = 0, n = 0; at + 8 <= size && n < 10000; n++) {
    const h = await read(at, Math.min(size, at + 16)), v = new DataView(h.buffer, h.byteOffset, h.length);
    let len = u32(v, 0);
    const type = name(v, 4);
    if (!/^[\x20-\x7e\xa9]{4}$/.test(type)) throw new Error('Not an MP4 or MOV file.');
    if (len === 1) len = u64(v, 8); else if (len === 0) len = size - at;
    if (len < 8) break;
    if (type === 'moof') throw new Error('Fragmented MP4 files are read another way.');
    if (type === 'moov') {
      if (len > 256 * 1024 * 1024) throw new Error('Its index is too big.');
      moov = await read(at, at + len);
      break;
    }
    at += len;
  }
  if (!moov) throw new Error('It has no index.');
  const v = new DataView(moov.buffer, moov.byteOffset, moov.length), top = boxes(v, 0, moov.length)[0], out = {};
  if (child(v, top, 'mvex')) throw new Error('Fragmented MP4 files are read another way.');
  const mvhd = child(v, top, 'mvhd'), movieScale = mvhd ? u32(v, mvhd.from + (v.getUint8(mvhd.from) === 1 ? 20 : 12)) : 1000;
  for (const trak of boxes(v, top.from, top.to).filter((b) => b.type === 'trak')) {
    const kind = path(v, trak, 'mdia', 'hdlr'), type = kind && name(v, kind.from + 8);
    if ((type === 'vide' && !out.video) || (type === 'soun' && !out.audio)) {
      const t = readTrack(v, trak, type, movieScale);
      if (t?.samples.n) out[type === 'vide' ? 'video' : 'audio'] = t;
    }
  }
  return out;
}

function readTrack(v, trak, type, movieScale) {
  const mdhd = path(v, trak, 'mdia', 'mdhd'), long = v.getUint8(mdhd.from) === 1;
  const timescale = u32(v, mdhd.from + (long ? 20 : 12)), stbl = path(v, trak, 'mdia', 'minf', 'stbl');
  const stsd = child(v, stbl, 'stsd'), entry = boxes(v, stsd.from + 8, stsd.to)[0];
  if (!entry || !timescale) return null;
  const t = type === 'vide' ? videoEntry(v, entry) : soundEntry(v, entry);
  t.timescale = timescale;
  t.samples = samples(v, stbl);
  // An edit list says how much of the start isn't shown (a sound's priming)
  // and how long after the others the track begins.
  let start = 0, delay = 0;
  const elst = path(v, trak, 'edts', 'elst');
  if (elst) {
    const big = v.getUint8(elst.from) === 1, n = u32(v, elst.from + 4);
    for (let i = 0, o = elst.from + 8; i < n && o + (big ? 20 : 12) <= elst.to; i++, o += big ? 20 : 12) {
      const media = big ? Number(v.getBigInt64(o + 8)) : v.getInt32(o + 4);
      if (media >= 0) { start = media; break; }
      delay += (big ? u64(v, o) : u32(v, o)) / movieScale;
    }
  }
  t.start = start - Math.round(delay * timescale);
  let end = 0;
  const s = t.samples;
  for (let i = 0; i < s.n; i++) end = Math.max(end, s.cts[i] + s.dur[i]);
  t.duration = Math.max(0, (end - t.start) / timescale);
  if (type === 'vide') {
    const tkhd = child(v, trak, 'tkhd'), m = tkhd.from + (v.getUint8(tkhd.from) === 1 ? 52 : 40);
    const a = v.getInt32(m) / 65536, b = v.getInt32(m + 4) / 65536;
    t.rotation = (Math.round(Math.atan2(b, a) / (Math.PI / 2)) * 90 + 360) % 360;
  }
  return t;
}

// The codec's full name and settings from an avcC, hvcC, av1C or vpcC.
export function described(kind, d) {
  const t = {};
  if (kind === 'avcC') {
    t.description = d;
    t.codec = `avc1.${hex(d[1])}${hex(d[2])}${hex(d[3])}`;
  } else if (kind === 'hvcC') {
    t.description = d;
    const dv = new DataView(d.buffer, d.byteOffset);
    let compat = dv.getUint32(2), rev = 0;
    for (let i = 0; i < 32; i++) { rev = (rev << 1) | (compat & 1); compat >>>= 1; }
    const flags = [...d.slice(6, 12)];
    while (flags.length && !flags.at(-1)) flags.pop();
    t.codec = `hvc1.${['', 'A', 'B', 'C'][d[1] >> 6]}${d[1] & 31}.${(rev >>> 0).toString(16)}.${d[1] & 32 ? 'H' : 'L'}${d[12]}${flags.map((f) => `.${f.toString(16).toUpperCase()}`).join('')}`;
    t.depth = (d[17] & 7) + 8;
  } else {
    const high = d[2] & 64, twelve = d[2] & 32;
    t.codec = `av01.${d[1] >> 5}.${String(d[1] & 31).padStart(2, '0')}${d[2] & 128 ? 'H' : 'M'}.${high ? (twelve ? '12' : '10') : '08'}`;
  }
  return t;
}
// The same index from what electron/matroska.js found.
export function fromMatroska({ tracks }) {
  const out = {};
  for (const t of tracks) {
    const one = { type: t.codec, timescale: t.timescale, start: t.start, samples: t.samples, duration: t.duration, codec: '' }, p = t.private;
    if (t.kind === 'video') {
      if (t.alpha) throw new Error('A see-through picture is read another way.');
      const kind = { 'V_MPEG4/ISO/AVC': 'avcC', 'V_MPEGH/ISO/HEVC': 'hvcC', V_AV1: 'av1C' }[t.codec];
      if (kind && p?.length > 3) Object.assign(one, described(kind, p)); else if (t.codec === 'V_VP9') one.codec = `vp09.0${t.bits > 8 ? 2 : 0}.51.${t.bits > 8 ? '10' : '08'}`; else if (t.codec === 'V_VP8') one.codec = 'vp8';
      Object.assign(one, { width: t.width, height: t.height, rotation: 0 });
    } else {
      Object.assign(one, { rate: t.rate, channels: t.channels, ...(p && { description: p }) });
      if (/^A_AAC/.test(t.codec) && p) one.codec = `mp4a.40.${p[0] >> 3}`; else if (t.codec === 'A_MPEG/L3') { one.codec = 'mp3'; delete one.description; } else if (t.codec === 'A_OPUS') { one.codec = 'opus'; one.rate = 48000; } else if (t.codec === 'A_VORBIS') one.codec = 'vorbis'; else if (t.codec === 'A_FLAC') one.codec = 'flac'; else if (t.codec === 'A_PCM/INT/LIT') one.codec = { 16: 'pcm-s16', 24: 'pcm-s24', 32: 'pcm-s32' }[t.bits] || ''; else if (t.codec === 'A_PCM/FLOAT/IEEE') one.codec = 'pcm-f32';
    }
    out[t.kind] ||= one;
  }
  return out;
}

function videoEntry(v, e) {
  const t = { width: u16(v, e.from + 24), height: u16(v, e.from + 26), type: e.type }, inside = boxes(v, e.from + 78, e.to);
  const get = (n) => inside.find((b) => b.type === n);
  let b;
  const kind = ['avcC', 'hvcC', 'av1C'].find(get);
  if (kind) Object.assign(t, described(kind, bytes(v, get(kind))));
  else if ((b = get('vpcC'))) {
    const d = bytes(v, b);
    t.codec = `${e.type === 'vp08' ? 'vp8' : `vp09.${[d[4], d[5], d[6] >> 4].map((n) => String(n).padStart(2, '0')).join('.')}`}`;
  } else t.codec = '';
  return t;
}

function soundEntry(v, e) {
  const version = u16(v, e.from + 8), t = { type: e.type, channels: u16(v, e.from + 16), bits: u16(v, e.from + 18), rate: u32(v, e.from + 24) >>> 16, codec: '' };
  let inside = boxes(v, e.from + 28 + (version === 1 ? 16 : version === 2 ? 36 : 0), e.to);
  const wave = inside.find((b) => b.type === 'wave');
  if (wave) inside = [...inside, ...boxes(v, wave.from, wave.to)];
  const esds = inside.find((b) => b.type === 'esds');
  if (e.type === 'mp4a' && esds) {
    // Descriptors within descriptors: 3 (stream), 4 (decoder), 5 (its settings).
    const d = bytes(v, esds);
    let o = 4, object = 0x40;
    while (o < d.length) {
      const tag = d[o++];
      let len = 0, c;
      do { c = d[o++]; len = (len << 7) | (c & 127); } while (c & 128);
      if (tag === 3) o += 3; else if (tag === 4) { object = d[o]; o += 13; } else if (tag === 5) { t.description = d.slice(o, o + len); break; } else o += len;
    }
    if (object === 0x40 && t.description?.length) {
      const kind = t.description[0] >> 3, r = ((t.description[0] & 7) << 1) | (t.description[1] >> 7);
      const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
      if (kind < 31) { t.codec = `mp4a.40.${kind}`; if (rates[r]) t.rate = rates[r]; const ch = (t.description[1] >> 3) & 15; if (ch) t.channels = ch === 7 ? 8 : ch; }
    } else if (object === 0x6b || object === 0x69) { t.codec = 'mp3'; delete t.description; }
  } else if (e.type === 'Opus') { t.codec = 'opus'; t.rate = 48000; }
  return t;
}

function samples(v, stbl) {
  const get = (n) => child(v, stbl, n), stsz = get('stsz'), n = stsz ? u32(v, stsz.from + 8) : 0, same = stsz ? u32(v, stsz.from + 4) : 0;
  const s = { n, offset: new Float64Array(n), size: new Uint32Array(n), dts: new Float64Array(n), cts: new Float64Array(n), dur: new Float64Array(n), key: new Uint8Array(n) };
  for (let i = 0; i < n; i++) s.size[i] = same || u32(v, stsz.from + 12 + i * 4);
  const stts = get('stts');
  for (let e = 0, i = 0, t = 0, o = stts.from + 8; e < u32(v, stts.from + 4); e++, o += 8) for (let c = u32(v, o), d = u32(v, o + 4); c && i < n; c--, i++, t += d) { s.dts[i] = s.cts[i] = t; s.dur[i] = d; }
  const ctts = get('ctts');
  if (ctts) for (let e = 0, i = 0, o = ctts.from + 8; e < u32(v, ctts.from + 4); e++, o += 8) for (let c = u32(v, o), d = v.getInt32(o + 4); c && i < n; c--, i++) s.cts[i] += d;
  const stss = get('stss');
  if (stss) for (let i = 0; i < u32(v, stss.from + 4); i++) { const k = u32(v, stss.from + 8 + i * 4) - 1; if (k < n) s.key[k] = 1; } else s.key.fill(1);
  const stsc = get('stsc'), stco = get('stco'), co64 = get('co64'), co = stco || co64, chunks = co ? u32(v, co.from + 4) : 0, runs = u32(v, stsc.from + 4);
  for (let c = 0, r = 0, i = 0; c < chunks && i < n; c++) {
    while (r + 1 < runs && u32(v, stsc.from + 8 + (r + 1) * 12) <= c + 1) r++;
    let at = stco ? u32(v, co.from + 8 + c * 4) : u64(v, co.from + 8 + c * 8);
    for (let k = u32(v, stsc.from + 8 + r * 12 + 4); k && i < n; k--, i++) { s.offset[i] = at; at += s.size[i]; }
  }
  return s;
}
