// What the user turned off in the Tools Library: a tool or panel that is off is
// out of the toolbar, the dock and the menus. The choice is the user's
// (localStorage <id>.library-off), never the project's. 'function:backdoor' is
// everything to do with agents.

import { ID } from './brand.js';

const KEY = `${ID}.library-off`;
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } };
let off = read();
const listeners = new Set();
const tell = () => { for (const fn of [...listeners]) { try { fn(); } catch (err) { console.error(err); } } };

export const isOff = (id) => off.has(id);
export const toolOff = (tool) => off.has(`tool:${tool}`);
export const panelOff = (panel) => off.has(`panel:${panel}`);
export const agentOff = () => off.has('function:backdoor');
export const commandOff = (id) => (id.startsWith('tool.') && toolOff(id.slice(5))) || (id.startsWith('window.') && panelOff(id.slice(7))) || (id.startsWith('agent.') && agentOff());
export const onOff = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setOff(id, turnOff) {
  if (off.has(id) === !!turnOff) return false;
  if (turnOff) off.add(id); else off.delete(id);
  try { localStorage.setItem(KEY, JSON.stringify([...off])); } catch { /* for this session */ }
  tell();
  return true;
}
// Every part belongs to an extension here, so what was changed shows on that.
export const moddedNow = () => new Map();
export const readModded = async () => new Map();
