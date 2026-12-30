// The Scopes panel, read from the preview's own picture a few times a second.

import { ed } from '/js/editor.js';
import { el } from '/js/controls.js';

const W = 280, H = 190, N = 256;
const small = new OffscreenCanvas(W, 100), sg = small.getContext('2d', { willReadFrequently: true });
let canvas, kind, later = 0;
function draw() {
  later = 0;
  const from = document.getElementById('picture');
  if (!canvas?.isConnected || !from?.width) return;
  sg.drawImage(from, 0, 0, W, 100);
  const d = sg.getImageData(0, 0, W, 100).data, g = canvas.getContext('2d'), out = g.createImageData(W, H), o = out.data;
  for (let i = 3; i < o.length; i += 4) o[i] = 255;
  const dot = (x, y, c, k) => { const i = (Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x)))) * 4; o[i] += c[0] * k; o[i + 1] += c[1] * k; o[i + 2] += c[2] * k; };
  const y = (v) => H - 8 - (v / 255) * (H - 16), COL = [[255, 70, 60], [70, 230, 100], [80, 130, 255]];
  if (kind.value === 'histogram') {
    const h = [0, 1, 2].map(() => new Float32Array(N));
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) h[c][d[i + c]]++;
    const top = Math.max(...h.map((a) => [...a.subarray(2, 254)].sort((m, n) => n - m)[3] || 1));
    for (let c = 0; c < 3; c++) for (let x = 0; x < W; x++) for (let k = Math.min(H - 8, (h[c][Math.floor((x / W) * N)] / top) * (H - 16)); k > 0; k--) dot(x, H - k, COL[c], 0.7);
  } else for (let i = 0; i < d.length; i += 4) {
    const x = (i / 4) % W, r = d[i], gr = d[i + 1], b = d[i + 2], l = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    if (kind.value === 'waveform') dot(x, y(l), [150, 235, 170], 0.22);
    else if (kind.value === 'parade') [r, gr, b].forEach((v, c) => dot((c * W) / 3 + x / 3.05, y(v), COL[c], 0.16));
    else { const R = H / 2 - 6; dot(W / 2 + ((b - l) / 1.8556 / 128) * R, H / 2 - ((r - l) / 1.5748 / 128) * R, [Math.max(60, r), Math.max(60, gr), Math.max(60, b)], 0.35); }
  }
  g.putImageData(out, 0, 0);
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.beginPath();
  if (kind.value === 'vectorscope') { const R = H / 2 - 6; g.arc(W / 2, H / 2, R, 0, 7); g.moveTo(W / 2 - R, H / 2); g.lineTo(W / 2 + R, H / 2); g.moveTo(W / 2, H / 2 - R); g.lineTo(W / 2, H / 2 + R); g.stroke(); g.strokeStyle = 'rgba(255,200,150,0.5)'; g.beginPath(); g.moveTo(W / 2, H / 2); g.lineTo(W / 2 - Math.cos(2.147 - Math.PI / 2 + 0.0) * 0 - R * 0.53, H / 2 - R * 0.85); g.stroke(); }
  else if (kind.value !== 'histogram') { for (const v of [0, 64, 128, 191, 255]) { g.moveTo(0, Math.round(y(v)) + 0.5); g.lineTo(W, Math.round(y(v)) + 0.5); } g.stroke(); }
}
export function activate(api) {
  api.css('scopes.css');
  const soon = () => { if (canvas?.isConnected) later ||= setTimeout(draw, ed.playing ? 150 : 90); };
  api.panels.add({
    id: 'scopes', name: 'Scopes', group: 'look', icon: '<path d="M3.5 18.500l3-6 3 3 3-9 3 7 2-3 3 5"/><path d="M3.5 21h17"/>',
    mount(b) { const box = el('div'); box.style.padding = '10px'; kind = el('select'); kind.setAttribute('aria-label', 'Scope'); for (const [v, t] of [['waveform', 'Waveform'], ['parade', 'RGB Parade'], ['vectorscope', 'Vectorscope'], ['histogram', 'Histogram']]) kind.add(new Option(t, v)); kind.style.marginBottom = '8px'; kind.addEventListener('change', draw); canvas = el('canvas'); canvas.width = W; canvas.height = H; canvas.style.cssText = `display:block;width:${W}px;height:${H}px;background:#000`; box.append(kind, canvas); b.append(box); soon(); },
  });
  api.onChange(soon);
  api.menus.add({ path: 'E&xtensions', label: 'Sc&opes', command: 'window.scopes' });
}
