// Arrow keys over the timeline. Some trackpads' own drivers (Synaptics') send a
// sideways swipe as arrow keys, which moved the selected clip in the preview.
// So over the timeline they never do: a press too short for a finger is a swipe
// and scrolls, a real one steps a frame, or up and down the tracks.

const WAYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const FINGER = 35, STEP = 30;   // ms a finger holds a key at least; pixels for each press a swipe sends

export function bindSwipe(box, { scrollBy, step }) {
  let over = false, held = null;    // held: { key, timer } while it isn't known which it is
  const enter = () => { over = true; }, leave = () => { over = false; };
  const act = ([x, y]) => { if (x) step(x); else scrollBy(0, y * STEP); };
  const down = (e) => {
    const way = WAYS[e.key];
    if (!way || !over || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.target.closest?.('input:not([type="range"], [type="checkbox"]), textarea, select, [contenteditable], dialog') || document.querySelector('dialog[open]')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) { if (held) { clearTimeout(held.timer); held = null; } act(way); return; }
    if (held) clearTimeout(held.timer);
    held = { key: e.key, timer: setTimeout(() => { held = null; act(way); }, FINGER) };
  };
  const up = (e) => {
    if (held?.key !== e.key) return;
    clearTimeout(held.timer); held = null;
    const [x, y] = WAYS[e.key]; scrollBy(x * STEP, y * STEP);
  };
  box.addEventListener('pointermove', enter); box.addEventListener('pointerenter', enter); box.addEventListener('pointerleave', leave);
  window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true);
  return () => { clearTimeout(held?.timer); window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); };
}
