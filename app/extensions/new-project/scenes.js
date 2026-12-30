// How many scenes a project has and how long it is. No DOM.
//
// p: { ticks, tracks } as the main process gives it: ticks a second, and each picture
// track's clips as [at, length, what], what being 'comp', 'media' or 'made' (type, shapes).
// Two or more pre-comps are its scenes. Otherwise they are the shots: the clips of the
// picture track that has the most of them, type and shapes counting only when there is
// nothing else.
export function scenesOf({ tracks }) {
  const all = tracks.flat(), comps = all.filter(([, , what]) => what === 'comp').length;
  if (comps > 1) return comps;
  const most = (test) => Math.max(0, ...tracks.map((t) => t.filter(([, , what]) => test(what)).length));
  return most((what) => what !== 'made') || most(() => true);
}
export function lengthOf({ ticks, end }) {
  const s = Math.round(end / ticks), two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
export function sayProject(p) {
  if (!p) return '';
  const n = scenesOf(p);
  return n ? `${n} scene${n === 1 ? '' : 's'}, ${lengthOf(p)}` : p.end ? lengthOf(p) : 'Empty';
}
