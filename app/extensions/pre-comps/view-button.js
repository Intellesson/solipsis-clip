// View Composition: a button beside the picture while a pre-comp on it is selected.
// It lies outside the picture wherever there is room, so it covers nothing.

import { ed, selectedClips } from '/js/editor.js';
import { corners, view } from '/js/stage.js';
import { el } from '/js/controls.js';

const GAP = 5;

// Where a button of w by h goes, for a box [l, t, r, b] on a picture of v (stage.js view()).
export function besides(box, w, h, v, size) {
  const pic = [v.x, v.y, v.x + size[0] * v.zoom, v.y + size[1] * v.zoom], keep = (n, far, len) => Math.max(GAP, Math.min(far - len - GAP, n));
  // Clear of the handles at the corners and the middle of an edge.
  const x = keep(Math.max(box[0], 0) + 10, v.W, w), y = keep(Math.max(box[1], 0) + 10, v.H, h);
  for (const [l, t, r, b] of [pic, box]) {
    if (b + GAP + h <= v.H) return [x, b + GAP];
    if (t - GAP - h >= 0) return [x, t - GAP - h];
    if (r + GAP + w <= v.W) return [r + GAP, y];
    if (l - GAP - w >= 0) return [l - GAP - w, y];
  }
  return [keep(v.W, v.W, w), v.H - h - GAP];
}

export function viewButton(api, open) {
  const stage = document.getElementById('stage'), b = el('button', 'pc-view on-stage', 'View Composition');
  b.type = 'button'; b.hidden = true; b.title = 'Open this pre-comp in the timeline';
  stage.append(b);
  const which = () => {
    const list = selectedClips(), c = list[0];
    return list.length === 1 && c.comp && !ed.playing && ed.t >= c.at && ed.t < c.at + c.length && ed.project.tracks.some((t) => t.kind === 'picture' && !t.hidden && t.clips.includes(c)) ? c : null;
  };
  const place = () => {
    const c = which();
    b.hidden = !c;
    if (!c) return;
    const q = corners(c), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), [x, y] = besides([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], b.offsetWidth, b.offsetHeight, view(), ed.project.size);
    b.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  b.addEventListener('click', () => { const c = which(); if (c) open(c); });
  api.onChange(place);
  const sized = new ResizeObserver(place); sized.observe(stage);
  api.onDispose(() => { sized.disconnect(); b.remove(); });
  place();
}
