// Trim Handles: a tool, turned on and off by the Trim button above the tracks,
// with a handle on each end of every clip. The clips selected are trimmed
// together; a click inside one offers both cuts there. Other ways of trimming with the
// handles are extensions that call addTrim(): they are in the button's menu.

import { ed, changed, checkpoint, select, setTime, selectedClips } from '/js/editor.js';
import { endOf, trimHead, trimTail, trackOf } from '/js/model.js';
import { frameTicks, snapFrame, timecode } from '/js/time.js';
import { flash } from '/js/app.js';
import { ID as BRAND } from '/js/brand.js';
import { chooseTool } from '/js/toolbar.js';
import { heightOf } from '/ext/timeline/layers.js';
import { xOf, redraw } from '/ext/timeline/index.js';

// The ways of trimming: id -> { id, name, title, drag(e, clip, edge) -> { move, up }, cut(clip, edge, t) }.
const ways = new Map(), USED = `${BRAND}.trim-handles.way`;
let used = 'trim'; try { used = localStorage.getItem(USED) || used; } catch { /* the first */ }
const wayNow = () => ways.get(used) || ways.get('trim');
const use = (id) => { used = id; try { localStorage.setItem(USED, id); } catch { /* for now */ } };
const ICON = '<path d="M2.5 3.5v9M13.5 3.5v9M5 8h6M6.8 6L4.8 8l2 2M9.2 6l2 2-2 2"/>';
// How far in from its end a clip can be taken hold of.
const reach = (clip) => Math.min(11, (xOf(endOf(clip)) - xOf(clip.at)) / 3);
let over = null, box = null;   // the handle under the pointer: { id, edge }; the two buttons
const shut = () => { box?.remove(); box = null; };

function handleAt(e) {
  if (!e.clip) return null;
  const a = xOf(e.clip.at), b = xOf(endOf(e.clip)), r = reach(e.clip);
  return e.x - a <= r ? 'in' : b - e.x <= r ? 'out' : null;
}
// The clips a drag trims: all those selected on tracks that aren't locked, else the one.
export const those = (clip) => (ed.sel.has(clip.id) ? selectedClips() : [clip]).filter((c) => !trackOf(ed.project, c)?.locked);

function drag(e, clip, edge) {
  if (!ed.sel.has(clip.id)) select([clip.id]);
  const list = those(clip), at = (c) => (edge === 'in' ? c.at : endOf(c)), ids = list.map((c) => c.id), from = at(clip), x = e.x, grab = e.t - from;
  // The one held snaps; the rest go as far as it went.
  const first = e.trimmer(clip, edge, { step: false, out: ids }), rest = list.filter((c) => c !== clip).map((c) => ({ from: at(c), t: e.trimmer(c, edge, { step: false, free: true }) }));
  let begun = false;
  return {
    follow: 'x',
    move(n) {
      if (!begun && Math.abs(n.x - x) < 3) return;
      if (!begun) { begun = true; checkpoint('Trim'); }
      first.move(n, grab);
      const went = at(clip) - from;
      for (const r of rest) r.t.move({ ...n, t: r.from + went });
      flash(timecode(clip.length, ed.project.rate));
    },
    up() {},
  };
}
function cut(clip, edge, t) {
  const least = Math.round(frameTicks(ed.project.rate)), list = those(clip).filter((x) => x.at < t && endOf(x) > t);
  if (!list.length) return;
  checkpoint(edge === 'in' ? 'Trim Start' : 'Trim End');
  for (const x of list) if (edge === 'in') trimHead(ed.project, x, t - x.at, least); else trimTail(ed.project, x, t - endOf(x), least);
  changed('doc');
}
// Both cuts at a place in a clip, offered there.
function offer(e, clip, way) {
  const t = Math.max(clip.at, Math.min(endOf(clip), snapFrame(e.t, ed.project.rate))), id = clip.id;
  shut(); setTime(t);
  box = document.createElement('div'); box.className = 'trim-here'; box.style.left = `${e.event.clientX}px`; box.style.top = `${e.event.clientY}px`;
  for (const [edge, label, title] of [['in', '⇤ Trim Left', 'Take away what is before here'], ['out', 'Trim Right ⇥', 'Take away what is after here']]) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title;
    b.addEventListener('click', () => {
      shut();
      const c = selectedClips().find((x) => x.id === id); if (c && c.at < t && endOf(c) > t) way.cut(c, edge, t);
    });
    box.append(b);
  }
  document.body.append(box);
}

