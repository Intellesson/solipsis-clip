// NarrativeFlow: a chapter from Narrative Studio as a clip, its words animated to
// its own voice. engine.js (flow/) draws a frame; this puts it on the timeline.

import { ed, changed, checkpoint } from '/js/editor.js';
import { working } from '/js/loading.js';
import { readyToListen } from '/js/hearing.js';
import { flash } from '/js/app.js';
import { el } from '/js/controls.js';
import { loadArt } from './art.js';
import { inRange, KEY, lengthsOf, linesOf, wholeDesign } from './chapter.js';
import { canvasDims } from './flow/canvassizes.js';
import { drawFrame } from './flow/engine.js';
import { closeEditor, openEditor, pictureUrl } from './frame.js';
import { videoTime } from './layout.js';
import { listenTo, receive } from './receive.js';

// What a design comes to, worked out again when it or the chapter changes.
const ready = new WeakMap();
function readyFor(pack) {
  const had = ready.get(pack);
  if (had && had.design === pack.design && had.lines === pack.lines && had.revision === ed.revision) return had;
  const flow = wholeDesign(pack.design, pack.totalSec);
  const now = { design: pack.design, lines: pack.lines, revision: ed.revision, dims: canvasDims(flow), flow: { ...flow, __totalSec: lengthsOf(flow).total }, drawn: inRange(linesOf(pack, flow.nudges), flow.range) };
  ready.set(pack, now);
  return now;
}

let pictures = {}, owner = null;   // decoded for the project that is open
async function getPictures(p = ed.whole) {
  const pack = p.ext[KEY];
  if (!pack) return;
  if (owner !== ed.path) { owner = ed.path; pictures = {}; }
  const mine = pictures, n = Object.keys(mine).length;
  await loadArt(mine, readyFor(pack).flow, pictureUrl);
  if (Object.keys(mine).length !== n) changed('media');
}

export function activate(api) {
  api.css('narrative-flow.css');
  const face = new FontFace('Josefin Sans', `url("${api.url('fonts/JosefinSans-VariableFont_wght.ttf')}")`, { weight: '100 700' });
  document.fonts.add(face);
  api.onDispose(() => document.fonts.delete(face));
  const lettering = face.load().then(() => changed('media'), (err) => console.error('Josefin Sans could not be loaded:', err));

  api.clips.add({
    kind: KEY, name: 'NarrativeFlow',
    size: (clip, t, p) => { const pack = p.ext[KEY]; if (!pack) return p.size; const { dims } = readyFor(pack); return [dims.w, dims.h]; },
    draw(ctx, clip, t, p) {
      const pack = p.ext[KEY];
      if (!pack) return;
      const { flow, drawn } = readyFor(pack);
      drawFrame(ctx, flow, drawn, videoTime(clip, t), pictures);
    },
  });
  api.render.ready('pictures', async (p) => { await lettering; await getPictures(p || ed.whole); });

  const edit = () => openEditor(api), has = () => !!ed.whole.ext[KEY];
  api.commands.add('narrative-flow.edit', edit, { label: 'Edit NarrativeFlow', enabled: has });
  api.menus.add({ path: 'E&xtensions/NarrativeFlow', label: '&Edit…', command: 'narrative-flow.edit' });
  // Done by itself as a chapter comes, if the speech model is there; this asks to download it.
  const lineUp = async () => {
    if (!(await readyToListen())) return;
    const p = ed.whole, pack = structuredClone(p.ext[KEY]);
    if (!(await working('Lining Up the Words', (job) => listenTo(p, pack, job)))) return;
    closeEditor(); checkpoint('Line Up the Words'); p.ext[KEY] = pack; changed('doc'); flash('The words are lined up with the voice');
  };
  api.commands.add('narrative-flow.line-up', lineUp, { label: 'Line Up the Words with the Voice', enabled: has });
  api.menus.add({ path: 'E&xtensions/NarrativeFlow', label: '&Line Up the Words with the Voice', command: 'narrative-flow.line-up' });
  api.properties.add({
    id: KEY, title: 'NarrativeFlow', order: 10, when: (clips) => clips.some((c) => c.kind === KEY),
    mount(b) { const go = el('button', 'nf-edit', 'Edit…'); go.addEventListener('click', edit); b.append(go); },
  });
  api.onChange((k) => {
    if (k.has('open')) receive(edit);
    if (k.has('open') || k.has('doc') || k.has('media')) getPictures().catch((err) => console.error(err));
  });
  api.onDispose(closeEditor);
}
