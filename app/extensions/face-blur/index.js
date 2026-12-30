// Face Blur: finds the faces in a clip (electron/faces.js, Windows' own finder)
// and puts an Object Blur on each, following it between the pictures looked at.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { nextId, trackOf } from '/js/model.js';
import { timecode, frameTicks, TICKS } from '/js/time.js';
import { working } from '/js/loading.js';
import { flash } from '/js/app.js';
import { reader, framesOf } from '/ext/tracking/look.js';
import { follower, moved, fewer } from '/ext/tracking/flow.js';
import { joined } from './join.js';

const filmed = (c) => c.kind === 'video' || c.kind === 'image' || !!c.comp, one = () => selectedClips().find((c) => filmed(c) && trackOf(ed.project, c)?.kind === 'picture');
const quad = ([x, y, w, h]) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// The faces through a clip: [{ from, to, k: [[t, [x, y, w, h]]] }] in its own pixels; null: they can't be looked for here.
export async function facesIn(clip, job, every = 0.2) {
  const r = reader(clip, 960), step = frameTicks(ed.project.rate), all = framesOf(clip), gap = Math.max(1, Math.round((every * TICKS) / step)), list = [];
  let going = [];
  try {
    for (const [n, t] of all.entries()) {
      if (job?.cancelled()) return []; if (clip.kind === 'image' && n) break;
      const pic = await r.at(t), look = n % gap === 0 || n === all.length - 1, grey = pic.grey();
      for (const f of going) { const s = f.go.next(grey); if (s.good) { const c = moved(s.H, f.box[0] + f.box[2] / 2, f.box[1] + f.box[3] / 2), k = Math.min(1.6, Math.max(0.6, Math.hypot(s.H[0], s.H[3]))); f.now = [c[0] - (f.box[2] * k) / 2, c[1] - (f.box[3] * k) / 2, f.box[2] * k, f.box[3] * k]; } else f.lost++; f.k.push([t, f.now]); }
      if (look) {
        const jpg = new Uint8Array(await (await r.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer()), got = await window.bridge.faces.find(jpg); if (!got) return null;
        const { pairs, fresh } = joined(going.map((f) => f.now), got);
        for (const [i, j] of pairs) { const f = going[i], b = got[j].map((v, q) => v * 0.6 + f.now[q] * 0.4); f.box = f.now = b; f.k[f.k.length - 1] = [t, b]; f.seen = t; f.hits++; f.lost = 0; f.go = follower(grey, quad(b), 'turn'); }
        for (const j of fresh) { const f = { box: got[j], now: got[j], k: [[t, got[j]]], hits: 1, seen: t, lost: 0, go: follower(grey, quad(got[j]), 'turn') }; going.push(f); list.push(f); }
        // Let go of once it hasn't been found, or followed, for a while.
        going = going.filter((f) => t - f.seen < 1.5 * TICKS && f.lost < gap * 2);
      }
      if (n % 5 === 0) { job?.progress((n + 1) / all.length, timecode(clip.at + t, ed.project.rate)); await new Promise((q) => setTimeout(q)); }
    }
  } finally { r.close(); }
  // Found once and never again is no face. A little is added either side, as it may be there before it is found.
  return list.filter((f) => f.hits > 1 || clip.kind === 'image').map((f) => { const k = f.k.filter(([t]) => t <= f.seen + 0.5 * TICKS).map(([t, b]) => [t, b.map((v) => v / r.scale)]); return { from: Math.max(0, k[0][0] - Math.round(gap * step)), to: k.at(-1)[0] + Math.round(step), k }; });
}
export async function blurFaces(clip) {
  const faces = await working('Finding faces', (job) => facesIn(clip, job));
  if (!faces) { flash('Faces can only be found on Windows. Use Object Blur and Tracking here.'); return null; } if (!faces.length) { flash('No faces were found.'); return 0; }
  checkpoint('Face Blur'); const r = reader(clip, 960), [W, H] = r.size; r.close(); const r3 = (v) => Math.round(v * 1000) / 1000;
  for (const f of faces) {
    const col = (div, m) => fewer(f.k.map(([t, b]) => [t, r3(m(b) / div)]), 0.12).map(([t, v]) => [t, v, 'linear']), w = col(W / 100, (b) => b[2] * 1.45), big = Math.max(...f.k.map((q) => q[1][2])), on = [...w];
    if (f.from > 0) on.unshift([0, 0, 'hold'], [f.from, w[0][1], 'linear']); if (f.to < clip.length) { on.at(-1)[2] = 'hold'; on.push([f.to, 0, 'hold']); }
    clip.effects.push({ id: nextId(ed.project, 'e'), kind: 'object-blur', on: true, params: { style: 'blur', amount: Math.round(big * 0.22), color: '#000000', shape: 'oval', x: { k: col(W / 100, (b) => b[0] + b[2] / 2) }, y: { k: col(H / 100, (b) => b[1] + b[3] * 0.48) }, w: { k: on.filter((q, i, l) => !i || q[0] > l[i - 1][0]) }, h: { k: col(H / 100, (b) => b[3] * 1.75) }, angle: 0, feather: Math.round(big * 0.15), outside: false } });
  }
  changed('doc'); return faces.length;
}
export function activate(api) {
  api.commands.add('face-blur.find', () => blurFaces(one()), { label: 'Blur &Faces', menu: 'Clip', enabled: () => !!one() });
  api.menus.add({ path: 'E&xtensions/&Face Blur', label: 'Blur &Faces', command: 'face-blur.find' });
  api.agent.tool({ name: 'blur_faces', description: 'Finds the faces in a clip and puts an Object Blur on each, moving with it. Look at the result: faces turned away may be missed, and need an Object Blur with track_motion.', input_schema: { type: 'object', properties: { clip: { type: 'string' } }, required: ['clip'] }, kind: 'edit', async run(i) { const c = ed.project.tracks.flatMap((t) => t.clips).find((x) => x.id === i.clip); if (!c || !filmed(c)) throw new Error(`${i.clip} is not a clip with a picture.`); return { faces: await blurFaces(c) }; } });
}