// The tool for a way of trimming.
const toolOf = (way) => ({
    id: way.id, name: way.name, shortcut: '', slot: 'trim', order: way.order || 22, icon: way.icon, description: way.description, features: way.features,
    timeline: {
      down(e) {
        shut();
        const clip = e.clip;
        if (!clip) return undefined;   // a box, as ever
        if (e.track.locked) return null;
        if (e.shift || e.ctrl) { select([clip.id], true); return null; }
        const edge = handleAt(e);
        if (edge) return way.drag(e, clip, edge);
        if (!ed.sel.has(clip.id)) select([clip.id]);
        offer(e, clip, way);
        return null;
      },
      hover(e) { const edge = e.track?.locked ? null : handleAt(e); over = edge ? { id: e.clip.id, edge } : null; return edge ? 'ew-resize' : 'default'; },
      leave() { over = null; },
      draw(g, v) {
        for (const r of v.rows) if (!r.track.locked) for (const c of r.track.clips) {
          const a = v.xOf(c.at), b = v.xOf(endOf(c)), w = reach(c), h = heightOf(c, r.base);
          if (b < 0 || a > v.W || w < 2) continue;
          for (const edge of ['in', 'out']) {
            const x = edge === 'in' ? a : b - w, on = over?.id === c.id && over.edge === edge, bar = Math.min(3, w / 2);
            g.fillStyle = on ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.45)'; g.fillRect(x + 1, r.y + 2, w - 1, h - 4);
            g.fillStyle = '#fff'; g.fillRect(x + w / 2 - bar / 2, r.y + h * 0.2, bar, h * 0.6);
          }
        }
      },
    },
    stage: { down() {} }, activate() { use(way.id); redraw(); },
});
// Another way of trimming, of an extension's own; what it gives takes it away.
export function addTrim(api, way) { ways.set(way.id, way); const offs = [api.tools.add(toolOf(way)), () => { ways.delete(way.id); if (ed.tool === way.id) chooseTool('selection'); redraw(); }]; api.onDispose(offs[1]); redraw(); return () => offs.forEach((f) => f?.()); }

export function activate(api) {
  api.css('trim.css');
  addTrim(api, { id: 'trim', name: 'Trim', drag, cut, icon: '<path d="M4 5v14M20 5v14M8 12h8M10.5 9.5L8 12l2.5 2.5M13.5 9.5L16 12l-2.5 2.5"/>', description: 'Drag the handle at either end of a clip; those selected are trimmed together.' });
  const on = () => ways.has(ed.tool);
  api.timeline.button({
    id: 'trim', icon: ICON, on, get label() { return wayNow().name; }, get title() { return `${wayNow().name}: a handle on each end of every clip${ways.size > 1 ? '. Right-click for the others' : ''}`; },
    run: () => chooseTool(on() ? 'selection' : wayNow().id),
    get menu() { return ways.size > 1 ? () => [...ways.values()].map((w) => [`${w.id === wayNow().id ? '✓ ' : ''}${w.name}`, () => { use(w.id); chooseTool(w.id); redraw(); }]) : undefined; },
  });
  api.onChange((k) => { if (box && ['doc', 'tool', 'open'].some((x) => k.has(x))) shut(); });
  // Anything else pressed, scrolled or Esc puts the two buttons away.
  const away = (e) => { if (box && !box.contains(e.target)) shut(); }, esc = (e) => { if (box && e.key === 'Escape') { e.stopPropagation(); shut(); } };
  window.addEventListener('pointerdown', away, true); window.addEventListener('wheel', away, true); window.addEventListener('keydown', esc, true);
  api.onDispose(() => { shut(); window.removeEventListener('pointerdown', away, true); window.removeEventListener('wheel', away, true); window.removeEventListener('keydown', esc, true); });
}
