// One project after another in the same window: every project counts its media's
// ids from the same start, so what is remembered of a file must go by the file.
import path from 'node:path';
import { dir, ff, start, js, ok, run } from './copy.mjs';

for (const [name, color, f] of [['one', 'red', 300], ['two', 'blue', 1200]]) {
  ff('-f', 'lavfi', '-i', `color=c=${color}:s=200x200`, '-frames:v', '1', `${name}.png`);
  ff('-f', 'lavfi', '-i', `sine=f=${f}:d=2:r=48000`, `${name}.wav`);
}
const file = (f) => JSON.stringify(path.join(dir, f));
// A project of its own with the picture and the sound: what the middle of the frame and the sound's pitch come to.
const look = (name) => js(`const { newProject } = await app.load('model'), e = await app.load('editor'), md = await app.load('media'), r = await app.load('render'), a = await app.load('apply');
  e.openProject(newProject());
  const [im, au] = await md.importFiles(await bridge.media.grant([${file(`${name}.png`)}, ${file(`${name}.wav`)}]));
  a.addMedia([im]); const pics = new md.Pictures(2), c = await r.frameCanvas(app.ed.project, 0, pics), p = [...c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data]; pics.close();
  const [L] = await md.soundOf(au, 0.5, 48000); let n = 0; for (let i = 1; i < L.length; i++) if (L[i - 1] < 0 && L[i] >= 0) n++;
  md.thumb(im, 0); await new Promise((q) => setTimeout(q, 700)); const t = md.thumb(im, 0), tp = t ? [...t.getContext('2d').getImageData(20, 20, 1, 1).data] : null;
  return { id: im.id, p, n, tp };`);
run(async () => {
  await start();
  const a = await look('one'), b = await look('two');
  ok('both projects count from the same id', a.id === b.id, [a.id, b.id]);
  ok('the first shows its own picture', a.p[0] > 200 && a.p[2] < 60, a.p);
  ok('the second shows its own too', b.p[2] > 200 && b.p[0] < 60, b.p);
  ok('with its own sound', Math.abs(a.n - 300) < 5 && Math.abs(b.n - 1200) < 5, [a.n, b.n]);
  ok('and its own small picture', b.tp && b.tp[2] > 200 && b.tp[0] < 60, b.tp);
});
