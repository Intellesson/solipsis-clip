// Markers on the timeline, and the panel that lists them.

import { ed, changed, checkpoint } from '/js/editor.js';
import { timecode, snapFrame } from '/js/time.js';
import { seek } from '/js/player.js';
import { ask } from '/js/dialog.js';
import { el } from '/js/controls.js';

const add = () => { const t = snapFrame(ed.t, ed.project.rate); if (ed.project.markers.some((m) => m.at === t)) return; checkpoint('Add Marker'); ed.project.markers.push({ at: t, name: `Marker ${ed.project.markers.length + 1}` }); ed.project.markers.sort((a, b) => a.at - b.at); changed('doc'); };
const drop = (m) => { checkpoint('Delete Marker'); ed.project.markers.splice(ed.project.markers.indexOf(m), 1); changed('doc'); };
async function rename(m) { const r = await ask('Rename Marker', [{ key: 'name', label: 'Name', text: true, value: m.name }]); if (r?.name) { checkpoint('Rename Marker'); m.name = r.name; changed('doc'); } }
let list;
function draw() {
  if (!list) return;
  list.replaceChildren(...ed.project.markers.map((m) => { const r = el('div', 'mk-row'), go = el('button', 'mk-go'), bin = el('button', 'ic', '×'); go.append(el('b', '', timecode(m.at, ed.project.rate)), el('span', '', m.name)); go.title = 'Double-click to rename'; go.addEventListener('click', () => seek(m.at)); go.addEventListener('dblclick', () => rename(m)); bin.title = 'Delete Marker'; bin.addEventListener('click', () => drop(m)); r.append(go, bin); return r; }));
  if (!ed.project.markers.length) list.append(el('div', 'quiet', 'No markers'));
}
export function activate(api) {
  api.css('markers.css');
  api.commands.add('markers.add', add, { label: 'Add &Marker', menu: 'Playback', accelerator: 'M', separator: true });
  api.panels.add({ id: 'markers', name: 'Markers', group: 'sound', icon: '<path d="M7 4h10v13l-5 4-5-4z"/>', mount(b) { list = el('div', 'mk'); b.append(list); draw(); }, render: draw });
  api.timeline.mark('markers', (g, v) => { g.font = v.css.font; for (const m of ed.project.markers) { const x = Math.round(v.xOf(m.at)); if (x < -80 || x > v.W + 10) continue; g.fillStyle = '#ffd35c'; g.beginPath(); g.moveTo(x - 4.5, v.RULER - 12); g.lineTo(x + 5.5, v.RULER - 12); g.lineTo(x + 5.5, v.RULER - 5); g.lineTo(x + 0.5, v.RULER - 1); g.lineTo(x - 4.5, v.RULER - 5); g.fill(); g.globalAlpha = 0.35; g.fillRect(x, v.RULER, 1, v.H); g.globalAlpha = 1; } });
  api.menus.add({ path: 'E&xtensions/Markers', label: '&Add Marker', command: 'markers.add' });
  api.menus.add({ path: 'E&xtensions/Markers', label: '&Show Markers', command: 'window.markers' });
}
