// Playing, stopping and seeking.

import { introLead, videoDur } from './clock.js';
import { draw } from './drawing.js';
import { clamp } from './helpers.js';
import { buildMix } from './mix.js';
import { els, RATE, state } from './state.js';

export let audioCtx = null;
export const setAudioCtx = (v) => { audioCtx = v; return v; };

export let srcNode = null;
export const setSrcNode = (v) => { srcNode = v; return v; };

export let playStartedAt = 0;
export const setPlayStartedAt = (v) => { playStartedAt = v; return v; };

export let playFromT = 0;
export const setPlayFromT = (v) => { playFromT = v; return v; };

export let rafId = 0;
export const setRafId = (v) => { rafId = v; return v; };

// Bumped by every stop(), so a play() still awaiting the mix knows it is stale.
export let playGen = 0;
export const setPlayGen = (v) => { playGen = v; return v; };

export function seek(t) {
  state.playT = clamp(t, -introLead(), videoDur());
  if (state.playing) { stop(); play(); } else draw(state.playT);
}

export function syncTransport() {
  const label = state.playing ? '⏸' : '▶';
  els.play.textContent = label;
  els.play2.textContent = label;
}

export async function play() {
  if (state.playing) return;
  state.playing = true;
  const gen = ++playGen;
  const stale = () => gen !== playGen;
  syncTransport();
  // If audio fails (no device, suspended context) the playhead runs on the wall clock.
  try {
    if (!audioCtx) audioCtx = new AudioContext({ sampleRate: RATE });
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    const mix = await buildMix();
    if (stale()) return;
    srcNode = audioCtx.createBufferSource();
    srcNode.buffer = mix;
    srcNode.connect(audioCtx.destination);
    // In the intro the source waits, then plays from the narration's head.
    srcNode.start(audioCtx.currentTime + Math.max(0, -state.playT), Math.max(0, state.playT));
    playStartedAt = audioCtx.currentTime;
  } catch (e) {
    console.warn('NarrativeFlow: audio preview unavailable', e);
    srcNode = null;
  }
  // The failure path awaited too; a stale play must not take over the clock.
  if (stale()) return;
  playFromT = state.playT;
  // The AudioContext clock is the master when there is audio.
  const wallStart = performance.now();
  const tick = () => {
    if (!state.playing) return;
    const t = srcNode
      ? playFromT + (audioCtx.currentTime - playStartedAt)
      : playFromT + (performance.now() - wallStart) / 1000;
    // Past the mix the audio clock counts on in silence under the ending.
    if (t >= videoDur()) { stop(); state.playT = -introLead(); draw(state.playT); return; }
    state.playT = t;
    draw(t);
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

export function stop() {
  state.playing = false;
  playGen += 1;
  syncTransport();
  cancelAnimationFrame(rafId);
  if (srcNode) { try { srcNode.stop(); } catch { /* already stopped */ } srcNode = null; }
}
export function togglePlay() { if (state.playing) { stop(); draw(state.playT); } else play(); }
