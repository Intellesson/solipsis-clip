export const slugId = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'design';
export function uniqueId(base, taken) {
  for (let n = 1; ; n += 1) { const id = n > 1 ? `${base}-${n}` : base; if (!taken.includes(id)) return id; }
}
