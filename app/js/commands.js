// Running commands by id: from the menu bar, a key, a button or an agent. What
// each does is added to the commands registry, here for the app's own.

import { commands } from './registry.js';
import { commandOff } from './library-state.js';

export const commandIds = () => commands.ids();
export const canRun = (id) => { const c = commands.get(id); if (!c || commandOff(id)) return false; try { return typeof c.enabled === 'function' ? !!c.enabled() : true; } catch { return false; } };
export async function run(id, ...args) {
  const c = commands.get(id);
  if (!c) throw new Error(`There is no command ${id}.`);
  if (!canRun(id)) return undefined;
  try { return await c.run(...args); } catch (err) {
    console.error(`${id}:`, err);
    const { notify } = await import('./dialog.js');
    notify(`${String(c.label || id).replace(/&(&?)/g, '$1').replace('…', '')} didn't work:\n${err.message}`);
    return undefined;
  }
}
