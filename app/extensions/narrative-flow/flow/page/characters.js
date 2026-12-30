// Characters and their looks.

import { enterSpec } from '../animspecs.js';
import { styleFor } from '../engine.js';
import { esc } from './helpers.js';
import { select } from './properties.js';
import { els, state } from './state.js';

// ── characters ──────────────────────────────────────────────────────────────

export function renderCharacters() {
  // Only characters that speak in this chapter.
  const speaking = new Set(state.lines.map((l) => l.speaker).filter(Boolean));
  const rows = [`<button class="vf-char${state.selection.kind === 'default' ? ' sel' : ''}"
      data-id=""><span class="vf-char-name">Default style</span>
      <span class="muted">everyone else</span></button>`];
  for (const c of state.characters) {
    if (!speaking.has(c.id)) continue;
    const over = state.flow.characters[c.id];
    const st = styleFor(state.flow, c.id);
    const sel = state.selection.kind === 'character' && state.selection.id === c.id ? ' sel' : '';
    rows.push(`<button class="vf-char${sel}" data-id="${esc(c.id)}">
      <span class="vf-char-name">${esc(c.name)}</span>
      <span class="muted">${over ? esc((enterSpec(st.enter.type)).label) : 'default'}</span></button>`);
  }
  if (rows.length === 1) rows.push('<p class="vf-note">No speakers are assigned in this chapter, so every line uses the default style.</p>');
  els.charlist.innerHTML = rows.join('');
  els.charlist.querySelectorAll('.vf-char').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.id;
      select(id ? 'character' : 'default', id || null);
    });
  });
}

export function busiestSpeaker() {
  const tally = new Map();
  for (const l of state.lines) {
    if (!l.speaker) continue;
    tally.set(l.speaker, (tally.get(l.speaker) || 0) + (l.end - l.start));
  }
  let best = ''; let most = 0;
  for (const [id, secs] of tally) if (secs > most) { best = id; most = secs; }
  return best;
}

// The whole roster, speakers first, the silent ones marked.
export function characterOptions(chosen) {
  const speaking = new Set(state.lines.map((l) => l.speaker).filter(Boolean));
  const roster = state.characters.slice()
    .sort((a, b) => (speaking.has(b.id) ? 1 : 0) - (speaking.has(a.id) ? 1 : 0));
  return `<option value=""${!chosen ? ' selected' : ''}>Pick a character</option>`
    + roster.map((c) => `<option value="${esc(c.id)}"${c.id === chosen ? ' selected' : ''}>`
      + `${esc(c.name)}${speaking.has(c.id) ? '' : ' (silent here)'}</option>`).join('');
}
