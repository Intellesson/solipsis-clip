// Exporting: every picture and every sample, through the same drawing and
// mixing as the preview, written to the file in pieces as it goes. It is always
// the whole project, whatever pre-comp is open.

import { ed, wholeRange } from './editor.js';
import { drawFrame, collect, waitReady } from './render.js';
import { Pictures, RATE } from './media.js';
import { Mix } from './mixer.js';
import { projectEnd } from './model.js';
import { atFrame, frameTicks, fpsOf, secs } from './time.js';
import { yieldToPage } from './pageyield.js';
import { Muxer, StreamTarget } from '../vendor/mp4-muxer.mjs';

export const span = (p = ed.whole, range = wholeRange()) => {
  const [a, b] = range || [0, projectEnd(p)], step = frameTicks(p.rate);
  return { first: Math.round(a / step), last: Math.max(Math.round(a / step) + 1, Math.ceil(b / step - 1e-6)) };
};
// The pictures and sound of a project in turn, at any size and rate: what an
// encoder of any kind is fed. o: { project, range: [a, b] | null, width, height,
// fps: [n, d], fit: 'bars' | 'fill' | 'stretch', clear, over(ctx, w, h, t) }.
// put.sound(Float32Array of L, R in turn), then put.start(pass), put.picture(bytes of RGBA), put.done().
export async function exportThrough({ project: p, range, width, height, fps, fit = 'bars', clear = false, over = null, sound = true, picture = true, passes = 1 }, put, job) {
  const step = frameTicks(p.rate), a = range ? Math.round(range[0] / step) * step : 0, b = range ? Math.round(range[1] / step) * step : Math.ceil(projectEnd(p) / step - 1e-6) * step;
  if (!(b > a)) throw new Error('There is nothing there to export.');
  await waitReady(p);
  const share = !picture ? 1 : sound ? 0.05 : 0;
  if (sound) {
    const mix = new Mix(p), s0 = Math.round(secs(a) * RATE), s1 = Math.round(secs(b) * RATE);
    for (let at = s0; at < s1; at += RATE) {
      if (job.cancelled()) return false;
      const n = Math.min(RATE, s1 - at), [L, R] = await mix.take(at, n), out = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { out[i * 2] = L[i]; out[i * 2 + 1] = R[i]; }
      await put.sound(new Uint8Array(out.buffer)); job.progress(share * ((at + n - s0) / (s1 - s0)), 'Sound'); await yieldToPage();
    }
  }
  if (!picture) { await put.start(1); await put.done(); return true; }
  const each = frameTicks(fps), total = Math.max(1, Math.round((b - a) / each)), sx = width / p.size[0], sy = height / p.size[1], k = fit === 'fill' ? Math.max(sx, sy) : Math.min(sx, sy), same = Math.abs(sx - sy) < 0.002;
  const c = new OffscreenCanvas(width, height), g = c.getContext('2d'), whole = same ? null : new OffscreenCanvas(Math.max(2, Math.round(p.size[0] * (fit === 'stretch' ? Math.max(sx, sy) : k))), Math.max(2, Math.round(p.size[1] * (fit === 'stretch' ? Math.max(sx, sy) : k)))), w = whole?.getContext('2d');
  for (let pass = 1; pass <= passes; pass++) {
    const pictures = new Pictures(10), bytes = new Uint8Array(width * height * 4);
    await put.start(pass);
    try {
      for (let i = 0; i < total; i++) {
        if (job.cancelled()) return false;
        const t = Math.min(b - 1, Math.round(a + i * each)), frames = await collect(p, t, pictures);
        if (same) drawFrame(g, p, t, frames, { scale: sx, clear });
        else { drawFrame(w, p, t, frames, { scale: whole.width / p.size[0], clear }); g.setTransform(1, 0, 0, 1, 0, 0); if (clear) g.clearRect(0, 0, width, height); else { g.fillStyle = '#000'; g.fillRect(0, 0, width, height); } if (fit === 'stretch') g.drawImage(whole, 0, 0, width, height); else g.drawImage(whole, (width - whole.width) / 2, (height - whole.height) / 2); }
        if (over) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); over(g, width, height, t); g.restore(); }
        // A video frame's copy comes straight off the graphics card; one with see-through parts must be asked of the canvas, which undoes its multiplying.
        if (clear) bytes.set(g.getImageData(0, 0, width, height).data); else { const f = new VideoFrame(c, { timestamp: 0, alpha: 'discard' }); try { await f.copyTo(bytes, { format: 'RGBA', layout: [{ offset: 0, stride: width * 4 }] }); } finally { f.close(); } }
        await put.picture(bytes);
        job.progress(share + (1 - share) * ((pass - 1 + (i + 1) / total) / passes), `${i + 1} of ${total}${passes > 1 ? `, pass ${pass}` : ''}`);
        await yieldToPage();
      }
    } finally { pictures.close(); }
    await put.done();
  }
  return true;
}

const drained = async (enc, top = 8) => { while (enc.encodeQueueSize > top && enc.state === 'configured') await new Promise((r) => setTimeout(r, 4)); };

export async function supportedVideo(width, height, fps, bitrate) {
  const at = { width, height, framerate: fps, bitrate, bitrateMode: 'variable', latencyMode: 'quality' }, big = width * height > 2088960;
  const out = [];
  for (const [id, label, mux, codecs] of [['h264', 'H.264', 'avc', big ? ['avc1.640034', 'avc1.640033'] : ['avc1.64002a', 'avc1.640028', 'avc1.4d0028', 'avc1.42001f']], ['hevc', 'HEVC', 'hevc', [big ? 'hvc1.1.6.L156.B0' : 'hvc1.1.6.L123.B0']], ['av1', 'AV1', 'av1', [big ? 'av01.0.13M.08' : 'av01.0.09M.08']]]) {
    for (const codec of codecs) {
      const c = { ...at, codec, ...(mux === 'avc' && { avc: { format: 'avc' } }), ...(mux === 'hevc' && { hevc: { format: 'hevc' } }) };
      if (await VideoEncoder.isConfigSupported(c).then((r) => r.supported, () => false)) { out.push({ id, label, mux, config: c }); break; }
    }
  }
  return out;
}

