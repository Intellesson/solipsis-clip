// Extensions > Tools Library: every tool and panel there is, on cards, in the
// window the Extensions Library uses (library.js). Each belongs to an
// extension; turning one off here takes only it away.

import * as registry from './registry.js';
import { el, makeCard, openWindow } from './library.js';
import { isCore, backToOriginal } from './extensions-library.js';
import { pendingOf, onReview } from './review.js';
import { isOff, setOff, onOff } from './library-state.js';
import { keep } from './reload.js';
import { askAgent } from './claude.js';

const FILTERS = [['all', 'All'], ['tool', 'Tools'], ['panel', 'Panels'], ['core', 'Core'], ['custom', 'Custom'], ['off', 'Off']];
let open = null;
async function list() {
  const exts = new Map(((await window.bridge?.workspace?.extensions?.()) || []).map((e) => [e.id, e]));
  const one = (kind, reg) => reg.entries().map(([id, v]) => {
    const owner = reg.ownerOf(id), e = exts.get(owner);
    return { id: `${kind}:${id}`, key: id, kind, name: v.name, shortcut: v.shortcut || v.key || '', icon: v.icon, description: v.description || e?.description || '', features: v.features || [], ext: e, owner, core: !!e && isCore(e), modded: !!e?.forked, pending: pendingOf(owner) };
  });
  return [...one('tool', registry.tools), ...one('panel', registry.panels)].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'tool' ? -1 : 1));
}
function card(t) {
  const pic = el('span', 'lib-svg');
  pic.innerHTML = `<svg viewBox="0 0 24 24">${t.icon || '<rect x="5" y="5" width="14" height="14"/>'}</svg>`;
  return makeCard({
    id: t.id, name: t.name, core: t.core, modded: t.modded, off: isOff(t.id), picture: pic, fixed: t.key === 'selection',
    tags: [[t.kind === 'tool' ? 'Tool' : 'Panel'], t.pending && [t.pending === 'new' ? 'New' : 'Changed', 'lib-pending']].filter(Boolean),
    description: t.description, features: t.features, note: String(t.shortcut).replace(/CmdOrCtrl/g, 'Ctrl'),
    toggle: () => { setOff(t.id, !isOff(t.id)); open?.refresh(); }, back: () => backToOriginal(t.ext),
    focus: () => { open?.close(); askAgent(`Let's focus on the ${t.name} ${t.kind} (id ${t.key}), from the ${t.ext?.name || t.owner} extension (id ${t.owner}). Read its files, tell me in a few lines what it does, and ask me what I'd like to do with it.`); },
    open: async () => {
      open?.close();
      if (t.kind === 'tool') (await import('./toolbar.js')).chooseTool(t.key); else (await import('./dock.js')).showPanel(t.key);
    },
  });
}
export function openToolsLibrary(state = {}) {
  if (open) { open.search.focus(); return; }
  open = openWindow({
    command: 'tools.library', placeholder: 'Search tools', none: 'No tools match.', filters: FILTERS, load: list, card,
    passes: (t, f) => f === 'all' || f === t.kind || (f === 'core' && t.core) || (f === 'custom' && !t.core) || (f === 'off' && isOff(t.id)),
    text: (t) => [t.name, t.key, t.kind, t.description, ...t.features, t.core ? 'core' : 'custom'].join(' '),
    count: (all) => `${all.filter((t) => t.kind === 'tool').length} tools, ${all.filter((t) => t.kind === 'panel').length} panels, ${all.filter((t) => isOff(t.id)).length} off`,
    closed: () => { open = null; },
  }, state);
}
onReview(() => open?.refresh()); onOff(() => open?.refresh());
keep('tools-library', { save: () => (open ? { query: open.search.value, filter: open.filter } : null), restore: (s) => { if (s) openToolsLibrary(s); } });
registry.commands.add('tools.library', { run: () => openToolsLibrary(), label: 'Tools Library' }, 'core');
registry.menuItems.add('tools.library', { path: 'E&xtensions', label: '&Tools Library…', command: 'tools.library', top: true }, 'core');
