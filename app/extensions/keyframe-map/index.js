// The Keyframe Map: zoomed out, a frame beside a keyframe looks the same as on it, and a change
// there makes a second one. So the frames round the playhead are shown close up in the corner of
// the timeline while the selected clip has keyframes. What is in it is in map.js.

import { ed, selectedClips, checkpoint, changed } from '/js/editor.js';
import { seek } from '/js/player.js';
import { frameTicks, snapFrame } from '/js/time.js';
import { strays, putOnFrames } from '/js/on-frames.js';
import { clipKinds, effects, audioEffects } from '/js/registry.js';
import { cssVar } from '/js/stage.js';
import { el } from '/js/controls.js';
import { ID } from '/js/brand.js';
import { flash } from '/js/app.js';
import { moving } from '/ext/graph-editor/graph.js';
import { mapOf, ROUND, words } from './map.js';

const KEY = `${ID}.keyframe-map`, NAMES = 96, STEP = 9, ROW = 17, TOP = 4, WIDE = NAMES + STEP * (ROUND * 2 + 1);
const defOf = (k) => (k.startsWith('clip:') ? clipKinds.get(k.slice(5)) : effects.get(k) || audioEffects.get(k));
let shown = true, small = false;   // small: only its top line
try { const was = localStorage.getItem(KEY); shown = was !== 'off'; small = was === 'small'; } catch { /* on */ }

export function activate(api) {
  api.css('keyframe-map.css');
  const box = el('div', 'kmap'), head = el('div', 'kmap-head'), say = el('b'), fold = el('button', 'kmap-fold'), fix = el('button', 'kmap-fix', 'Put on Frames'), cv = el('canvas'), g = cv.getContext('2d');
  fold.type = fix.type = 'button'; fix.title = 'Move every keyframe in the project that is between frames onto its nearest frame'; fold.innerHTML = '<svg viewBox="0 0 12 12"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>'; head.append(say, fix, fold); box.append(head, cv);
  let now = null, queued = false;
  const midOf = (off) => NAMES + STEP * (ROUND + 0.5 + off);
  function draw() {
    queued = false;
    const tl = document.querySelector('.tl'), clip = shown && tl ? selectedClips().find((c) => c.id === [...ed.sel].at(-1)) : null;   // the one picked last
    const all = clip ? moving(clip, defOf).map((v) => ({ name: v.name, times: v.holder[v.key].k.map((k) => clip.at + k[0]) })) : [];
    if (!all.length) { box.remove(); now = null; return; }
    fix.hidden = !all.some((r) => r.times.some((x) => snapFrame(x, ed.project.rate) !== x));
    const frame = frameTicks(ed.project.rate), t = snapFrame(ed.t, ed.project.rate);
    now = mapOf(all, t, frame);
    if (box.parentNode !== tl) tl.append(box);
    say.textContent = words(now); say.classList.toggle('on', now.on);
    box.classList.toggle('small', small); fold.title = small ? 'Maximise' : 'Minimise'; fold.setAttribute('aria-label', `${fold.title} Keyframe Map`);
    if (small) return;
    const d = devicePixelRatio, H = TOP + now.rows.length * ROW + (now.more ? 14 : 0), css = Object.fromEntries(['bg-deep', 'line', 'text', 'muted', 'accent', 'tl-head'].map((k) => [k, cssVar(`--${k}`, '#888')]));
    if (cv.width !== Math.round(WIDE * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(WIDE * d); cv.height = Math.round(H * d); cv.style.width = `${WIDE}px`; cv.style.height = `${H}px`; }
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, WIDE, H); g.font = `11px ${getComputedStyle(box).fontFamily}`; g.textBaseline = 'middle';
    const foot = TOP + now.rows.length * ROW;
    g.fillStyle = css['bg-deep']; g.fillRect(NAMES, 0, WIDE - NAMES, foot);
    // A column a frame, the playhead's own lit; nothing lies before the start.
    for (let i = -ROUND; i <= ROUND + 1; i++) { g.fillStyle = css.line; g.fillRect(Math.round(midOf(i) - STEP / 2), 0, 1, foot); }
    const early = Math.min(ROUND * 2 + 1, Math.max(0, ROUND - Math.round(t / frame))); if (early) { g.fillStyle = css.line; g.fillRect(NAMES, 0, early * STEP, foot); }
    g.fillStyle = css['tl-head']; g.globalAlpha = 0.28; g.fillRect(midOf(0) - STEP / 2, 0, STEP, foot); g.globalAlpha = 1; g.fillRect(Math.round(midOf(0) - 0.75), 0, 1.5, foot);
    now.rows.forEach((r, i) => {
      const y = TOP + (i + 0.5) * ROW - 2;
      g.save(); g.beginPath(); g.rect(0, y - ROW / 2, NAMES - 6, ROW); g.clip(); g.fillStyle = css.text; g.fillText(r.name, 0, y); g.restore();
      for (const k of r.keys) { const x = midOf(k.off), on = k.off === 0, s = on ? 6 : 4.5; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath(); g.fillStyle = on ? css.accent : css.text; g.fill(); g.strokeStyle = on ? '#fff' : '#000a'; g.lineWidth = on ? 1.5 : 1; g.stroke(); }
    });
    if (now.more) { g.fillStyle = css.muted; g.fillText(`${now.more} more`, 0, foot + 7); }
  }
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const turn = (on, little = false) => { shown = on; small = little; try { localStorage.setItem(KEY, !on ? 'off' : little ? 'small' : 'on'); } catch { /* not kept */ } ask(); };
  fold.addEventListener('click', () => turn(true, !small));
  box.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (e.button || !now || x < NAMES) return;
    const row = now.rows[Math.floor((y - TOP + 2) / ROW)], key = row?.keys.find((k) => Math.abs(midOf(k.off) - x) < 6);
    seek(key ? key.at : Math.max(0, snapFrame(ed.t, ed.project.rate) + Math.round((x - NAMES) / STEP - ROUND - 0.5) * frameTicks(ed.project.rate)));
  });
  const putRight = () => { if (!strays(ed.whole).size) return flash('Every keyframe is on a frame.'); checkpoint('Put Keyframes on Frames'); const n = putOnFrames(ed.whole); changed('doc'); flash(`${n} keyframe${n > 1 ? 's' : ''} moved onto frames.`); };
  fix.addEventListener('click', putRight);
  api.commands.add('keyframe-map.on-frames', putRight, { label: 'Put Keyframes on &Frames' });
  api.menus.add({ path: 'E&xtensions', label: 'Put Keyframes on &Frames', command: 'keyframe-map.on-frames' });
  api.commands.add('keyframe-map.show', () => turn(!shown), { label: '&Keyframe Map', menu: 'View', checked: () => shown });
  api.menus.add({ path: 'E&xtensions', label: 'Ke&yframe Map', command: 'keyframe-map.show' });
  api.onChange((k) => { if (['time', 'selection', 'doc', 'inside', 'open', 'style', 'view'].some((x) => k.has(x))) ask(); });
  api.onDispose(() => box.remove());
  ask();
}
