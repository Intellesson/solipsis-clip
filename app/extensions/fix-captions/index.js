// Fix Captions: every caption in a list, to read through and type over, with
// what a wrong word was probably meant to be (electron/likely-words.js).

import { ID } from '/js/brand.js';
import { ed, changed, checkpoint, select } from '/js/editor.js';
import { endOf, findClip } from '/js/model.js';
import { TICKS, timecode } from '/js/time.js';
import { now, pause, play, seek } from '/js/player.js';
import { el } from '/js/controls.js';
import { choose, notify } from '/js/dialog.js';
import { working } from '/js/loading.js';
import { following } from '/js/hearing.js';
import { isOpen, showPanel } from '/js/dock.js';

const KEY = `${ID}.fix-captions`, NEAR = 2;   // captions either side that a suggestion takes in
export const captions = () => ed.project.tracks.filter((t) => !t.locked && !t.hidden).flatMap((t) => t.clips).filter((c) => c.kind === 'text' && (c.data.say || c.ext.subtitle) && typeof c.data.text === 'string').sort((a, b) => a.at - b.at);
const clipBy = (id) => findClip(ed.project, id)?.clip;

// Its times are kept: they are the clip's and its keyed `say`, not the words'.
export function setText(id, text) {
  const c = clipBy(id), v = text.replace(/\r/g, '').trim(); if (!c || !v || v === c.data.text) return false;
  checkpoint('Fix Caption'); if (c.name === c.data.text.replace(/\n/g, ' ').slice(0, 60)) c.name = v.replace(/\n/g, ' ').slice(0, 60);
  c.data.text = v; changed('doc'); return true;
}
export function use(id, idea, word) { const c = clipBy(id), t = c?.data.text; return !!t && t.slice(idea.at, idea.at + idea.word.length) === idea.word && setText(id, t.slice(0, idea.at) + word + t.slice(idea.at + idea.word.length)); }

// ---------- suggestions ----------
// Kept by what was asked, so a line is only gone into again when it or its neighbours change.
const known = new Map(); let here = false, on = localStorage.getItem(KEY) !== 'off', going = false, left = 0;
const question = (list, i) => { const from = Math.max(0, i - NEAR); return { lines: list.slice(from, i + NEAR + 1).map((c) => c.data.text), at: i - from }; };
const ideasFor = (list, i) => { const c = list[i], fine = c.ext.fine || []; return (known.get(JSON.stringify(question(list, i))) || []).filter((f) => !fine.includes(f.word)); };
export async function look(told = () => {}) {
  if (going) return; going = true;
  try {
    for (;;) {
      const list = captions(), todo = list.flatMap((_c, i) => { const q = question(list, i), k = JSON.stringify(q); return known.has(k) ? [] : [[k, q]]; }); left = todo.length; told(); if (!todo.length || !here || !on) return;
      const [k, q] = todo[0], r = await window.bridge.likely.ask(q); if (!r || r.error) { console.warn('No suggestions:', r?.error); return; }
      if (known.size > 5000) known.clear(); known.set(k, r.found);
    }
  } finally { going = false; told(); }
}
async function getModel() {
  const { likely } = window.bridge, s = await likely.state(); here = !!s?.model; if (here) return true;
  if ((await choose('Suggestions need a language model.', { detail: `${Math.round(s.size / 1e6)} MB, downloaded once from Hugging Face. It runs on this computer.`, buttons: ['Download', 'Cancel'], defaultId: 0, cancelId: 1 })) !== 0) return false;
  const got = await working('Downloading the Language Model', (job) => following(job, () => likely.download(), 0, likely)); if (got?.error) notify(got.error);
  return (here = !!got?.ok);
}

