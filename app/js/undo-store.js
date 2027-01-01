// What undo keeps: the project as text, a piece for each clip, so a clip that hasn't
// changed is kept once however many steps hold it. No DOM (test/undo-store.mjs).

export const FEWEST = 10, MOST = 5000, USUAL = 100;
export const steps = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.max(FEWEST, Math.min(MOST, Math.round(Number(n)))) : USUAL);

// A packer remembers the last text of each clip; pack(project) gives what open() reads back.
export function packer() {
  let last = new Map();
  return (project) => {
    const now = new Map(), { tracks } = project, rest = { ...project, tracks: null };   // null keeps its place, so a file comes out in the same order
    const same = (key, value) => { const text = JSON.stringify(value), was = last.get(key), mine = was === text ? was : text; now.set(key, mine); return mine; };
    const out = { rest: same('', rest), tracks: tracks.map((t, i) => ({ track: same(`t${t.id ?? i}`, { ...t, clips: null }), clips: t.clips.map((c) => same(`c${c.id}`, c)) })) };
    last = now;
    return out;
  };
}
export const open = ({ rest, tracks }) => ({ ...JSON.parse(rest), tracks: tracks.map(({ track, clips }) => ({ ...JSON.parse(track), clips: clips.map((c) => JSON.parse(c)) })) });
