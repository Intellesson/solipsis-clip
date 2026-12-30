// Fonts to choose from.

import { esc } from './helpers.js';
import { state } from './state.js';

// Installed families come from Narrative Studio; one this machine lacks stays
// selected under its own heading.
export const BUNDLED_FONTS = ['Josefin Sans'];
export const FONT_HELP = 'Josefin Sans travels with the app. Any other font plays the same only on a computer that has it installed.';

export function fontSelect(k, current) {
  const installed = state.fonts.filter((f) => !BUNDLED_FONTS.includes(f));
  const opt = (f) => `<option value="${esc(f)}"${f === current ? ' selected' : ''}>${esc(f)}</option>`;
  let html = `<select data-k="${esc(k)}">`;
  if (current && !BUNDLED_FONTS.includes(current) && !installed.includes(current)) {
    html += `<optgroup label="Not installed on this computer">${opt(current)}</optgroup>`;
  }
  html += `<optgroup label="Bundled with the app">${BUNDLED_FONTS.map(opt).join('')}</optgroup>`;
  if (installed.length) {
    html += `<optgroup label="Installed on this computer (${installed.length})">${installed.map(opt).join('')}</optgroup>`;
  }
  return `${html}</select>`;
}