// job: { progress(done, text), cancelled() }. project and range: as they were when it
// was asked for (snapshot()).
export const snapshot = () => ({ project: structuredClone(ed.whole), range: wholeRange()?.slice() || null });
export async function exportMp4({ project: p, range, codec, width, height, bitrate, sound, write }, job) {
  const { first, last } = span(p, range), scale = width / p.size[0], fps = fpsOf(p.rate);
  await waitReady(p);
  let failed = null, writing = Promise.resolve();
  const target = new StreamTarget({ onData: (data, at) => { const copy = data.slice(); writing = writing.then(() => write(at, copy)).catch((e) => { failed ||= e; }); }, chunked: true, chunkSize: 4 << 20 });
  const muxer = new Muxer({ target, fastStart: false, firstTimestampBehavior: 'offset', video: { codec: codec.mux, width, height, frameRate: Math.round(fps) }, ...(sound && { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: RATE } }) });
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { failed ||= e; } });
  venc.configure({ ...codec.config, width, height, bitrate });
  let aenc = null;
  if (sound) {
    aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { failed ||= e; } });
    aenc.configure({ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 });
  }
  const pictures = new Pictures(10), mix = new Mix(p), c = new OffscreenCanvas(width, height), ctx = c.getContext('2d');
  const total = last - first, zero = atFrame(first, p.rate), s0 = Math.round(secs(zero) * RATE), s1 = Math.round(secs(atFrame(last, p.rate)) * RATE);
  let heard = s0;
  try {
    for (let i = 0; i < total; i++) {
      if (failed) throw failed;
      if (job.cancelled()) return false;
      const t = atFrame(first + i, p.rate), frames = await collect(p, t, pictures);
      drawFrame(ctx, p, t, frames, { scale });
      const at = Math.round((secs(t - zero)) * 1e6), f = new VideoFrame(c, { timestamp: at, duration: Math.round(1e6 / fps), alpha: 'discard' });
      venc.encode(f, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 });
      f.close();
      await drained(venc);
      // The sound goes along with the picture, a second at a time.
      while (aenc && heard < s1 && (heard - s0) / RATE <= i / fps + 1) {
        const n = Math.min(RATE, s1 - heard), [L, R] = await mix.take(heard, n), data = new Float32Array(n * 2);
        for (let k = 0; k < n; k++) { data[k] = Math.max(-1, Math.min(1, L[k])); data[n + k] = Math.max(-1, Math.min(1, R[k])); }
        const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(((heard - s0) / RATE) * 1e6), data });
        aenc.encode(a);
        a.close();
        heard += n;
        await drained(aenc, 60);
      }
      job.progress((i + 1) / total, `${i + 1} of ${total}`);
      if (i % 4 === 0) { await writing; await yieldToPage(); }
    }
    await venc.flush();
    await aenc?.flush();
    if (failed) throw failed;
    muxer.finalize();
    await writing;
    if (failed) throw failed;
    return true;
  } finally {
    pictures.close();
    for (const e of [venc, aenc]) if (e && e.state !== 'closed') e.close();
  }
}

export async function exportWav({ project: p, range, write }, job) {
  const { first, last } = span(p, range), a = Math.round(secs(atFrame(first, p.rate)) * RATE), b = Math.round(secs(atFrame(last, p.rate)) * RATE), n = b - a;
  if (n * 4 > 0xffffff00) throw new Error('That is too long for a WAV file.');
  const h = new DataView(new ArrayBuffer(44)), word = (o, s) => [...s].forEach((x, i) => h.setUint8(o + i, x.charCodeAt(0)));
  word(0, 'RIFF'); h.setUint32(4, 36 + n * 4, true); word(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true); h.setUint32(24, RATE, true); h.setUint32(28, RATE * 4, true); h.setUint16(32, 4, true); h.setUint16(34, 16, true); word(36, 'data'); h.setUint32(40, n * 4, true);
  await write(0, new Uint8Array(h.buffer));
  const mix = new Mix(p);
  for (let at = 0; at < n; at += RATE) {
    if (job.cancelled()) return false;
    const k = Math.min(RATE, n - at), [L, R] = await mix.take(a + at, k), out = new Int16Array(k * 2);
    for (let i = 0; i < k; i++) { out[i * 2] = Math.round(Math.max(-1, Math.min(1, L[i])) * 32767); out[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, R[i])) * 32767); }
    await write(44 + at * 4, new Uint8Array(out.buffer));
    job.progress((at + k) / n, 'Sound');
    await yieldToPage();
  }
  return true;
}

export async function exportPictures({ project: p, range, file, name, width, clear }, job) {
  const { first, last } = span(p, range), pictures = new Pictures(10), scale = width / p.size[0], total = last - first;
  const c = new OffscreenCanvas(width, Math.round(p.size[1] * scale)), ctx = c.getContext('2d');
  await waitReady(p);
  try {
    for (let i = 0; i < total; i++) {
      if (job.cancelled()) return false;
      const t = atFrame(first + i, p.rate);
      drawFrame(ctx, p, t, await collect(p, t, pictures), { scale, clear });
      await file(`${name}_${String(i).padStart(5, '0')}.png`, new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
      job.progress((i + 1) / total, `${i + 1} of ${total}`);
      await yieldToPage();
    }
    return true;
  } finally { pictures.close(); }
}
