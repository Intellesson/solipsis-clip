// Registries: everything a feature adds to the app goes in through one of
// these, tagged with its owner: 'core' for what the app adds itself, an
// extension's id otherwise (extensions.js). Taking an owner away takes back
// everything it added, as when an extension fails or is turned off.
//
// An id may be added by more than one owner: the latest shadows the earlier
// ones and taking it away uncovers them again, so an extension can replace a
// built-in tool or command and leave it as it was when it goes. Adding again
// under the same owner replaces that owner's entry in place.
//
// Listeners run straight after each change; anything that redraws on a change
// batches it itself. No DOM here, so test/extensions.mjs runs it in Node.

const registries = [];

export function registry(kind) {
  const items = new Map();   // id -> [{ value, owner }], the last one wins
  const order = new Map();   // id -> when it was first added, for a stable order
  const listeners = new Set();
  let counter = 0;
  const tell = () => { for (const fn of [...listeners]) fn(); };

  const reg = {
    kind,
    // Adds value under id for owner. Returns a function that takes it away.
    add(id, value, owner = 'core') {
      if (typeof id !== 'string' || !id) throw new Error(`${kind}: every entry needs an id`);
      const stack = items.get(id) || [];
      const at = stack.findIndex((e) => e.owner === owner);
      if (at >= 0) stack[at] = { value, owner };
      else stack.push({ value, owner });
      items.set(id, stack);
      if (!order.has(id)) order.set(id, counter++);
      tell();
      return () => reg.remove(id, owner);
    },
    // Takes away owner's entry for id (any owner's if none is given).
    remove(id, owner) {
      const stack = items.get(id);
      if (!stack) return;
      const left = owner ? stack.filter((e) => e.owner !== owner) : [];
      if (left.length === stack.length) return;
      if (left.length) items.set(id, left);
      else { items.delete(id); order.delete(id); }
      tell();
    },
    // Takes away everything owner added. Returns how many entries went.
    removeOwner(owner) {
      let gone = 0;
      for (const [id, stack] of [...items]) {
        const left = stack.filter((e) => e.owner !== owner);
        if (left.length === stack.length) continue;
        gone += stack.length - left.length;
        if (left.length) items.set(id, left);
        else { items.delete(id); order.delete(id); }
      }
      if (gone) tell();
      return gone;
    },
    has: (id) => items.has(id),
    get: (id) => { const s = items.get(id); return s ? s[s.length - 1].value : undefined; },
    ownerOf: (id) => { const s = items.get(id); return s ? s[s.length - 1].owner : undefined; },
    // [id, value] for the winning entry of each id, in the order ids first came.
    entries: () => [...items.keys()].sort((a, b) => order.get(a) - order.get(b)).map((id) => [id, reg.get(id)]),
    ids: () => reg.entries().map(([id]) => id),
    values: () => reg.entries().map(([, v]) => v),
    owners: () => new Set([...items.values()].flatMap((s) => s.map((e) => e.owner))),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  registries.push(reg);
  return reg;
}

// Takes away everything owner added, in every registry.
export function removeOwner(owner) {
  let gone = 0;
  for (const reg of registries) gone += reg.removeOwner(owner);
  return gone;
}

// What each owner has added, for the Extensions panel and the agents.
export function contributions(owner) {
  const out = {};
  for (const reg of registries) {
    const ids = reg.ids().filter((id) => reg.ownerOf(id) === owner);
    if (ids.length) out[reg.kind] = ids;
  }
  return out;
}

// ---------- the app's registries ----------

// Menu commands: id -> { run(), label?, enabled?() } (commands.js).
export const commands = registry('commands');
// Tools: id -> { name, shortcut, icon, slot?, cursor?, stage?, timeline?, options? }.
// stage and timeline are { down, move, up, hover?, key? } (toolbar.js).
export const tools = registry('tools');
// Menu items: id -> { path: 'Edit', label, command, accelerator?, before?,
// after?, separator?, checked?(), enabled?() } (menus.js).
export const menuItems = registry('menu items');
// Dock panels: id -> { name, icon, key?, group?, mount(body), render?() } (dock.js).
export const panels = registry('panels');
// The fixed places around the preview: id -> { place: 'left' | 'bottom', name,
// mount(body), render?(kinds) } (regions.js).
export const regions = registry('regions');
// Properties sections: id -> { title, when(clips), mount(body), render?(clips, kinds), group?, applied?(clips), clear?(clips), adds?(clips) } (properties.js).
export const sections = registry('sections');
// Kinds of clip: kind -> { name, icon?, size(clip, project), draw(ctx, clip, time, project), defaults } (render.js).
export const clipKinds = registry('clip kinds');
// Effects on the picture: kind -> { name, category, params, passes, pre?, frames? } (gl.js).
export const effects = registry('effects');
// Transitions: kind -> { name, category, params?, shader } (gl.js).
export const transitions = registry('transitions');
// Effects on sound: kind -> { name, params, make(rate) -> { process(L, R, params) } } (mixer.js).
export const audioEffects = registry('audio effects');
// What draws text letter by letter: { state(clip, time, cells, m) -> [{ x, y, scale, sx, sy, rot, alpha, blur, color, char, cx, cy }] or null, spread?(clip, time) }.
export const textLooks = registry('text looks');
// What the app can open or export: id -> { name, export?: { label, run() }, open?: { exts, read } }.
export const formats = registry('formats');
// Drawn over the picture on screen, never exported: id -> (ctx, view) => ….
export const overlays = registry('overlays');
// Points on a selected clip's picture to drag: id -> (clip, time) => [{ x, y, name, set(x, y, event), to?, shape?, color? }], in the clip's own pixels (stage.js).
export const handles = registry('handles');
// Drawn on the timeline: id -> (ctx, view) => ….
export const timelineMarks = registry('timeline marks');
// Kinds of track Add Track offers beside those of the clips there are: id -> { name, kind } (track-names.js).
export const trackTypes = registry('track types');
// Buttons above the tracks: id -> { title, icon, label?, on?(), run(), menu?() } (extensions/timeline/index.js).
export const timelineButtons = registry('timeline buttons');
// Items on the timeline's tracks that can be picked, dragged and copied: id -> layer (extensions/timeline/layers.js).
export const timelineLayers = registry('timeline layers');
// Waited for before an export: id -> async (project) => ….
export const readyHooks = registry('ready hooks');
// Agent Backdoor tools: name -> { description, input_schema, kind, run(input) } (claude-tools.js).
export const agentTools = registry('agent tools');
