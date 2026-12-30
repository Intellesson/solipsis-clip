// The sound of the range, from what Narrative Studio sent.

import { host } from '../../host.js';
import { rangeDur } from './clock.js';
import { RATE, state } from './state.js';

let mixBuffer = null, mixKey = '';
export function invalidateMix() { mixBuffer = null; mixKey = ''; }

const buffers = new Map();   // sound id -> AudioBuffer
export async function decodeSound(s) {
  if (buffers.has(s.id)) return buffers.get(s.id);
  const url = host.soundUrl(s);
  if (!url) return null;
  const buf = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await (await fetch(url)).arrayBuffer());
  buffers.set(s.id, buf);
  return buf;
}
export const voiceSound = () => host.pack.sounds.find((s) => s.voice);
export const hasMediaTracks = () => host.pack.sounds.some((s) => !s.voice);

// The voice, with the music and effects if the design has them on.
export async function buildMix() {
  const { start, end } = state.flow.range, key = `${start.toFixed(3)}:${end.toFixed(3)}:${state.flow.includeMedia ? 'm' : 'v'}`;
  if (mixBuffer && mixKey === key) return mixBuffer;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(rangeDur() * RATE) + 1), RATE);
  for (const s of host.pack.sounds) {
    if (!s.voice && !state.flow.includeMedia) continue;
    const buf = await decodeSound(s).catch((err) => { console.warn('NarrativeFlow: a sound could not be read:', err); return null; });
    if (!buf || start >= buf.duration) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0, start);
  }
  mixBuffer = await ctx.startRendering();
  mixKey = key;
  return mixBuffer;
}
