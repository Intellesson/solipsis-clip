// Reads an SVG into layers: { size: [w, h], layers: [{ name, box: [x, y, w, h],
// pivot: [x, y] or null, items }], left: [what couldn't be taken] }. An item is
// { d, m: its matrix, fill, rule, stroke, width, cap, join, dash, alpha }, a
// paint being '#rrggbb', or { kind: 'linear' | 'radial', p: numbers, stops: [[u, colour]], m }.
// The page itself works out styles and places, in a shadow tree nothing else sees.

const DRAWN = 'path,rect,circle,ellipse,line,polyline,polygon', SKIP = new Set(['defs', 'metadata', 'title', 'desc', 'style', 'script', 'symbol', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'pattern', 'filter', 'marker', 'namedview']);
const n = (el, k, or = 0) => { const v = el[k]?.baseVal?.value; return Number.isFinite(v) ? v : or; }, six = (m) => [m.a, m.b, m.c, m.d, m.e, m.f].map((v) => Math.round(v * 1e5) / 1e5);
function outline(el) {
  const t = el.localName; if (t === 'path') return el.getAttribute('d') || '';
  if (t === 'line') return `M${n(el, 'x1')} ${n(el, 'y1')}L${n(el, 'x2')} ${n(el, 'y2')}`;
  if (t === 'polyline' || t === 'polygon') { const p = [...el.points].map((q) => `${q.x} ${q.y}`); return p.length ? `M${p.join('L')}${t === 'polygon' ? 'Z' : ''}` : ''; }
  if (t === 'rect') { const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => n(el, k)); let rx = el.hasAttribute('rx') ? n(el, 'rx') : n(el, 'ry'), ry = el.hasAttribute('ry') ? n(el, 'ry') : rx; if (!w || !h) return ''; rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2); return rx && ry ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z` : `M${x} ${y}H${x + w}V${y + h}H${x}Z`; }
  const cx = n(el, 'cx'), cy = n(el, 'cy'), rx = t === 'circle' ? n(el, 'r') : n(el, 'rx'), ry = t === 'circle' ? rx : n(el, 'ry'); return rx && ry ? `M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z` : '';
}
const hex = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v))); return { hex: `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`, a }; };
function gradient(root, id, el, alpha) {
  let g = root.getElementById(id); if (!g || !/Gradient$/.test(g.localName)) return null; const get = (k) => { for (let q = g, i = 0; q && i < 8; q = root.getElementById((q.getAttribute('href') || q.getAttribute('xlink:href') || '').slice(1)), i++) if (q.hasAttribute(k)) return q.getAttribute(k); return null; };
  const user = get('gradientUnits') === 'userSpaceOnUse', b = el.getBBox(), svg = el.ownerSVGElement.viewBox.baseVal, num = (k, or, full) => { const v = get(k); return v === null ? or : v.endsWith('%') ? (parseFloat(v) / 100) * full : parseFloat(v); }, W = user ? svg.width || 1 : 1, H = user ? svg.height || 1 : 1, D = user ? Math.hypot(W, H) / Math.SQRT2 : 1, linear = g.localName === 'linearGradient';
  const p = linear ? [num('x1', 0, W), num('y1', 0, H), num('x2', W, W), num('y2', 0, H)] : (() => { const cx = num('cx', W / 2, W), cy = num('cy', H / 2, H); return [num('fx', cx, W), num('fy', cy, H), 0, cx, cy, num('r', D / 2, D)]; })();
  let from = g; for (let i = 0; i < 8 && from && !from.querySelector('stop'); i++) from = root.getElementById((from.getAttribute('href') || from.getAttribute('xlink:href') || '').slice(1)); let last = 0;
  const stops = [...(from?.querySelectorAll('stop') || [])].map((s) => { const c = getComputedStyle(s), h = hex(c.stopColor) || { hex: '#000000', a: 1 }, o = s.getAttribute('offset') || '0'; last = Math.max(last, Math.min(1, o.endsWith('%') ? parseFloat(o) / 100 : parseFloat(o) || 0)); return [last, h.hex + Math.round(255 * h.a * parseFloat(c.stopOpacity || 1) * alpha).toString(16).padStart(2, '0')]; }); if (!stops.length) return null;
  const own = document.createElementNS('http://www.w3.org/2000/svg', 'g'); own.setAttribute('transform', get('gradientTransform') || ''); const t = own.transform.baseVal.consolidate()?.matrix, m = new DOMMatrix(user ? [1, 0, 0, 1, 0, 0] : [b.width || 1, 0, 0, b.height || 1, b.x, b.y]).multiply(t ? new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]) : new DOMMatrix());
  return { kind: linear ? 'linear' : 'radial', p, stops, m: six(m) };
}
export function readSVG(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), src = doc.documentElement; if (src.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('That is not an SVG that can be read.');
  for (const x of doc.querySelectorAll('script, foreignObject, image')) x.setAttribute('data-out', '1');
  const left = new Map(), miss = (k) => left.set(k, (left.get(k) || 0) + 1); for (const x of doc.querySelectorAll('[data-out]')) { if (x.localName !== 'script') miss(x.localName === 'image' ? 'picture' : 'text'); x.remove(); } for (const [q, k] of [['text', 'text'], ['[clip-path]', 'clipping'], ['[mask]', 'mask'], ['[filter]', 'filter']]) { const c = doc.querySelectorAll(q).length; if (c) left.set(k, (left.get(k) || 0) + c); }
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none'; const root = host.attachShadow({ mode: 'closed' }); document.body.append(host);
  try {
    const svg = document.importNode(src, true), vb = (src.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), px = (k) => { const v = parseFloat(src.getAttribute(k)); return /%$/.test(src.getAttribute(k) || '') ? NaN : v; }, w = vb.length === 4 && vb[2] > 0 ? vb[2] : px('width') || 300, h = vb.length === 4 && vb[3] > 0 ? vb[3] : px('height') || 150, x0 = vb.length === 4 ? vb[0] : 0, y0 = vb.length === 4 ? vb[1] : 0;
    svg.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`); svg.setAttribute('width', w); svg.setAttribute('height', h); svg.style.cssText += ';position:absolute;visibility:visible'; root.append(svg);
    for (let i = 0; i < 2000; i++) { const u = svg.querySelector('use'); if (!u) break; const to = root.getElementById((u.getAttribute('href') || u.getAttribute('xlink:href') || '').slice(1)), g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); for (const a of u.attributes) if (!/^(xlink:)?href$|^x$|^y$|^width$|^height$/.test(a.name)) g.setAttribute(a.name, a.value); g.setAttribute('transform', `${u.getAttribute('transform') || ''} translate(${n(u, 'x')} ${n(u, 'y')})`); if (to && !to.contains(u)) { const c = to.cloneNode(true); if (c.localName === 'symbol') g.append(...c.childNodes); else g.append(c); } u.replaceWith(g); }
    let tops = [...svg.children].filter((c) => !SKIP.has(c.localName)); while (tops.length === 1 && tops[0].localName === 'g' && [...tops[0].children].filter((c) => !SKIP.has(c.localName)).length > 1) tops = [...tops[0].children].filter((c) => !SKIP.has(c.localName));
    const base = svg.getScreenCTM().inverse(), nameOf = (c, i) => (c.getAttribute('inkscape:label') || c.getAttribute('data-name') || c.id || `Layer ${i + 1}`).replace(/_x([0-9A-F]{2})_/g, (_m, q) => String.fromCharCode(parseInt(q, 16))).replace(/_/g, ' ').slice(0, 80), layers = [];
    const loose = tops.every((c) => c.localName !== 'g');
    for (const [i, top] of (loose ? [svg] : tops).entries()) {
      const items = [], box = [Infinity, Infinity, -Infinity, -Infinity]; let pivot = null;
      for (const el of [...(top.matches(DRAWN) ? [top] : []), ...top.querySelectorAll(DRAWN)]) {
        if (el.closest('defs,symbol,clipPath,mask,pattern,marker')) continue; const M = base.multiply(el.getScreenCTM()), b = el.getBBox();
        if (/^pivot/i.test(el.id || el.getAttribute('inkscape:label') || '')) { const q = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(M); pivot = [q.x, q.y]; continue; }
        const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') continue; const d = outline(el); if (!d) continue;
        let alpha = 1; for (let q = el; q && q !== svg; q = q.parentElement) { const v = getComputedStyle(q); if (v.display === 'none') alpha = 0; alpha *= parseFloat(v.opacity); } if (alpha <= 0) continue;
        const paint = (v, o) => { const u = /url\("?#([^")]+)"?\)/.exec(v); if (u) return gradient(root, u[1], el, o); const c = v === 'none' ? null : hex(v); return c && c.a * o > 0 ? (c.a * o > 0.999 ? c.hex : c.hex + Math.round(c.a * o * 255).toString(16).padStart(2, '0')) : null; };
        const it = { d, m: six(M), fill: el.localName === 'line' ? null : paint(s.fill, parseFloat(s.fillOpacity)), stroke: paint(s.stroke, parseFloat(s.strokeOpacity)), width: parseFloat(s.strokeWidth) || 0, alpha: Math.round(alpha * 1000) / 1000 }; if (it.width <= 0) it.stroke = null; if (!it.fill && !it.stroke) continue;
        if (s.fillRule === 'evenodd') it.rule = 'evenodd'; if (it.stroke) { if (s.strokeLinecap !== 'butt') it.cap = s.strokeLinecap; if (s.strokeLinejoin !== 'miter') it.join = s.strokeLinejoin; const dash = s.strokeDasharray === 'none' ? [] : s.strokeDasharray.split(/[\s,]+/).map(parseFloat).filter(Number.isFinite); if (dash.some((v) => v > 0)) it.dash = dash; } items.push(it);
        const o = it.stroke ? (it.width / 2) * (it.join || it.cap === 'round' ? 1 : 1.5) : 0; for (const [x, y] of [[b.x - o, b.y - o], [b.x + b.width + o, b.y - o], [b.x + b.width + o, b.y + b.height + o], [b.x - o, b.y + b.height + o]]) { const q = new DOMPoint(x, y).matrixTransform(M); box[0] = Math.min(box[0], q.x); box[1] = Math.min(box[1], q.y); box[2] = Math.max(box[2], q.x); box[3] = Math.max(box[3], q.y); }
      }
      if (items.length) layers.push({ name: loose ? 'Drawing' : nameOf(top, i), box: [box[0] - 1, box[1] - 1, box[2] - box[0] + 2, box[3] - box[1] + 2].map((v) => Math.round(v * 100) / 100), pivot, items });
    }
    // Measured from the page's top left.
    for (const l of layers) { for (const it of l.items) { it.m[4] -= x0; it.m[5] -= y0; } l.box[0] -= x0; l.box[1] -= y0; if (l.pivot) l.pivot = [l.pivot[0] - x0, l.pivot[1] - y0]; }
    return { size: [w, h], layers, left: [...left].map(([k, c]) => `${c} ${k}`) };
  } finally { host.remove(); }
}
