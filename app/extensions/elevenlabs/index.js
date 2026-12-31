// The one connection to ElevenLabs that Change Voice and Generate Sound Effect
// share. The key and the sending are the main process's (electron/elevenlabs.js).
// It does no text to speech.

import { el } from '/js/controls.js';
import { ed } from '/js/editor.js';
import { notify, tell } from '/js/dialog.js';
import { checkHalt } from '/js/halt.js';

export const credits = (n) => `${Math.round(n).toLocaleString('en-GB')} credit${Math.round(n) === 1 ? '' : 's'}`;
// "Generate (about 400 credits)", for the button that spends them.
export async function priced(label, kind, seconds) { const n = seconds > 0 ? await window.bridge.eleven.guess(kind, seconds) : 0; return n ? `${label} (about ${credits(n)})` : label; }

// A dialog of one's own: closed by Esc or a press outside. body(dlg, close) fills it. -> what close() was given
export function sheet(cls, title, body, { held = () => false } = {}) {
  return new Promise((done) => {
    const dlg = el('dialog', cls); let answer = null; const close = (v = null) => { answer = v; dlg.close(); };
    dlg.append(el('h2', '', title)); body(dlg, close); document.body.append(dlg);
    dlg.addEventListener('cancel', (e) => { if (held()) e.preventDefault(); });
    dlg.addEventListener('pointerdown', (e) => { const r = dlg.getBoundingClientRect(); if (e.target === dlg && !held() && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close(); });
    dlg.addEventListener('close', () => { dlg.remove(); done(answer); }); dlg.showModal();
  });
}
export const button = (text, fn, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

export async function connect() {
  const api = window.bridge.eleven, now = await api.status(true);
  return sheet('eleven', 'ElevenLabs', (dlg, close) => {
    const row = el('div', 'buttons'), say = el('p', 'note'); say.setAttribute('role', 'status');
    if (now.connected) {
      say.textContent = now.error || (now.limit ? `Connected. ${credits(now.limit - now.used)} left of ${now.limit.toLocaleString('en-GB')}.` : 'Connected.');
      row.append(button('Disconnect', async () => { await api.disconnect(); close(false); }), button('OK', () => close(true), 'default')); dlg.append(say, row); return;
    }
    const l = el('label', '', 'API Key'), key = el('input'); key.type = 'password'; key.autocomplete = 'off'; key.spellcheck = false; key.title = 'Kept encrypted on this computer. Give it Speech to Speech, Sound Effects, Voices and User access'; l.append(key);
    const go = button('Connect', async () => { if (!key.value.trim()) { key.focus(); return; } go.disabled = true; say.textContent = 'Connecting…'; const r = await api.connect(key.value); go.disabled = false; if (r.connected) { key.value = ''; close(true); } else { say.textContent = r.error; key.select(); } }, 'default');
    key.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
    row.append(button('Get a Key…', () => api.keysPage()), button('Cancel', () => close(false)), go); dlg.append(l, say, row); requestAnimationFrame(() => key.focus());
  });
}
export const ready = async () => (await window.bridge.eleven.status()).connected || !!(await connect());

// Asks for one thing, and pays for it if it hasn't been made already. sound():
// what is sent for a voice, got once the user has agreed. told(near): a cap is close.
// t: what askAll() said of it, if it was asked about in a list.
// -> { made, credits, … }, or { cancelled }, or { error }
export async function spend(spec, sound = null, t = null) {
  const api = window.bridge.eleven; t ||= await api.begin({ ...spec, project: ed.path || '' }); if (!t.ticket) return t;
  let pcm = null; if (sound) { try { pcm = await sound(); } catch (err) { api.drop(t.ticket); throw err; } if (!pcm) { api.drop(t.ticket); return { cancelled: true }; } }
  const r = await api.send(t.ticket, pcm); if (r.near?.length) tell('Close to Your Credit Cap', r.near); return r;
}
// Many asked about in one question, where the user can leave any out, then done
// one after another. make(i, t) does one, by spend() with that t. What is left
// is let go if one fails or the work is stopped. -> for each: what make() gave, { cancelled } or { error }
export async function spendAll(specs, make) {
  const api = window.bridge.eleven, ts = await api.beginAll(specs.map((s) => ({ ...s, project: ed.path || '' }))), out = []; let failed = null;
  try {
    for (const [i, t] of ts.entries()) {
      checkHalt(); if (t.error || t.cancelled) { out[i] = t; continue; } if (failed && t.ticket) { out[i] = { error: 'Not tried, since the one before failed.' }; continue; }
      if (t.same !== undefined && !out[t.same]?.made) { out[i] = out[t.same]; continue; }
      out[i] = await make(i, t.same === undefined ? t : { made: out[t.same].made }); if (out[i]?.error) failed = out[i];
    }
  } finally { for (const t of ts) if (t.ticket) api.drop(t.ticket); }
  return out;
}
// The same for an agent's tool: what went wrong is thrown, in words for it.
export async function spendForAgent(fn) {
  const r = await fn(); if (r?.error) throw new Error(r.connect ? 'ElevenLabs isn’t connected. Only the user can do that (Extensions > ElevenLabs > Connect…).' : `${r.error} Don’t try again by yourself: tell the user.`);
  if (!r || r.cancelled) throw new Error('The user said no to spending the credits. Don’t ask again or look for a way round it; carry on without, or tell them.');
  return r;
}
// What to tell an agent of a list: a line for each, the whole cost, and what the user left out.
export function report(all, line) {
  const done = all.filter((r) => r?.clip), no = all.filter((r) => r?.cancelled), bad = all.find((r) => r?.error);
  if (!done.length) return spendForAgent(() => bad || no[0]);
  const spent = done.reduce((n, r) => n + (r.credits || 0), 0), near = done.findLast((r) => r.near?.length)?.near;
  return [...all.map((r, i) => (r.clip ? line(r, i) : r.cancelled ? `${i + 1}: the user left this out. Don’t ask for it again.` : `${i + 1}: ${r.error} Don’t try again by yourself: tell the user.`)), paid({ credits: spent, real: done.every((r) => !r.credits || r.real), near })].join('\n');
}
export const paid = (r) => `${r.credits ? `It cost ${r.real ? '' : 'about '}${credits(r.credits)}.` : 'It had been made before, so it cost nothing.'}${r.near?.length ? ` Close to the user’s cap: ${r.near.join(' ')}` : ''}`;

export function activate(api) {
  api.css('elevenlabs.css');
  api.commands.add('elevenlabs.connect', async () => { const r = await connect(); return r; }, { label: 'ElevenLabs' });
  api.menus.add({ path: 'E&xtensions/&ElevenLabs', label: '&Connect…', command: 'elevenlabs.connect' });
}
export const refused = (r) => { if (r?.error) notify(r.error); };
