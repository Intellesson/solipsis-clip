// The Hand (H) and Zoom (Z) tools, on the preview and the timeline.

import { ed, changed } from '/js/editor.js';
import { view, zoomBy } from '/js/stage.js';

export function activate(api) {
  let from = null;
  api.tools.add({
    id: 'hand', name: 'Hand', shortcut: 'H', description: 'Drag to move round the preview or along the timeline. Holding Space does the same.', order: 90, cursor: 'grab', icon: '<path d="M7.5 12.5V7a1.3 1.3 0 0 1 2.6 0v4M10.1 10.5V5a1.3 1.3 0 0 1 2.6 0v5.5M12.7 10.5V5.8a1.3 1.3 0 0 1 2.6 0v5.4M15.3 11V8a1.3 1.3 0 0 1 2.6 0v6.5c0 3.5-2.2 6-5.4 6-2.7 0-4-1.2-5.3-3.5L4.8 13a1.4 1.4 0 0 1 2.3-1.4z"/>',
    stage: { down(e) { const z = view().zoom; ed.view.zoom ||= z; from = { x: e.sx - ed.view.x, y: e.sy - ed.view.y }; }, move(e) { if (!from) return; ed.view.x = e.sx - from.x; ed.view.y = e.sy - from.y; changed('view'); }, up() { from = null; } },
    timeline: { down(e) { let x = e.x; return { move(n) { ed.timeline.left = Math.max(0, ed.timeline.left - (n.x - x) / ed.timeline.scale); x = n.x; changed('time'); }, up() {} }; }, hover: () => 'grab' },
  });
  const zoom = (e) => zoomBy(e.alt ? 0.667 : 1.5, [e.sx, e.sy]);
  api.tools.add({
    id: 'zoom', name: 'Zoom', shortcut: 'Z', description: 'Click to go closer, with Alt to go further away.', order: 91, cursor: 'zoom-in', icon: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5M8 10.5h5M10.5 8v5"/>',
    stage: { down: zoom, hover: (e) => (e.alt ? 'zoom-out' : 'zoom-in') },
    timeline: { down(e) { import('/ext/timeline/index.js').then((m) => m.zoom(e.alt ? 0.667 : 1.5, e.x)); return null; }, hover: () => 'zoom-in' },
  });
}
