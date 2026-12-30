// What belongs to the computer, not the project: the saved designs, and the
// fonts Narrative Studio found installed.

import { ID } from '/js/brand.js';

const at = (k) => `${ID}.narrative-flow.${k}`;
const get = (k) => { try { const v = JSON.parse(localStorage.getItem(at(k)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const put = (k, v) => localStorage.setItem(at(k), JSON.stringify(v));
const good = (d) => d && typeof d.id === 'string' && d.id && typeof d.name === 'string' && d.name.trim() && d.flow && typeof d.flow === 'object';

export const fonts = () => { const f = get('fonts').filter((x) => typeof x === 'string'); return f.length ? f : ['Georgia', 'Segoe UI', 'Impact', 'Courier New']; };
export const list = () => get('designs').filter(good);
export const keep = (all) => put('designs', all.filter(good));
// Designs saved in Narrative Studio come over once, so one deleted here stays deleted.
export function arrived({ flows, fonts: found }) {
  if (found.length) put('fonts', found);
  const seen = get('designs-seen'), fresh = flows.filter((d) => good(d) && !seen.includes(d.id));
  if (!fresh.length) return;
  const mine = list();
  keep([...mine, ...fresh.filter((d) => !mine.some((m) => m.id === d.id)).map(({ id, name, flow, modified }) => ({ id, name, flow, modified: Number(modified) || Date.now() }))]);
  put('designs-seen', [...seen, ...fresh.map((d) => d.id)]);
}
