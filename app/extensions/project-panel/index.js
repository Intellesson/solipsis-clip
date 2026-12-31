// The Assets panel, at the left: the media, to be dragged to the timeline.

import { ed, changed, checkpoint } from '/js/editor.js';
import { everyClip, everyTrack } from '/js/model.js';
import { timecode, fpsOf, nameRate } from '/js/time.js';
import { thumb, isMissing, relink, urlOf } from '/js/media.js';
import { addMedia } from '/js/apply.js';
import { popup } from '/js/popup.js';
import { confirm, notify } from '/js/dialog.js';
import { run } from '/js/commands.js';
import { el } from '/js/controls.js';

const picked = new Set();
let list, search, body;
const NOTE = '<svg viewBox="0 0 24 24"><path d="M9 17V6l9-2v11"/><circle cx="6.8" cy="17" r="2.2"/><circle cx="15.8" cy="15" r="2.2"/></svg>';
const find = (id) => ed.project.media.find((m) => m.id === id);
const chosen = () => ed.project.media.filter((m) => picked.has(m.id));
const about = (m) => [m.width && `${m.width} × ${m.height}`, m.fps && `${Number(fpsOf(nameRate(m.fps)).toFixed(3))} fps`, m.length && timecode(m.length, ed.project.rate)].filter(Boolean).join('  ');

async function remove() {
  const all = chosen(), used = new Set(everyClip(ed.whole).map((c) => c.media)), n = all.filter((m) => used.has(m.id)).length;
  if (!all.length || (n && !(await confirm(`Remove ${all.length > 1 ? `${all.length} items` : all[0].name}?`, { detail: 'Its clips on the timeline go too. The file itself is not touched.', ok: 'Remove' })))) return;
  checkpoint('Remove Media');
  const ids = new Set(all.map((m) => m.id));
  ed.project.media = ed.project.media.filter((m) => !ids.has(m.id));
  for (const t of everyTrack(ed.whole)) t.clips = t.clips.filter((c) => !ids.has(c.media));
  picked.clear();
  changed('doc'); changed('selection');
}
async function find_(m) {
  const [f] = await window.bridge.media.choose(true);
  if (!f) return;
  try { await relink(m, f); } catch (err) { notify(err.message); }
}
function row(m) {
  const r = el('div', `pp-row${picked.has(m.id) ? ' on' : ''}${isMissing(m) ? ' missing' : ''}`), pic = el('span', 'pp-pic'), text = el('span', 'pp-text');
  r.dataset.id = m.id; r.draggable = true; r.title = m.path;
  const im = m.kind === 'audio' ? null : thumb(m, 0);
  if (im) { const c = el('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); pic.append(c); } else if (m.kind === 'audio') pic.innerHTML = NOTE;
  text.append(el('b', '', m.name), el('span', '', isMissing(m) ? 'Missing' : about(m)));
  r.append(pic, text);
  return r;
}
let last = '';
function draw(force = false) {
  const q = search.value.trim().toLowerCase(), all = ed.project.media.filter((m) => m.name.toLowerCase().includes(q)), key = JSON.stringify([all.map((m) => [m.id, m.name, isMissing(m), !!urlOf(m), m.kind !== 'audio' && !!thumb(m, 0)]), [...picked], ed.project.rate]);
  if (key === last && !force) return;
  last = key;
  list.replaceChildren(...all.map(row));
  body.classList.toggle('empty', !ed.project.media.length);
}
export function activate(api) {
  api.css('project.css');
  api.commands.add('media.add', () => addMedia(chosen()), { label: '&Add to Timeline', menu: 'Clip', accelerator: 'CmdOrCtrl+/', before: 'clip.split', enabled: () => chosen().length > 0 });
  api.commands.add('media.remove', remove, { label: 'Remove from Assets', enabled: () => chosen().length > 0 });
  api.regions.add({
    id: 'project', name: 'Assets', place: 'left',
    mount(b) {
      body = b; b.classList.add('pp');
      const top = el('div', 'pp-top'), add = el('button', '', 'Import');
      search = el('input', 'search'); search.type = 'search'; search.placeholder = 'Search'; search.setAttribute('aria-label', 'Search');
      add.title = 'Import (Ctrl+I)'; add.addEventListener('click', () => run('media.import'));
      top.append(search, add);
      list = el('div', 'pp-list');
      b.append(top, list);
      search.addEventListener('input', () => draw());
      list.addEventListener('pointerdown', (e) => { const r = e.target.closest('.pp-row'); if (!r) { picked.clear(); draw(); return; } const id = r.dataset.id; if (e.ctrlKey) { if (!picked.delete(id)) picked.add(id); } else if (e.shiftKey && picked.size) { const ids = [...list.children].map((x) => x.dataset.id), a = ids.indexOf([...picked].at(-1)), z = ids.indexOf(id); for (const x of ids.slice(Math.min(a, z), Math.max(a, z) + 1)) picked.add(x); } else if (!picked.has(id)) { picked.clear(); picked.add(id); } for (const x of list.children) x.classList.toggle('on', picked.has(x.dataset.id)); changed('selection'); });
      list.addEventListener('dblclick', (e) => { const r = e.target.closest('.pp-row'); if (!r) { run('media.import'); return; } const m = find(r.dataset.id); if (isMissing(m)) find_(m); else addMedia([m]); });
      list.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-media', JSON.stringify([...picked])); if (chosen().every((m) => m.kind === 'audio')) e.dataTransfer.setData('application/x-media-sound', '1'); e.dataTransfer.effectAllowed = 'copy'; });
      list.addEventListener('contextmenu', (e) => { e.preventDefault(); const r = e.target.closest('.pp-row'), m = r && find(r.dataset.id); popup(e.clientX, e.clientY, m ? [['Add to Timeline', () => addMedia(chosen())], ['Add to New Track', () => addMedia(chosen(), null, null, null, true)], ['Find Media…', () => find_(m)], null, ['Remove from Assets', remove]] : [['Import…', () => run('media.import')]]); });
      last = ''; draw();
    },
    render(k) { if (['doc', 'open', 'media', 'thumbs', 'style'].some((x) => k.has(x))) { for (const id of [...picked]) if (!find(id)) picked.delete(id); draw(); } },
  });
}