export function activate(api) {
  api.css('fix.css');
  let list, tick, count, drawn = '', watch = null, soon = 0;
  const rows = new Map(), seen = () => list && isOpen('fix-captions');
  const stopLine = () => { clearInterval(watch); watch = null; };
  async function playLine(id) {
    const c = clipBy(id); if (!c) return; const end = endOf(c); stopLine(); if (ed.playing) pause();
    seek(c.at); select([id]); await play(); watch = setInterval(() => { if (!ed.playing) stopLine(); else if (now() >= end || now() < c.at - TICKS) { stopLine(); pause(); seek(c.at); } }, 25);
  }
  const fit = (a) => { a.style.height = 'auto'; a.style.height = `${a.scrollHeight + 2}px`; };
  function row(c) {
    const r = el('div', 'fc-row'), go = el('button', 'fc-play'), a = el('textarea'), ideas = el('div', 'fc-ideas'); go.type = 'button'; go.title = 'Play this caption'; a.rows = 1; a.spellcheck = true; a.setAttribute('aria-label', 'Caption');
    go.addEventListener('click', () => playLine(c.id)); a.addEventListener('input', () => fit(a));
    a.addEventListener('focus', () => { const x = clipBy(c.id); if (x && !ed.playing && !(ed.t >= x.at && ed.t < endOf(x))) seek(x.at); });
    const keep = () => { if (!setText(c.id, a.value)) a.value = clipBy(c.id)?.data.text ?? a.value; fit(a); };
    a.addEventListener('change', keep);
    a.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); keep(); const all = [...list.querySelectorAll('textarea')], next = all[all.indexOf(a) + 1]; if (next) { next.focus(); next.select(); } else a.blur(); } else if (e.key === 'Escape') { a.value = clipBy(c.id)?.data.text ?? a.value; a.blur(); e.preventDefault(); } else return;
      e.stopPropagation();
    });
    r.append(go, a, ideas); return { r, go, a, ideas };
  }
  function draw() {
    if (!seen()) return;
    const all = captions(), sign = JSON.stringify([ed.project.rate, on && here, all.map((c, i) => [c.id, c.at, c.data.text, on ? ideasFor(all, i) : 0])]);
    if (sign !== drawn) {
      drawn = sign; const ids = new Set(all.map((c) => c.id)); for (const [id, x] of rows) if (!ids.has(id)) { x.r.remove(); rows.delete(id); }
      all.forEach((c, i) => {
        let x = rows.get(c.id); if (!x) rows.set(c.id, x = row(c)); if (list.children[i] !== x.r) list.insertBefore(x.r, list.children[i] || null);
        x.go.textContent = `▶ ${timecode(c.at, ed.project.rate)}`; if (document.activeElement !== x.a && x.a.value !== c.data.text) x.a.value = c.data.text; fit(x.a);
        x.ideas.replaceChildren(...(on ? ideasFor(all, i) : []).flatMap((f) => {
          const no = el('button', 'ic', '×'); no.type = 'button'; no.title = `“${f.word}” is right`; no.addEventListener('click', () => { const k = clipBy(c.id); checkpoint('Keep Word'); k.ext.fine = [...(k.ext.fine || []), f.word]; changed('doc'); });
          return [el('s', '', f.word), ...f.better.map(([w]) => { const b = el('button', 'small', w); b.type = 'button'; b.title = `Change “${f.word}” to “${w}”`; b.addEventListener('click', () => use(c.id, f, w)); return b; }), no];
        }));
      });
      list.querySelector('.quiet')?.remove(); if (!all.length) list.append(el('div', 'quiet', 'No captions'));
    }
    tick.checked = on && here; count.textContent = on && here && left ? `${left} to check` : ''; mark();
  }
  function mark() { const t = ed.t; for (const [id, x] of rows) { const c = clipBy(id); x.r.classList.toggle('now', !!c && t >= c.at && t < endOf(c)); } }
  const later = () => { clearTimeout(soon); soon = setTimeout(() => { if (seen()) look(draw); }, 400); };
  api.panels.add({
    id: 'fix-captions', name: 'Fix Captions', icon: '<path d="M21 10V6H3v12h8"/><path d="M6 10h5M13 10h5M6 14h5"/><path d="M13.5 17l3 3 5-6"/>',
    async mount(b) {
      const box = el('div', 'fc'), top = el('div', 'fc-top'), l = el('label'); tick = el('input'); tick.type = 'checkbox'; tick.title = 'Words that fit the sentence and sound like what was heard. English only'; l.append(tick, 'Suggestions'); count = el('span', 'quiet'); top.append(l, count); list = el('div', 'fc-list'); box.append(top, list); b.append(box); rows.clear(); drawn = '';
      tick.addEventListener('change', async () => { on = tick.checked; if (on && !(await getModel())) on = false; localStorage.setItem(KEY, on ? 'on' : 'off'); draw(); later(); });
      here = !!(await window.bridge.likely.state())?.model; draw(); later();
    },
    render: () => { draw(); later(); },
  });
  api.onChange((k) => { if (!seen()) return; if (k.has('doc') || k.has('open') || k.has('inside')) { draw(); later(); } else if (k.has('time') || k.has('play')) mark(); });
  api.onDispose(() => { stopLine(); clearTimeout(soon); });
  api.commands.add('captions.fix', () => showPanel('fix-captions'), { label: '&Fix Captions…', menu: 'Clip' });
  api.menus.add({ path: 'E&xtensions/&Captions', label: '&Fix…', command: 'captions.fix' });
  api.agent.tool({
    name: 'fix_captions', kind: 'edit',
    description: 'Finds and mends wrong words in captions. action "check": every caption with its id, and for each word that looks misheard the words that were probably meant (from a small model, by the sentence and the sound: judge them yourself). "fix": changes [{ id, text }], each caption’s whole wording; their times are kept, all one undo step.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['check', 'fix'] }, fixes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' } }, required: ['id', 'text'] } } }, required: ['action'] },
    async run({ action, fixes = [] }) {
      const all = captions();
      if (action === 'fix') {
        const c = fixes.map((f) => { const x = all.find((y) => y.id === f.id); if (!x) throw new Error(`There is no caption ${f.id}.`); if (!String(f.text).trim()) throw new Error(`${f.id} would have no words.`); return [x, String(f.text).trim()]; }); if (!c.length) throw new Error('Give fixes: [{ id, text }].');
        checkpoint('Fix Captions'); for (const [x, t] of c) { x.data.text = t; x.name = t.replace(/\n/g, ' ').slice(0, 60); } changed('doc'); return `${c.length} changed.`;
      }
      const out = [], ready = (await window.bridge.likely.state())?.model;
      for (const [i, x] of all.entries()) { const r = ready ? await window.bridge.likely.ask(question(all, i)) : null; out.push(`${x.id} ${x.data.text.replace(/\n/g, ' / ')}${(r?.found || []).map((f) => ` [${f.word}: ${f.better.map((b) => b[0]).join(', ')}?]`).join('')}`); }
      return `${out.join('\n') || 'There are no captions.'}${ready ? '' : '\nNo suggestions: the language model isn’t on this computer (Fix Captions > Suggestions gets it).'}`;
    },
  });
}
