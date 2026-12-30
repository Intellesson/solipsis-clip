// The Razor tool (C), on the timeline.

import { ed, changed, checkpoint, select } from '/js/editor.js';
import { splitClip, clipAt, endOf } from '/js/model.js';

let at = null;
export function activate(api) {
  const cut = (e) => { const t = e.snapped(Math.max(0, e.t)).t, tracks = e.shift ? ed.project.tracks : [e.track]; return { t, list: tracks.filter((x) => x && !x.locked).map((track) => ({ track, clip: clipAt(track, t) })).filter((x) => x.clip && x.clip.at < t && endOf(x.clip) > t) }; };
  api.tools.add({
    id: 'razor', name: 'Razor', shortcut: 'C', order: 20, icon: '<path d="M4 9.5L15.5 4l3 6.5L7 16z"/><path d="M9.5 9.8l4-1.9M6 18.5v2M6 13v2"/>',
    timeline: {
      down(e) { const { t, list } = cut(e); if (!list.length) return null; checkpoint('Split Clip'); const made = list.map((x) => splitClip(ed.project, x.track, x.clip, t)).filter(Boolean); select(made.map((c) => c.id)); changed('doc'); return null; },
      hover(e) { at = e.track && !e.track.locked ? { t: e.snapped(Math.max(0, e.t)).t, track: e.track } : null; return 'crosshair'; },
      leave() { at = null; },
      draw(g, v) { if (!at) return; const r = v.rows.find((x) => x.track === at.track); if (!r) return; g.fillStyle = '#fff'; g.fillRect(Math.round(v.xOf(at.t)), r.y + 1, 1, r.h - 3); },
    },
    stage: { down() {} },
  });
}
