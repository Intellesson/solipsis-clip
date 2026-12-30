// Drag Trim: a way of trimming (trim-handles) that leaves no gap. The clips selected stay
// where they start, and what begins where they end, on any track, is pulled along; or
// the other way round, trimmed at the start.

import { ed, changed, checkpoint, select } from '/js/editor.js';
import { endOf } from '/js/model.js';
import { frameTicks, timecode } from '/js/time.js';
import { flash } from '/js/app.js';
import { addTrim, those } from '/ext/trim-handles/index.js';
import { gather, pull } from './pull.js';

const least = () => Math.round(frameTicks(ed.project.rate)), taken = (clip, edge) => gather(ed.project, those(clip), edge, least() / 2);
let held = null;   // while it is dragged: what goes along

function drag(e, clip, edge) {
  if (!ed.sel.has(clip.id)) select([clip.id]);
  const g = taken(clip, edge), from = edge === 'in' ? clip.at : endOf(clip), grab = e.t - from, moving = new Set([...g.along].map((c) => c.id));
  let begun = false;
  return {
    follow: 'x',
    move(n) {
      if (!begun && Math.abs(n.x - e.x) < 3) return;
      if (!begun) { begun = true; held = g.along; checkpoint('Drag Trim'); }
      const d = e.snapped(Math.max(0, n.t - grab), moving).t - from;
      pull(ed.project, g, () => d, least());
      changed('doc'); flash(timecode(clip.length, ed.project.rate));
    },
    up() { held = null; },
  };
}
// Every one of them that is there at t, cut there.
function cut(clip, edge, t) { const g = taken(clip, edge); checkpoint('Drag Trim'); pull(ed.project, g, (c) => (c.at < t && endOf(c) > t ? t - (edge === 'in' ? c.at : endOf(c)) : 0), least()); changed('doc'); }

export function activate(api) {
  addTrim(api, {
    id: 'drag-trim', name: 'Drag Trim', order: 23, drag, cut, icon: '<path d="M4 6h6v4H4zM4 14h6v4H4zM12.5 4v16M21 12h-5.5M17.500 9.700L15.200 12l2.300 2.300"/>',
    description: 'Trims the clips selected where they are, and pulls along what is joined to that end of them, on any track.',
  });
  // What is being pulled along, lit.
  api.timeline.mark('pulled', (g, v) => {
    if (!held) return; g.strokeStyle = v.css.accent; g.lineWidth = 1.6; g.beginPath(); g.rect(0, v.RULER, v.W, v.H); g.clip();
    for (const r of v.rows) for (const c of r.track.clips) if (held.has(c)) { const a = v.xOf(c.at), w = v.xOf(endOf(c)) - a; g.beginPath(); g.roundRect(a + 0.5, r.y + 1.5, w - 1, r.clips - 3, 3); g.stroke(); }
  });
}
