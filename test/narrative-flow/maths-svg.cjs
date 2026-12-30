#!/usr/bin/env node
/*
 * maths-svg.cjs - sizing an SVG's root tag so NarrativeFlow can rasterise it
 * (flow/svgsize.js): createImageBitmap refuses SVG and an unsized
 * SVG decodes to nothing through an <img>.
 *
 *   node test/narrative-flow/maths-svg.cjs       exit 0 = green
 */

'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

let failures = 0;
let current = '';
function t(name) { current = name; }
function ok(cond, detail) {
  console.log(`  ${cond ? '✓' : '✗'} ${current}${detail ? ` - ${detail}` : ''}`);
  if (!cond) failures += 1;
}
const rootTag = (svg) => /<svg\b[^>]*>/i.exec(svg)[0];
const attr = (tag, n) => { const m = new RegExp(`\\s${n}="([^"]*)"`).exec(tag); return m ? m[1] : null; };

(async () => {
  const M = await import(pathToFileURL(path.join(__dirname, '..', '..', 'app', 'extensions', 'narrative-flow', 'flow', 'svgsize.js')).href);
  const { sizeSvgMarkup } = M;

  console.log('A. an unsized SVG gets its size from the viewBox');
  const un = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="red"/></svg>';
  let r = sizeSvgMarkup(un);
  t('width and height come from the viewBox');
  ok(r && r.width === 200 && r.height === 100, r && `${r.width}x${r.height}`);
  t('the root tag carries them and keeps the viewBox');
  ok(r && attr(rootTag(r.svg), 'width') === '200' && attr(rootTag(r.svg), 'height') === '100' && attr(rootTag(r.svg), 'viewBox') === '0 0 200 100', r && rootTag(r.svg));
  t('nothing before or after the root tag is touched');
  ok(r && r.svg.startsWith('<?xml version="1.0"?>\n') && r.svg.endsWith('<rect width="200" height="100" fill="red"/></svg>'));

  console.log('B. scaled to the frame, keeping the aspect');
  r = sizeSvgMarkup(un, { fitTo: 1920 });
  t('the longer side becomes the frame\'s');
  ok(r && r.width === 1920 && r.height === 960, r && `${r.width}x${r.height}`);
  t('the viewBox is unchanged, so the drawing scales rather than crops');
  ok(r && attr(rootTag(r.svg), 'viewBox') === '0 0 200 100');
  t('a drawing already larger than the frame is not shrunk by fitTo');
  const big = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 1000"/>';
  r = sizeSvgMarkup(big, { fitTo: 1920 });
  ok(r && r.width === 3000 && r.height === 1000, r && `${r.width}x${r.height}`);
  t('...but is capped at maxSide');
  r = sizeSvgMarkup(big, { fitTo: 1920, maxSide: 2048 });
  ok(r && r.width === 2048 && r.height === 683, r && `${r.width}x${r.height}`);

  console.log('C. a sized SVG');
  const sized = '<svg xmlns="http://www.w3.org/2000/svg" width="120px" height=\'60\'><circle r="5"/></svg>';
  r = sizeSvgMarkup(sized);
  t('pixel width/height are read, px unit or not, either quote');
  ok(r && r.width === 120 && r.height === 60, r && `${r.width}x${r.height}`);
  t('it gains a viewBox from that size, so scaling it later scales the drawing');
  ok(r && attr(rootTag(r.svg), 'viewBox') === '0 0 120 60', r && rootTag(r.svg));
  r = sizeSvgMarkup(sized, { fitTo: 600 });
  t('and scales like an unsized one');
  ok(r && r.width === 600 && r.height === 300 && attr(rootTag(r.svg), 'viewBox') === '0 0 120 60', r && `${r.width}x${r.height}`);
  t('the old width/height attributes are replaced, not duplicated');
  ok(r && (rootTag(r.svg).match(/\swidth=/g) || []).length === 1 && (rootTag(r.svg).match(/\sheight=/g) || []).length === 1, r && rootTag(r.svg));

  console.log('D. what cannot be sized is refused, not guessed');
  t('no viewBox and no numeric size');
  ok(sizeSvgMarkup('<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"/>') === null);
  t('a percentage size with a viewBox uses the viewBox');
  r = sizeSvgMarkup('<svg width="100%" height="100%" viewBox="0 0 50 50"/>');
  ok(r && r.width === 50 && r.height === 50);
  t('not an SVG at all');
  ok(sizeSvgMarkup('<html></html>') === null && sizeSvgMarkup('') === null);
  t('a broken viewBox falls back to the pixel size');
  r = sizeSvgMarkup('<svg width="40" height="20" viewBox="0 0 x 20"/>');
  ok(r && r.width === 40 && r.height === 20 && attr(rootTag(r.svg), 'viewBox') === '0 0 40 20', r && rootTag(r.svg));

  console.log(failures ? `\n${failures} FAILED` : '\nall green');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
