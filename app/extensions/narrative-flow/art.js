// The pictures a design draws with, decoded: file name -> bitmap, and
// matteRef(settings) -> the time map of a matte.

import { canvasDims } from './flow/canvassizes.js';
import { slotList, transitionOfAnim } from './flow/elements.js';
import { matteRef, matteSettings, matteTimeMap, SHIPPED_MATTES } from './flow/gltransition.js';
import { sizeSvgMarkup } from './flow/svgsize.js';
import { filesOf } from './chapter.js';

// An SVG as an <img>, sized from its viewBox (an unsized one decodes to nothing).
function svgImage(text, fitTo = 0) {
  const sized = sizeSvgMarkup(text, { fitTo });
  if (!sized) return Promise.resolve(null);
  const url = URL.createObjectURL(new Blob([sized.svg], { type: 'image/svg+xml' }));
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}
export async function loadPicture(assets, flow, file, url) {
  if (!file || !url || assets[file]) return;
  try {
    const blob = await (await fetch(url)).blob();
    if (!/\.svg$/i.test(file) && !/svg/i.test(blob.type)) { assets[file] = await createImageBitmap(blob); return; }
    const d = canvasDims(flow), img = await svgImage(await blob.text(), Math.max(d.w, d.h));
    if (!img) throw new Error('it has no size');
    try { assets[file] = await createImageBitmap(img); } catch { assets[file] = img; }
  } catch (err) { console.warn(`NarrativeFlow: ${file} could not be read:`, err); }
}
const building = new WeakMap();
// Until its map is there, a shot fades in.
export async function loadMatte(assets, flow, cfg, urlOf) {
  const plan = matteSettings(cfg), { name } = plan, key = matteRef(cfg);
  if (!building.has(assets)) building.set(assets, new Set());
  const busy = building.get(assets);
  if (!name || assets[key] || busy.has(key)) return;
  busy.add(key);
  try {
    let img;
    if (name.startsWith('asset:')) {
      const file = name.slice('asset:'.length);
      await loadPicture(assets, flow, file, urlOf(file));
      img = assets[file];
    } else {
      const m = SHIPPED_MATTES.find((x) => x.key === name);
      img = m && await svgImage(await (await fetch(new URL(`./flow/mattes/${m.file}`, import.meta.url))).text());
    }
    if (!img) return;
    const d = canvasDims(flow), map = matteTimeMap(img, { pattern: plan.pattern, density: plan.density, seed: plan.seed, aspect: d.w / Math.max(1, d.h) });
    if (map) assets[key] = map;
  } catch (err) { console.warn(`NarrativeFlow: the matte ${name} could not be made:`, err); } finally { busy.delete(key); }
}
export const transitionsIn = (el) => [el, ...Object.values((el && el.turns) || {})]
  .flatMap((o) => ['enter', 'exit'].flatMap((slot) => slotList(o && o.anims, slot).map(transitionOfAnim))).filter(Boolean);
export async function loadArt(assets, flow, urlOf) {
  await Promise.all(filesOf(flow).map((f) => loadPicture(assets, flow, f, urlOf(f))));
  const cfgs = [...flow.elements.map((el) => el.transition), ...flow.elements.flatMap(transitionsIn), flow.intro?.transition, flow.ending?.transition].filter((c) => c && c.matte);
  await Promise.all(cfgs.map((c) => loadMatte(assets, flow, c, urlOf)));
}
