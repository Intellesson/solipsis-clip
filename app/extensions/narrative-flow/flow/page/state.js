// The page's elements, and the open flow.

export const RATE = 48000;                 // the compile master's rate
export const $ = (id) => document.getElementById(id);

export const els = {};

// ── state ───────────────────────────────────────────────────────────────────

export const state = {
  characters: [],
  voice: null,             // the chapter's voice, an AudioBuffer
  lines: [],               // with their words' times, from the chapter's start
  totalSec: 0,
  flow: null,
  selection: { kind: 'default', id: null },   // what the properties panel edits
  selectedLine: null,
  pxPerSec: 60,
  playing: false,
  playT: 0,
  showBox: true,           // draw the editable text box on the comp
  // How far the comp is zoomed out (1 = the frame fills the view). Never saved.
  viewZoom: 1,

  library: [],             // the saved-flow library: [{ id, name, flow, modified }]
  fonts: [],               // every family installed on this computer 
};

// Run once, by editor.js.
export function startState() {
  for (const id of ['vf-title', 'vf-save', 'vf-done', 'vf-size',
    'vf-size-note', 'vf-fps', 'vf-range-start', 'vf-range-end', 'vf-range-all', 'vf-range-sel',
    'vf-range-note', 'vf-charlist', 'vf-media-sect', 'vf-include-media', 'vf-stage', 'vf-canvas', 'vf-rewind', 'vf-play', 'vf-time',
    'vf-dur', 'vf-unlock-all', 'vf-est', 'vf-props', 'vf-props-head', 'vf-seam', 'vf-sheet',
    'vf-lane-heads', 'vf-sheet-scroll', 'vf-sheet-inner', 'vf-ruler', 'vf-lanes', 'vf-playhead',
    'vf-mask-l', 'vf-mask-r', 'vf-bracket-l', 'vf-bracket-r', 'vf-zoom-in', 'vf-zoom-out',
    'vf-zoom-fit', 'vf-timing', 'vf-rewind2', 'vf-play2', 'vf-time2', 'vf-overlay', 'vf-overlay-title', 'vf-overlay-note', 'vf-overlay-btns',
    'vf-bar-fill', 'vf-main',
    'vf-flows-sect', 'vf-flow-pick', 'vf-flow-apply', 'vf-flow-save', 'vf-flow-dup', 'vf-flow-del', 'vf-flow-note',
    'vf-ellist', 'vf-el-text', 'vf-el-rect', 'vf-el-ellipse',
    'vf-anlist', 'vf-an-bg', 'vf-an-char', 'vf-an-story', 'vf-an-image', 'vf-end-image', 'vf-end-story',
    'vf-undo', 'vf-redo',
    'vf-zoom-out-c', 'vf-zoom-in-c', 'vf-zoom-pct', 'vf-independent',
    'vf-ending-sect', 'vf-ending-on', 'vf-ending-edit', 'vf-end-text', 'vf-end-rect', 'vf-end-ellipse',
    'vf-endlist',
    'vf-intro-sect', 'vf-intro-on', 'vf-intro-edit', 'vf-in-image', 'vf-in-story', 'vf-in-text', 'vf-in-rect',
    'vf-in-ellipse', 'vf-inlist']) {
    els[id.replace(/^vf-/, '').replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = $(id);
  }
}
