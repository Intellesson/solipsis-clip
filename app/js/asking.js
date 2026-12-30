// The questions with Don't Ask Again on them: which there are, and which the
// user has said not to ask. Preferences (preferences.js) lists them to be asked again.
import { ID } from './brand.js';

const KEY = `${ID}.dont-ask`, names = new Map();
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };
// label: as a setting, "Ask Before Deleting a Track".
export function question(id, label) { names.set(id, label); return id; }
export const questions = () => [...names];
export const asks = (id) => !read().includes(id);
export function setAsks(id, on) { localStorage.setItem(KEY, JSON.stringify([...read().filter((x) => x !== id), ...(on ? [] : [id])])); }
