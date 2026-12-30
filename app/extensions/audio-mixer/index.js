// The Audio Mixer panel, and Audio in Properties.

import { ed, changed, checkpoint, selectedClips, settle, onChange } from '/js/editor.js';
import { trackName } from '/js/track-names.js';
import { mediaOf, hasSound } from '/js/model.js';
import { control, altered, el } from '/js/controls.js';
import { dbOf, gainOf, Mix } from '/js/mixer.js';
import { meters } from '/js/player.js';
import { secs, ticks } from '/js/time.js';
import { soundOf, RATE } from '/js/media.js';
import { working } from '/js/loading.js';

const heard = (clips) => clips.filter((c) => hasSound(ed.project, c));
const db = (v) => { const d = dbOf(v); return d === -Infinity ? -60 : Math.max(-60, Math.round(d * 10) / 10); }, say = (v) => (v <= 0 ? '-∞' : `${db(v) > 0 ? '+' : ''}${db(v).toFixed(1)}`);
// Fader travel: more of it near 0 dB.
const toPos = (g) => { const d = db(g); return g <= 0 ? 0 : d >= -12 ? 0.55 + ((d + 12) / 18) * 0.45 : 0.55 * ((d + 60) / 48); }, toGain = (p) => (p <= 0.005 ? 0 : gainOf(p >= 0.55 ? -12 + ((p - 0.55) / 0.45) * 18 : -60 + (p / 0.55) * 48));
let box, strips = [], key = '';
function strip(t) {
  const master = !t, s = el('div', `mx${master ? ' master' : ''}`), get = () => (master ? ed.project : ed.project.tracks.find((x) => x.id === t.id)), k = master ? 'master' : 'gain';
  const name = el('span', 'mx-name', master ? 'Master' : trackName(ed.project, t)), lane = el('div', 'mx-lane'), fader = el('input'), meter = el('div', 'mx-meter'), bar = el('i'), hold = el('b'), val = el('span', 'mx-val');
  fader.type = 'range'; fader.min = 0; fader.max = 1; fader.step = 0.002; fader.setAttribute('aria-label', `${name.textContent} Level`); fader.title = 'Double-click for 0 dB';
  fader.addEventListener('input', () => { checkpoint('Level', `mx${t?.id || 'm'}`); get()[k] = toGain(Number(fader.value)); changed('doc'); }); fader.addEventListener('change', settle);
  fader.addEventListener('dblclick', () => { checkpoint('Level'); get()[k] = 1; changed('doc'); });
  meter.append(bar, hold); lane.append(fader, meter); s.append(name);
  let pan = null, mute = null, solo = null;
  if (!master) {
    pan = el('input', 'mx-pan'); pan.type = 'range'; pan.min = -1; pan.max = 1; pan.step = 0.02; pan.title = 'Pan'; pan.setAttribute('aria-label', `${trackName(ed.project, t)} Pan`);
    pan.addEventListener('input', () => { checkpoint('Pan', `pan${t.id}`); get().pan = Math.abs(pan.value) < 0.05 ? 0 : Number(pan.value); changed('doc'); }); pan.addEventListener('change', settle); pan.addEventListener('dblclick', () => { checkpoint('Pan'); get().pan = 0; changed('doc'); });
    const row = el('div', 'mx-row'), b = (w, l, n) => { const x = el('button', 'ic', l); x.title = n; x.addEventListener('click', () => { checkpoint(n); get()[w] = !get()[w]; changed('doc'); }); row.append(x); return x; };
    mute = b('muted', 'M', 'Mute Track'); solo = b('solo', 'S', 'Solo Track'); s.append(pan, row);
  }
  s.append(lane, val);
  let top = 0, at = 0;
  return { el: s, render() { const x = get(); if (!x) return; if (document.activeElement !== fader || !fader.matches(':active')) fader.value = toPos(x[k]); val.textContent = say(x[k]); if (pan) { pan.value = x.pan; mute.classList.toggle('on', x.muted); solo.classList.toggle('on', x.solo); } },
    level(m) { const v = m.get(master ? 'master' : t.id) || 0, now = performance.now(); if (v >= top || now - at > 1200) { top = v; at = now; } bar.style.height = `${toPos(Math.min(v, 1.99)) * 100}%`; hold.style.bottom = `${toPos(Math.min(top, 1.99)) * 100}%`; hold.hidden = top <= 0; s.classList.toggle('hot', top > 1); } };
}
function draw() {
  if (!box) return;
  const now = JSON.stringify(ed.project.tracks.filter((t) => t.kind !== 'label').map((t) => [t.id, trackName(ed.project, t)]));
  if (now !== key) { key = now; strips = [...ed.project.tracks.filter((t) => t.kind !== 'label').map(strip), strip(null)]; box.replaceChildren(...strips.map((s) => s.el)); }
  for (const s of strips) s.render();
}
function run() { if (!box?.isConnected || !ed.playing) { for (const s of strips) s.level(new Map()); return; } const m = meters(); for (const s of strips) s.level(m); requestAnimationFrame(run); }
async function normalise() {
  const list = heard(selectedClips());
  if (!list.length) return;
  const tops = await working('Reading Sound', async (job) => { const out = []; for (const [i, c] of list.entries()) { const m = mediaOf(ed.project, c), from = secs(c.in), length = c.comp ? secs(c.length) : secs(c.length) * c.speed, mix = c.comp && new Mix({ ...ed.project, master: 1, tracks: [{ gain: 1, pan: 0, clips: [{ ...c, at: 0, gain: 1, pan: 0, fadeIn: 0, fadeOut: 0, effects: [], transIn: undefined, transOut: undefined }] }] }); let top = 0; for (let s = 0; s < length; s++) { if (job.cancelled()) return null; const [L, R] = await (mix ? mix.take(s * RATE, Math.min(RATE, Math.ceil((length - s) * RATE))) : soundOf(m, from + s, Math.min(RATE, Math.ceil((length - s) * RATE)))); for (let k = 0; k < L.length; k++) top = Math.max(top, Math.abs(L[k]), Math.abs(R[k])); job.progress((i + s / length) / list.length); } out.push(top); } return out; });
  if (!tops) return;
  checkpoint('Normalise');
  list.forEach((c, i) => { if (tops[i] > 0.0005) c.gain = Math.min(8, gainOf(-1) / tops[i]); });
  changed('doc');
}
const START = { gain: 1, pan: 0, fadeIn: 0, fadeOut: 0 };
export function activate(api) {
  api.css('mixer.css');
  api.panels.add({ id: 'mixer', name: 'Audio Mixer', group: 'sound', icon: '<path d="M6 4v16M12 4v16M18 4v16"/><rect x="4" y="13" width="4" height="3" class="solid"/><rect x="10" y="7" width="4" height="3" class="solid"/><rect x="16" y="10" width="4" height="3" class="solid"/>', mount(b) { box = el('div', 'mixer'); b.append(box); key = ''; draw(); run(); }, render: draw });
  api.onDispose(onChange((k) => { if (k.has('play') && ed.playing) run(); }));
  api.commands.add('clip.normalise', normalise, { label: '&Normalise Audio', menu: 'Clip', enabled: () => heard(selectedClips()).length > 0 });
  let rows = [];
  api.properties.add({
    id: 'audio', title: 'Audio', order: 30, when: (clips) => heard(clips).length > 0,
    applied: (clips) => heard(clips).some((c) => Object.entries(START).some(([k, v]) => altered(c[k], v))),
    clear: (clips) => { for (const c of heard(clips)) Object.assign(c, START); },
    mount(b) {
      const clips = () => heard(selectedClips()), add = (o) => { const r = control(o); rows.push(r); b.append(r.el); };
      rows = [];
      add({ label: 'Level', unit: 'dB', min: 0, max: gainOf(12), step: 0.1, slider: false, value: 1, show: db, read: gainOf, holders: () => clips().map((c) => [c, 'gain', c]) });
      add({ label: 'Pan', min: -100, max: 100, value: 0, show: (v) => (Math.abs(v) <= 1 ? v * 100 : v), read: (v) => v / 100, holders: () => clips().map((c) => [c, 'pan', c]), slider: false });
      for (const [k, label] of [['fadeIn', 'Fade In'], ['fadeOut', 'Fade Out']]) add({ label, unit: 's', step: 0.05, min: 0, moves: false, value: 0, show: secs, read: (v) => Math.max(0, ticks(v)), holders: () => clips().map((c) => [c, k]) });
    },
    render() { for (const r of rows) r.render(); },
  });
  api.menus.add({ path: 'E&xtensions', label: '&Audio Mixer', command: 'window.mixer' });
}
