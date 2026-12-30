// The Anchor Point tool (Y; Pan Behind in After Effects), on the preview.

import { ed, changed, checkpoint, select, selectedClips } from '/js/editor.js';
import { valueAt, trackOf, isAnimated } from '/js/model.js';
import { sizeOf } from '/js/render.js';
import { clipTime } from '/js/controls.js';
import { inClip, outOf, toScreen, view, within } from '/js/stage.js';

const one = () => selectedClips().find((c) => trackOf(ed.project, c)?.kind === 'picture' && ed.t >= c.at && ed.t < c.at + c.length);
const anchor = (c) => { const t = clipTime(c), [w, h] = sizeOf(ed.project, c, t); return outOf(c, w / 2 + valueAt(c.anchorX, t), h / 2 + valueAt(c.anchorY, t)); };
// Every value of a keyed number moves by the same amount, so the movement stays as it was.
const shift = (v, d) => (isAnimated(v) ? { k: v.k.map(([t, x, e]) => [t, x + d, e]) } : v + d);
export function activate(api) {
  let clip = null, begun = false;
  api.tools.add({
    id: 'anchor', name: 'Anchor Point', shortcut: 'Y', order: 3, cursor: 'crosshair', handles: true, icon: '<circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
    stage: {
      down(e) { clip = one(); begun = false; if (!clip) { const c = e.clip(); if (c) { select([c.id]); clip = c; } } },
      move(e) {
        if (!clip) return;
        if (!begun) { begun = true; checkpoint('Move Anchor Point'); }
        const t = clipTime(clip), [w, h] = sizeOf(ed.project, clip, t), at = inClip(clip, e.x, e.y), z = 9 / (view().zoom * Math.max(0.01, Math.abs(valueAt(clip.scaleX, t)) / 100));
        const near = (v, spots) => (e.ctrl ? v : spots.find((s) => Math.abs(s - v) < z) ?? v), px = near(at.x, [0, w / 2, w]), py = near(at.y, [0, h / 2, h]), from = anchor(clip), to = outOf(clip, px, py);
        clip.anchorX = shift(clip.anchorX, px - w / 2 - valueAt(clip.anchorX, t)); clip.anchorY = shift(clip.anchorY, py - h / 2 - valueAt(clip.anchorY, t));
        const [ax, ay] = within(clip, to.x - from.x, to.y - from.y); clip.x = shift(clip.x, ax); clip.y = shift(clip.y, ay);
        changed('doc');
      },
      up() { clip = null; },
    },
    draw(g) { const c = one(); if (!c) return; const a = anchor(c), [x, y] = toScreen(a.x, a.y); for (const [col, w] of [['#000', 3.5], ['#fff', 1.5]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, 6, 0, 7); g.moveTo(x - 11, y); g.lineTo(x + 11, y); g.moveTo(x, y - 11); g.lineTo(x, y + 11); g.stroke(); } },
  });
}
