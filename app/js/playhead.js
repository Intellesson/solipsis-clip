// How large the playhead's handle on the ruler is: the user's, in Preferences.
import { ID } from './brand.js';

export const SMALL = 12, LARGE = 44, USUAL = 24;
const KEY = `${ID}.playhead`, fit = (n) => (Number(n) > 0 ? Math.max(SMALL, Math.min(LARGE, Math.round(Number(n)))) : USUAL);
let size = USUAL;
try { size = fit(localStorage.getItem(KEY)); } catch { /* the usual */ }
export const handleSize = () => size;
export function setHandleSize(n) { size = fit(n); try { localStorage.setItem(KEY, size); } catch { /* this time only */ } }
// Its shape: half its width, where it starts to narrow, and its point. The ruler's top row is as tall.
export const handle = () => { const tall = Math.round(size * 0.9); return { half: size / 2, neck: tall * 0.6, tall }; };
export const rowTall = () => Math.max(20, Math.round(size * 0.9));
