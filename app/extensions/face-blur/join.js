// Which of the faces found is which of those being followed. Pure: boxes are
// [x, y, w, h]. { pairs: [[followed, found]], fresh: [found with no match] }.
export function joined(had, got) {
  const all = [], pairs = [], a = new Set(), b = new Set();
  had.forEach((p, i) => got.forEach((q, j) => { const d = Math.hypot(p[0] + p[2] / 2 - q[0] - q[2] / 2, p[1] + p[3] / 2 - q[1] - q[3] / 2) / Math.max(p[2], q[2]), k = p[2] / q[2]; if (d < 0.7 && k > 0.45 && k < 2.2) all.push([d + Math.abs(Math.log(k)) * 0.4, i, j]); }));
  for (const [, i, j] of all.sort((x, y) => x[0] - y[0])) if (!a.has(i) && !b.has(j)) { a.add(i); b.add(j); pairs.push([i, j]); }
  return { pairs, fresh: got.map((_q, j) => j).filter((j) => !b.has(j)) };
}
