// Ripple Trim and Slip, on the timeline.

import { ed, changed, checkpoint, select } from '/js/editor.js';
import { endOf, mediaOf } from '/js/model.js';
import { snapFrame, timecode } from '/js/time.js';
import { flash } from '/js/app.js';

export function activate(api) {
  const own = (e) => (e.track?.locked ? null : e.clip);
  api.tools.add({
    id: 'ripple-trim', name: 'Ripple Trim', shortcut: 'T', description: 'Drag the edge of a clip: the rest of the track closes up or makes room.', order: 21, slot: 'trim', icon: '<path d="M8 5h3v14H8M4 12h4M6 9.5L3.5 12 6 14.5M14 5v14M14 12h6.5M18 9.5l2.5 2.5-2.5 2.5"/>',
    timeline: {
      down(e) {
        const c = own(e);
        if (!c) return null;
        select([c.id]);
        const edge = e.edge || (e.t < c.at + c.length / 2 ? 'in' : 'out'), t = e.trimmer(c, edge, { ripple: true }), grab = e.t - (edge === 'in' ? c.at : endOf(c)), x = e.x;
        let moved = false;
        return { move(n) { moved ||= Math.abs(n.x - x) > 2; if (moved) { t.move(n, grab); flash(timecode(c.length, ed.project.rate)); } }, up: t.up };
      },
      hover: (e) => (own(e) ? 'col-resize' : 'default'),
    },
    stage: { down() {} },
  });
  api.tools.add({
    id: 'slip', name: 'Slip', shortcut: 'T', description: 'Drag a clip to change the part of its media it shows, without moving it.', order: 21, slot: 'trim', icon: '<path d="M5 5v14M19 5v14M8 12h8M10.3 9.5L7.8 12l2.5 2.5M13.7 9.5l2.5 2.5-2.5 2.5"/>',
    timeline: {
      down(e) {
        const c = own(e), m = c && mediaOf(ed.project, c);
        if (!c) return null;
        select([c.id]);
        if (!m || m.kind === 'image') return null;
        const was = c.in, most = Math.max(0, m.length - c.length * c.speed);
        let begun = false;
        return { move(n) { const d = snapFrame(n.t - e.t, ed.project.rate) * c.speed; if (!d && !begun) return; if (!begun) { begun = true; checkpoint('Slip'); } c.in = Math.round(Math.max(0, Math.min(most, was - d))); flash(timecode(c.in, ed.project.rate)); changed('doc'); }, up() {} };
      },
      hover: (e) => (own(e) ? 'ew-resize' : 'default'),
    },
    stage: { down() {} },
  });
}
