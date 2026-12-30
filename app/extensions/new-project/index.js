// File > New Project: a page of its own over the whole window. The program's name along
// the top; Projects, the ones last opened, each with its scenes and length (scenes.js);
// and New Project beside them: presets of sizes, and the name, size, frame rate and
// background. It also shows as the app starts without a project. File > New Blank
// Project makes one at once. Recent sizes are the user's (localStorage).

import { ID, NAME, EXT } from '/js/brand.js';
import { ed, openProject, onChange } from '/js/editor.js';
import { newProject } from '/js/model.js';
import { commands } from '/js/registry.js';
import { run } from '/js/commands.js';
import { keep } from '/js/reload.js';
import { mayLeave, openRecent, whenNoneOpen } from '/js/app.js';
import { brandPart, projectsPart } from './projects.js';
import { sayProject } from './scenes.js';

const RATES = [['24000/1001', '23.976'], ['24/1', '24'], ['25/1', '25'], ['30000/1001', '29.97'], ['30/1', '30'], ['50/1', '50'], ['60000/1001', '59.94'], ['60/1', '60']];
const TABS = [['recent', 'Recent'], ['video', 'Video'], ['social', 'Social']];
const PRESETS = {
  video: [['HD 1080p', 1920, 1080], ['4K UHD', 3840, 2160], ['HD 720p', 1280, 720], ['Widescreen', 2048, 858], ['Standard 4:3', 1440, 1080]],
  social: [['Vertical', 1080, 1920], ['Square', 1080, 1080], ['Portrait 4:5', 1080, 1350], ['Banner', 1500, 500]],
};
const KEY = `${ID}.new-project.recent`;
const even = (v, d) => { const n = Math.round(Number(v) / 2) * 2; return Number.isFinite(n) && n >= 16 ? Math.min(8192, n) : d; };
const clean = (p) => (Array.isArray(p) ? { name: String(p[0]).slice(0, 80), w: even(p[1], 1920), h: even(p[2], 1080), rate: RATES.some(([r]) => r === p[3]) ? p[3] : '30/1', background: /^#[0-9a-f]{6}$/i.test(p[4]) ? p[4] : '#000000' } : null);
const recent = () => { try { return JSON.parse(localStorage.getItem(KEY)).map(clean).filter(Boolean).slice(0, 8); } catch { return []; } };
const listOf = (tab) => (tab === 'recent' ? recent() : PRESETS[tab].map(clean));
const el = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

function make(p, name) {
  const q = newProject();
  Object.assign(q, { name: name || 'Untitled', size: [p.w, p.h], rate: p.rate.split('/').map(Number), background: p.background });
  openProject(q);
  const row = [p.name, p.w, p.h, p.rate, p.background], same = (r) => r.w === p.w && r.h === p.h && r.rate === p.rate;
  try { localStorage.setItem(KEY, JSON.stringify([row, ...recent().filter((r) => !same(r)).map((r) => [r.name, r.w, r.h, r.rate, r.background])].slice(0, 8))); } catch { /* not kept */ }
}

let page = null;   // { dlg, first, whole }: the page while it is up, and the project behind it
const close = () => { const { dlg } = page || {}; page = null; dlg?.close(); dlg?.remove(); };

function open(logo, first = false) {
  if (page?.dlg.open) return;
  const dlg = el('dialog', 'newproj');
  dlg.tabIndex = -1;
  dlg.setAttribute('aria-label', 'New Project');
  let tab = recent().length ? 'recent' : 'video', now = { ...listOf(tab)[0] };

  const tabs = el('div', 'nd-tabs'), cards = el('div', 'nd-cards'), side = el('form', 'nd-details');
  side.innerHTML = `<h3>Details</h3>
    <label>Name<input name="name" type="text" placeholder="Untitled" spellcheck="false"></label>
    <div class="nd-pair"><label>Width<input name="w" type="number" min="16" max="8192" step="2"></label><label>Height<input name="h" type="number" min="16" max="8192" step="2"></label></div>
    <label>Frame Rate<select name="rate">${RATES.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
    <label>Background<input name="background" type="color"></label>
    <div class="nd-buttons"><button type="submit" class="nd-create">Create</button></div>`;
  const f = side.elements;
  const create = async () => {
    const p = { ...now }, name = f.name.value.trim();
    if (!(await mayLeave())) return;
    close();
    make(p, name);
  };
  const draw = () => {
    tabs.replaceChildren(...TABS.map(([k, n]) => button(`nd-tab${k === tab ? ' active' : ''}`, n, () => { tab = k; draw(); })));
    const list = listOf(tab);
    cards.replaceChildren(...list.map((p) => {
      const on = p.w === now.w && p.h === now.h && p.name === now.name && (tab !== 'recent' || p.rate === now.rate), k = 44 / Math.max(p.w, p.h);
      const c = button(`nd-card${on ? ' active' : ''}`, '', () => { now = tab === 'recent' ? { ...p } : { ...p, rate: now.rate, background: now.background }; draw(); }), pic = el('span', 'nd-pic');
      pic.innerHTML = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor"><rect x="${24 - p.w * k / 2}" y="${24 - p.h * k / 2}" width="${p.w * k}" height="${p.h * k}" rx="1.500"/></svg>`;
      c.append(pic, el('span', 'nd-card-name', p.name), el('span', 'nd-card-size', `${p.w} × ${p.h}${tab === 'recent' ? `, ${RATES.find(([r]) => r === p.rate)[1]} fps` : ''}`));
      c.addEventListener('dblclick', create);
      return c;
    }));
    if (!list.length) cards.append(el('p', 'nd-none', 'Nothing recent yet.'));
    f.w.value = now.w; f.h.value = now.h; f.rate.value = now.rate; f.background.value = now.background;
  };
  side.addEventListener('change', (e) => {
    const { name, value } = e.target;
    if (name === 'w' || name === 'h') { now[name] = even(value, now[name]); now.name = 'Custom'; } else if (name === 'rate' || name === 'background') now[name] = value;
    draw();
  });
  side.addEventListener('submit', (e) => { e.preventDefault(); create(); });

  const top = el('div', 'nd-top'), body = el('div', 'nd-page'), fresh = el('section', 'nd-new'), main = el('div', 'nd-main');
  const shut = button('nd-close', '×', close);
  shut.title = 'Close (Esc)';
  top.append(brandPart(NAME, logo), shut);
  main.append(cards, side);
  fresh.append(el('h2', '', 'New Project'), tabs, main);
  page = { dlg, first, whole: ed.whole };
  body.append(projectsPart({
    list: () => window.bridge.recent.list(true), count: async (file) => sayProject(await window.bridge.recent.peek(file.path)), here: () => page?.dlg === dlg,
    kind: (file) => { const ext = file.name.split('.').pop().toLowerCase(); return ext === EXT ? '' : ext.toUpperCase(); },
    open: (path) => { close(); openRecent(path); }, browse: () => { close(); run('file.open'); }, remove: (path) => window.bridge.recent.remove(path),
  }), fresh);
  dlg.append(top, body);
  dlg.addEventListener('close', () => { dlg.remove(); if (page?.dlg === dlg) page = null; });
  document.body.append(dlg);
  draw();
  dlg.showModal();
  if (first) dlg.focus(); else f.name.focus();
}

export function activate(api) {
  api.css('newproject.css');
  const logo = api.url('logo.svg'), blank = commands.get('file.new').run;
  api.commands.add('file.new', () => open(logo), { label: 'New Project…' });
  api.commands.add('file.new-blank', blank, { label: 'New &Blank Project', menu: 'File', after: 'file.new' });
  api.commands.add('file.projects', () => open(logo), { label: 'Pro&jects…', menu: 'File', after: 'file.new-blank' });
  api.onDispose(whenNoneOpen(() => open(logo, true)));
  // Something came to be open after all: a project double-clicked, media dropped, or an agent's work.
  api.onDispose(onChange(() => { if (page && (ed.whole !== page.whole || (page.first && ed.dirty))) close(); }));
  keep('new-project', { save: () => (page ? { first: page.first } : null), restore: (was) => { if (was) setTimeout(() => open(logo, !!was.first), 300); } });
  api.onDispose(close);
}
