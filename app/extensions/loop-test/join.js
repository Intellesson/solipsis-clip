// Whether an end meets its start, judged by how much changes there beside how
// much changes from one frame to the next anyway. No DOM.

// How different two pictures are, 0 to 255 (RGBA bytes of the same size).
export function apart(a, b) { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4) / 3; }
// join: last to first; usual: the change into the last frame and out of the first.
export function pictureJoin(join, before, after) {
  const usual = Math.max(before, after);
  if (usual > 0.3 && join < Math.min(before, after) * 0.2) return 'Repeated Frame';
  return join <= usual * 1.6 + 0.6 ? 'Smooth' : join <= usual * 3 + 2 ? 'Small Jump' : 'Jump';
}
// The sound just before the end and just after the start, [left, right] each.
export function soundJoin(end, start) {
  let step = 0, usual = 0, top = 0;
  for (const c of [0, 1]) {
    const e = end[c], s = start[c];
    step = Math.max(step, Math.abs(s[0] - e[e.length - 1]));
    for (const x of [e, s]) for (let i = 0; i < x.length; i++) { top = Math.max(top, Math.abs(x[i])); if (i) usual = Math.max(usual, Math.abs(x[i] - x[i - 1])); }
  }
  return top < 0.0005 ? 'None' : step > usual * 1.5 + 0.01 ? 'Click' : 'Smooth';
}
