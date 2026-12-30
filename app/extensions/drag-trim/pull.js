// Drag Trim's sums (no DOM; test/drag-trim.mjs). Trimmed at its end a clip stays where it
// starts, and what begins at its end comes along; trimmed at its start it stays where it
// ends, and what ends at its start comes along: the same, the other way round in time.
import { endOf, trimHead, trimTail } from '/js/model.js';

// How everything was before the clips of group are trimmed at edge ('in' or 'out'), on the
// tracks not locked, nearest first. along: what goes with them, joined
// to one of them on any track, or to another that goes on its own.
export function gather(p, group, edge, near) {
  const out = edge === 'out', first = (c) => (out ? c.at : -endOf(c)), last = (c) => (out ? endOf(c) : -c.at);
  const all = p.tracks.flatMap((track, row) => (track.locked ? [] : track.clips.map((c) => ({ c, row, was: structuredClone(c), held: group.includes(c) })))).sort((a, b) => first(a.was) - first(b.was)), along = new Set(group);
  for (const x of all) { x.by = all.filter((o) => o !== x && (o.held || (o.row === x.row && along.has(o.c))) && first(o.was) < first(x.was) && Math.abs(last(o.was) - first(x.was)) <= near).sort((a, b) => (b.row === x.row) - (a.row === x.row))[0] || null; if (x.by) along.add(x.c); }
  return { all, along, edge };
}
// The edges moved by how(clip as it was). What was joined to them is joined again, and so on
// down the line. Nothing goes over what stays: that is a stop on the way back, and is pushed
// on by one that gets longer, as far as the start of the timeline.
export function pull(p, g, how, least) {
  const over = lay(p, g, how, least);
  if (over > 0) lay(p, g, (was) => Math.min(0, how(was) + over), least);
}
function lay(p, g, how, least) {
  const out = g.edge === 'out', stops = new Map();
  let over = 0;
  for (const x of g.all) {
    const { c, was, row, by } = x;
    if (g.along.has(c)) for (const k of Object.keys(c)) delete c[k];
    Object.assign(c, structuredClone(was));
    if (x.held) {
      if (out) trimTail(p, c, how(was), least); else trimHead(p, c, how(was), least);
      for (const k of ['transIn', 'transOut']) if (c[k]?.length > c.length) c[k].length = c.length;
    }
    if (by) c.at += out ? endOf(by.c) - endOf(by.was) : by.c.at - by.was.at;
    const stop = stops.get(row);
    if (stop !== undefined && (out ? c.at < stop : endOf(c) > stop)) c.at = out ? stop : stop - c.length;
    stops.set(row, out ? endOf(c) : c.at);
    over = Math.max(over, -c.at);
  }
  return over;
}
