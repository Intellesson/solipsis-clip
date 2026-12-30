// svgsize.js - give an SVG a viewBox and pixel size so it rasterises: Chromium
// decodes an unsized SVG to nothing and a small one blurry. Returns
// { svg, width, height }, or null when the file gives no usable size.

// "120", "120px"; other units cannot be resolved here and count as no size.
function px(v) {
  if (v == null) return null;
  const m = /^\s*([\d.]+)\s*(px)?\s*$/i.exec(String(v));
  return m ? Number(m[1]) : null;
}

function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? (m[2] != null ? m[2] : m[3]) : null;
}

function stripAttr(tag, name) {
  return tag.replace(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`, 'ig'), '');
}

export function sizeSvgMarkup(text, { fitTo = 0, maxSide = 4096 } = {}) {
  const src = String(text || '');
  const open = /<svg\b[^>]*>/i.exec(src);
  if (!open) return null;
  const tag = open[0];
  let vb = attr(tag, 'viewBox');
  let vbParts = vb ? vb.trim().split(/[\s,]+/).map(Number) : null;
  if (vbParts && (vbParts.length !== 4 || vbParts.some((n) => !Number.isFinite(n)) || vbParts[2] <= 0 || vbParts[3] <= 0)) vbParts = null;
  const aw = px(attr(tag, 'width'));
  const ah = px(attr(tag, 'height'));

  let w = aw && aw > 0 ? aw : (vbParts ? vbParts[2] : null);
  let h = ah && ah > 0 ? ah : (vbParts ? vbParts[3] : null);
  if (!w || !h) return null;
  // A viewBox makes scaling the size scale the drawing instead of cropping it.
  if (!vbParts) vbParts = [0, 0, w, h];

  if (fitTo > 0) {
    const s = fitTo / Math.max(w, h);
    if (s > 1) { w *= s; h *= s; }
  }
  const cap = maxSide / Math.max(w, h);
  if (cap < 1) { w *= cap; h *= cap; }
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));

  let out = stripAttr(stripAttr(stripAttr(tag, 'width'), 'height'), 'viewBox');
  out = out.replace(/<svg\b/i, `<svg width="${w}" height="${h}" viewBox="${vbParts.join(' ')}"`);
  return { svg: src.slice(0, open.index) + out + src.slice(open.index + tag.length), width: w, height: h };
}
