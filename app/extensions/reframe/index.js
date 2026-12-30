// Reframe: fills the frame with a clip and moves it to keep the faces in sight.
import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { findClip } from '/js/model.js';
import { working } from '/js/loading.js';
import { flash } from '/js/app.js';
import { ask } from '/js/dialog.js';
import { sizeOf } from '/js/render.js';
import { facesIn } from '/ext/face-blur/index.js';
import { framesOf } from '/ext/tracking/look.js';
import { lookAt } from './path.js';

const filmed = () => selectedClips().filter((c) => c.kind === 'video' || c.kind === 'image' || c.comp);
export async function reframe(clips, zoom = 100, mark = true) {
  const p = ed.project, [W, H] = p.size, found = [];
  for (const c of clips) { const faces = (await working('Finding Faces', (job) => facesIn(c, job, 0.4))) || []; found.push(faces); }
  if (mark) checkpoint('Reframe'); let n = 0;
  clips.forEach((c, i) => {
    const [w, h] = sizeOf(p, c, 0), k = (Math.max(W / w, H / h) * zoom) / 100, look = lookAt(found[i], framesOf(c), [w, h], [W / 2 / k, H / 2 / k]); c.scaleX = c.scaleY = k * 100; c.rotation = c.anchorX = c.anchorY = 0; c.x = c.y = 0; if (!look) return; n++;
    for (const [key, half] of [['x', w / 2], ['y', h / 2]]) { const l = look[key].map(([t, v]) => [t, Math.round((half - v) * k * 10) / 10, 'linear']); c[key] = l.length > 1 && l.some((q) => Math.abs(q[1] - l[0][1]) > 1) ? { k: l } : l[0][1]; }
  });
  changed('doc'); return n;
}
const SIZES = { same: null, '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350], '16:9': [1920, 1080] };
export function activate(api) {
  api.commands.add('reframe.go', async () => { const o = await ask('Reframe', [{ key: 'size', label: 'Picture', options: [['same', `As It Is (${ed.project.size.join(' × ')})`], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5'], ['16:9', '16:9']], value: 'same' }, { key: 'zoom', label: 'Zoom', value: 100, min: 100, max: 400, unit: '%' }], ['Reframe']); if (!o || o.button === 'Cancel') return null; const clips = filmed(); checkpoint('Reframe'); if (SIZES[o.size]) ed.project.size = [...SIZES[o.size]]; const n = await reframe(clips, o.zoom, false); flash(n ? 'The faces are kept in the picture' : 'No faces were found; it is in the middle'); return n; }, { label: '&Reframe…', menu: 'Clip', enabled: () => filmed().length > 0 });
  api.menus.add({ path: 'E&xtensions/&Reframe', label: '&Reframe…', command: 'reframe.go' });
  api.agent.tool({ name: 'reframe', kind: 'edit', description: 'Fills the project\'s frame with clips and moves each to keep the faces in it: for making a tall or square video of a wide one. Set the project\'s size first. Without a face the clip is in the middle.', input_schema: { type: 'object', properties: { clips: { type: 'array', items: { type: 'string' } }, zoom: { type: 'number' } }, required: ['clips'] }, async run({ clips, zoom = 100 }) { const l = clips.map((id) => { const c = findClip(ed.project, id)?.clip; if (!c) throw new Error(`There is no clip ${id}.`); return c; }); return `Faces were found in ${await reframe(l, zoom)} of ${l.length}.`; } });
}
