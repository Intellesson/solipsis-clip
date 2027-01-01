// What the map shows, worked out without the page (test/on-comp.mjs).
export const ROUND = 10, MOST = 5;   // frames either side of the playhead; rows

// rows: [{ name, times }], in ticks from the start of the project. Those with a key in sight
// come first, then what is nearest: { rows, more, on, near } (near: frames to the nearest key,
// below nought when it lies behind the playhead).
export function mapOf(all, t, frame) {
  const off = (x) => (x - t) / frame, far = (r) => Math.min(...r.times.map((x) => Math.abs(off(x)))), list = all.map((r, i) => ({ ...r, i, far: far(r), keys: r.times.map((x) => ({ at: x, off: off(x) })).filter((k) => Math.abs(k.off) <= ROUND + 0.5) }));
  const rows = (list.length > MOST ? list.toSorted((a, b) => a.far - b.far || a.i - b.i).slice(0, MOST).sort((a, b) => a.i - b.i) : list);
  let near = Infinity; for (const r of all) for (const x of r.times) if (Math.abs(off(x)) < Math.abs(near)) near = off(x);
  return { rows, more: list.length - rows.length, near, on: near === 0, between: near !== 0 && Math.abs(near) <= 0.5 };
}
export const words = ({ on, near, between }) => { if (on) return 'On a keyframe'; if (between) return 'Keyframe between frames'; const n = Math.max(1, Math.round(Math.abs(near))); return Number.isFinite(near) ? `${n} frame${n > 1 ? 's' : ''} ${near < 0 ? 'after' : 'before'} a keyframe` : ''; };
