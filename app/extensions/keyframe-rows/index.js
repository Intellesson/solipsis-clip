// Keyframe Rows: a track opens out to show, under its clip, a row for each of
// the clip's effects and settings, named beside the track and with their
// keyframes in time. The sums are in rows.js; the timeline gives the room
// (the top of timeline/layers.js).

import { ed, changed, checkpoint, select, selectedClips, setTime } from '/js/editor.js';
import { effects, audioEffects, clipKinds } from '/js/registry.js';
import { findClip, trackOf, clipAt, endOf, mediaOf, addKey, hasSound } from '/js/model.js';
import { control, clipTime, el } from '/js/controls.js';
import { dbOf, gainOf } from '/js/mixer.js';
import { popup } from '/js/popup.js';
import { flash } from '/js/app.js';
import { keep } from '/js/reload.js';
import { snapFrame, TICKS } from '/js/time.js';
import { xOf, tOf, snapped, redraw, ringKey, scrolled } from '/ext/timeline/index.js';
import { soundIn, drawSound } from '/ext/timeline/sound.js';
import { groupsOf, linesOf, timesOf, keyAt, nameOf, mover, removeKeys, easeKeys, copyKeys, pasteKeys } from './rows.js';

const EASES = [['linear', 'Linear'], ['ease', 'Easy Ease'], ['in', 'Easy Ease In'], ['out', 'Easy Ease Out'], ['hold', 'Hold']];
const db = (g) => Math.max(-60, Math.round(dbOf(g) * 10) / 10);
const OPEN = 'M4 6l4 4 4-4', SHUT = 'M6 4l4 4-4 4';
const row = () => Math.round((21 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 12)) / 12);
let open = new Set(), groupOpen = new Map(), picked = new Set(), of = null, copied = null, H = 21;   // of: the clip the picked keyframes are in
const last = new Map(), made = new Map();                                                            // track id -> its clip; -> { key, el, rows }

const defOf = (k) => (k.startsWith('clip:') ? clipKinds.get(k.slice(5)) : effects.get(k) || audioEffects.get(k));
// The clip a track shows: the one selected on it, else the one it showed, else the one at the playhead.
function clipOf(track) {
  const c = track.clips.find((x) => ed.sel.has(x.id)) || track.clips.find((x) => x.id === last.get(track.id)) || clipAt(track, ed.t) || track.clips[0] || null;
  if (c) last.set(track.id, c.id);
  return c;
}
function groups(clip) {
  const track = trackOf(ed.project, clip), sound = track?.kind === 'sound' || !!mediaOf(ed.project, clip)?.sound || !!clip.comp;
  return groupsOf(clip, { picture: track?.kind === 'picture', sound, wave: hasSound(ed.project, clip), defOf, size: ed.project.size, openOf(id, any) {
    const k = `${clip.id}/${id}`;
    // One with keyframes is open to begin with, and stays as it was left.
    if (!groupOpen.has(k) && any) groupOpen.set(k, true);
    return groupOpen.get(k) || false;
  } });
}
const allValues = (clip) => groups(clip).flatMap((g) => g.values);
const lines = (track) => { const c = open.has(track.id) && clipOf(track); return c ? linesOf(groups(c)) : []; };
const theClip = () => (of && findClip(ed.project, of)?.clip) || null;
function drop() { if (picked.size) { picked = new Set(); of = null; changed('view'); redraw(); } }
function take(clip, names, add = false) {
  picked = add && of === clip.id ? new Set([...picked, ...names]) : new Set(names); of = clip.id;
  if (!ed.sel.has(clip.id)) select([clip.id]);
  changed('view'); redraw();
}
const step = (label, clip, fn) => { checkpoint(label); fn(allValues(clip)); changed('doc'); redraw(); };

// ---------- the names, beside the track ----------
// The setting as it is now: the clip's objects are new ones after an undo.
const fresh = (clipId, valueId) => { const c = findClip(ed.project, clipId)?.clip; return (c && allValues(c).find((v) => v.id === valueId)?.holders.map(([h, k]) => [h, k, c])) || []; };
function effectMenu(x, y, clipId, id) {
  const at = () => { const c = findClip(ed.project, clipId)?.clip; return [c, c?.effects.findIndex((e) => e.id === id) ?? -1]; };
  const act = (label, fn) => () => { const [c, i] = at(); if (i < 0) return; checkpoint(label); fn(c, i); changed('doc'); }, [c, i] = at(), e = c?.effects[i];
  if (!e) return;
  const swap = (d) => act('Move Effect', (k, n) => { k.effects.splice(n + d, 0, ...k.effects.splice(n, 1)); });
  popup(x, y, [[e.on ? 'Turn Off' : 'Turn On', act(e.on ? 'Turn Off Effect' : 'Turn On Effect', (k, n) => { k.effects[n].on = !k.effects[n].on; })], ['Move Up', i > 0 ? swap(-1) : null], ['Move Down', i < c.effects.length - 1 ? swap(1) : null], null, ['Remove', act('Remove Effect', (k, n) => { k.effects.splice(n, 1); })]]);
}
function head(track) {
  const clip = clipOf(track), list = lines(track), key = keyOf(track);
  if (made.get(track.id)?.key === key) return made.get(track.id).el;
  const box = el('div', 'kr-heads'), rows = [];
  for (const l of list) {
    if (l.wave === 2) continue;
    const r = el('div', l.group ? 'kr-group' : 'kr-value'); r.style.height = `${l.wave ? H * 2 : H}px`;
    if (l.wave) r.append(el('span', 'kr-still', 'Waveform'));
    else if (l.group) {
      const g = l.group, b = el('button', 'kr-name'), e = g.effect;
      b.type = 'button'; b.innerHTML = `<svg viewBox="0 0 16 16"><path d="${g.open ? OPEN : SHUT}"/></svg>`; b.append(el('span', '', g.name)); b.setAttribute('aria-expanded', g.open); b.disabled = !g.values.length;
      b.addEventListener('click', () => { groupOpen.set(`${clip.id}/${g.id}`, !g.open); changed('view'); });
      r.append(b);
      if (e) {
        const on = el('button', `kr-on${e.on ? ' on' : ''}`, 'fx'); on.type = 'button'; on.title = e.on ? 'Turn Off' : 'Turn On';
        on.addEventListener('click', () => { const x = findClip(ed.project, clip.id)?.clip.effects.find((q) => q.id === e.id); if (!x) return; checkpoint(x.on ? 'Turn Off Effect' : 'Turn On Effect'); x.on = !x.on; changed('doc'); });
        r.append(on); r.addEventListener('contextmenu', (m) => { m.preventDefault(); effectMenu(m.clientX, m.clientY, clip.id, e.id); });
      }
    } else {
      const { def, name, id } = l.value;
      if (def.type === 'fixed') r.append(el('span', 'kr-still', name));
      else {
        const level = def.type === 'level' ? { type: 'number', unit: 'dB', min: 0, max: gainOf(12), step: 0.1, value: 1, show: db, read: gainOf } : def;
        const c = control({ value: 0, ...level, label: name, slider: false, pick: undefined, holders: () => fresh(clip.id, id) });
        c.el.dataset.value = id; rows.push(c); r.append(c.el);
      }
    }
    box.append(r);
  }
  made.set(track.id, { key, el: box, rows });
  for (const x of rows) x.render();
  return box;
}
const keyOf = (track) => { const c = open.has(track.id) && clipOf(track); return c ? JSON.stringify([c.id, H, lines(track).map((l) => [l.id, l.group?.name || l.value?.name, l.group?.open, l.group?.effect?.on, l.values.length > 0])]) : ''; };

// ---------- the keyframes ----------
const lineAt = (at) => lines(at.track)[Math.floor(at.under / H)] || null;
const keyUnder = (at, clip, line) => { let best = null, d = 7; for (const t of line ? timesOf(line.values) : []) { const n = Math.abs(xOf(clip.at + t) - at.x); if (n < d) { d = n; best = t; } } return best; };
const namesAt = (line, t) => line.values.filter((v) => keyAt(v, t)).map((v) => nameOf(v, t));

function draw(g, track, { y, W, css }) {
  const clip = clipOf(track), list = lines(track);
  if (!clip) return;
  const a = xOf(clip.at), b = xOf(endOf(clip));
  g.lineWidth = 1;
  for (const [i, l] of list.entries()) {
    if (l.wave) { if (l.wave === 1) drawWave(g, clip, y + i * H, a, b, W, css); continue; }
    const top = y + i * H, mid = top + H / 2, times = timesOf(l.values), dim = !!l.group;
    g.fillStyle = l.group ? css['bg-deep'] : css.bg; g.fillRect(0, top, W, H);
    g.fillStyle = css.hover; g.globalAlpha = l.group ? 0.9 : 0.5; g.fillRect(Math.max(0, a), top, Math.min(W, b) - Math.max(0, a), H - 1); g.globalAlpha = 1;
    g.fillStyle = css.line; g.fillRect(0, top + H - 1, W, 1);
    if (times.length > 1) { g.strokeStyle = css.muted; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(xOf(clip.at + times[0]), mid); g.lineTo(xOf(clip.at + times.at(-1)), mid); g.stroke(); g.globalAlpha = 1; }
    for (const t of times) {
      const x = xOf(clip.at + t), on = of === clip.id && l.values.some((v) => picked.has(nameOf(v, t))), ease = keyAt(l.values.find((v) => keyAt(v, t)), t)[2], r = on ? 5.5 : 4.5;
      if (x < -8 || x > W + 8) continue;
      // Straight a diamond, eased round, held square.
      g.beginPath();
      if (ease === 'hold') g.rect(x - r + 1, mid - r + 1, r * 2 - 2, r * 2 - 2); else if (ease === 'linear') { g.moveTo(x, mid - r); g.lineTo(x + r, mid); g.lineTo(x, mid + r); g.lineTo(x - r, mid); g.closePath(); } else g.arc(x, mid, r - 0.5, 0, 7);
      g.fillStyle = on ? css.accent : dim ? css.muted : css.text; g.fill(); g.strokeStyle = on ? '#fff' : 'rgba(0,0,0,0.7)'; g.stroke();
      if (clip.at + t === ed.t) ringKey(g, x, mid);
    }
  }
}
function drawWave(g, clip, top, a, b, W, css) {
  const left = Math.max(0, a), right = Math.min(W, b), h = H * 2;
  g.fillStyle = css.bg; g.fillRect(0, top, W, h);
  if (right > left) {
    g.fillStyle = css.hover; g.globalAlpha = 0.5; g.fillRect(left, top, right - left, h - 1); g.globalAlpha = 1;
    g.fillStyle = css.accent; drawSound(g, soundIn(ed.project, clip), { left, right, base: top + h / 2, tall: h / 2 - 3, secAt: (x) => tOf(x) / TICKS, per: (tOf(1) - tOf(0)) / TICKS, both: true });
  }
  g.fillStyle = css.line; g.fillRect(0, top + h - 1, W, 1);
}
const frameAt = (clip, x) => Math.max(0, Math.min(clip.length, snapFrame(tOf(x), ed.project.rate) - clip.at));
function press(at, e) {
  const clip = clipOf(at.track), line = lineAt(at), t = clip && keyUnder(at, clip, line);
  if (!clip || at.track.locked) return null;
  if (t === null) return box(at, clip, e.shiftKey);
  const names = namesAt(line, t), had = of === clip.id && names.every((n) => picked.has(n));
  if (e.shiftKey && had) { take(clip, [...picked].filter((n) => !names.includes(n))); return null; }
  if (!had) take(clip, names, e.shiftKey);
  let m = null;
  return {
    follow: 'x',
    move(n) {
      if (!m && Math.abs(n.x - at.x) < 3) return;
      const now = findClip(ed.project, clip.id)?.clip; if (!now) return;
      if (!m) { m = mover(allValues(now), picked, now.length); if (!m.times.length) return; checkpoint(e.altKey ? 'Copy Keyframes' : 'Move Keyframes'); }
      const s = snapped(Math.max(0, now.at + t + tOf(n.x) - at.t), new Set(), m.times.map((x) => x - t));
      this.line = s.line; picked = m.move(s.t - now.at - t, e.altKey); changed('doc');
    },
    up() { if (!m && !e.shiftKey && !e.altKey) take(clip, names); },
  };
}
// Dragged over the rows: the keyframes in the box.
function box(at, clip, add) {
  const was = add && of === clip.id ? [...picked] : [];
  if (!was.length) drop();
  const from = scrolled().top;
  return { box: null, follow: 'box', move(n) {
    const list = lines(at.track), down = from - scrolled().top, top = at.top + down, ax = xOf(at.t), ay = at.y + down, y0 = Math.min(ay, n.y) - top, y1 = Math.max(ay, n.y) - top, x0 = Math.min(ax, n.x), x1 = Math.max(ax, n.x);
    if (x1 - x0 < 3 && y1 - y0 < 3) return;
    this.box = [x0, top + Math.max(0, y0), x1, top + Math.min(list.length * H, y1)];
    const hit = list.flatMap((l, i) => (i * H + H / 2 >= y0 && i * H + H / 2 <= y1 ? l.values.flatMap((v) => timesOf([v]).filter((t) => { const x = xOf(clip.at + t); return x >= x0 && x <= x1; }).map((t) => nameOf(v, t))) : []));
    if (hit.length || was.length) take(clip, [...was, ...hit]); else drop();
  }, up() {} };
}
function addAt(clip, line, t) {
  step('Add Keyframe', clip, (values) => { const v = values.find((x) => x.id === line.value.id); for (const [h, k] of v.holders) h[k] = addKey(h[k] ?? line.value.def.value ?? 0, t); });
  take(clip, [nameOf(line.value, t)]);
}
// Its value, in the field beside the track.
function toField(track, clip, line, t) {
  setTime(clip.at + t);
  if (line.group) return;
  const f = head(track).querySelector(`[data-value="${CSS.escape(line.value.id)}"]`)?.querySelector('input:not([type="checkbox"]), select');
  f?.focus(); f?.select?.();
}
function dbl(at) {
  const clip = clipOf(at.track), line = lineAt(at);
  if (!clip || !line || at.track.locked) return;
  const t = keyUnder(at, clip, line);
  if (t !== null) toField(at.track, clip, line, t); else if (line.value && line.value.def.type !== 'fixed') addAt(clip, line, frameAt(clip, at.x));
}
const paste = (clip, t) => { const names = pasteKeys(groups(clip), copied, t, clip.length); for (const n of names) groupOpen.set(`${clip.id}/${groups(clip).find((g) => g.values.some((v) => n.startsWith(`${v.id}@`)))?.id}`, true); return names; };
function pasteOn(clip, t) {
  checkpoint('Paste Keyframes');
  const names = paste(clip, t);
  changed('doc');
  if (names.size) take(clip, names); else flash('This clip has no such setting, or not enough room after the playhead.');
}
// Edit's commands while keyframes are picked. Copying anything else lets go of copied keyframes.
function edit(what) {
  const clip = theClip(), some = clip && picked.size > 0;
  if (what === 'paste') { const to = copied && (selectedClips()[0] || clip); if (!to) return false; pasteOn(to, clipTime(to)); return true; }
  if (what === 'duplicate' && some) { const was = copied; copied = copyKeys(groups(clip), picked); pasteOn(clip, clipTime(clip)); copied = was; return true; }
  if (!some) { if (what === 'copy' || what === 'cut') copied = null; return false; }
  if (what === 'copy' || what === 'cut') copied = copyKeys(groups(clip), picked);
  if (what === 'cut' || what === 'delete') { step(what === 'cut' ? 'Cut Keyframes' : 'Delete Keyframes', clip, (v) => removeKeys(v, picked)); drop(); }
  return true;
}
const ease = (id) => { const clip = theClip(); if (clip && picked.size) step('Keyframe Interpolation', clip, (v) => easeKeys(v, picked, id)); };
function menu(api, at, x, y) {
  const clip = clipOf(at.track), line = lineAt(at), locked = at.track.locked;
  if (!clip || !line) return;
  const t = keyUnder(at, clip, line), has = (id, label) => [label, locked ? null : () => api.commands.run(id)];
  if (t !== null) {
    const names = namesAt(line, t); if (of !== clip.id || !names.every((n) => picked.has(n))) take(clip, names);
    const now = keyAt(line.values.find((v) => keyAt(v, t)), t)[2];
    popup(x, y, [...EASES.map(([id, name]) => [`${id === now ? '✓ ' : ''}${name}`, locked ? null : () => ease(id)]), ['Graph Editor', api.commands.has?.('graph.show') === false ? null : () => api.commands.run('graph.show')], null, ...(line.value && line.value.def.type !== 'fixed' ? [['Edit Value', () => toField(at.track, clip, line, t)]] : []), ['Go to Keyframe', () => setTime(clip.at + t)], ['Select All in Row', () => take(clip, line.values.flatMap((v) => timesOf([v]).map((q) => nameOf(v, q))))], null, has('edit.cut', 'Cut'), has('edit.copy', 'Copy'), has('edit.paste', 'Paste'), null, has('edit.delete', 'Delete')]);
    return;
  }
  const f = frameAt(clip, at.x), can = !locked && line.value && line.value.def.type !== 'fixed', all = timesOf(line.values);
  popup(x, y, [['Add Keyframe Here', can ? () => addAt(clip, line, f) : null], ['Paste Keyframes Here', copied && !locked ? () => pasteOn(clip, f) : null], null, ['Select All in Row', all.length ? () => take(clip, line.values.flatMap((v) => timesOf([v]).map((q) => nameOf(v, q)))) : null], ['Hide Keyframes', () => toggle([at.track])]]);
}

// ---------- opening ----------
function toggle(tracks) {
  const on = tracks.every((t) => open.has(t.id));
  for (const t of tracks) if (on) open.delete(t.id); else open.add(t.id);
  if (on && tracks.some((t) => t.clips.some((c) => c.id === of))) drop();
  changed('view'); redraw();
}
// Every track's rows at once: away if any are open, else all of them.
const anyOpen = () => ed.project.tracks.some((t) => open.has(t.id));
function toggleAll() { const on = anyOpen(); toggle(ed.project.tracks.filter((t) => (on ? open.has(t.id) : t.clips.length))); }
const tracksOf = (clips) => [...new Set(clips.map((c) => trackOf(ed.project, c)).filter(Boolean))];

export function activate(api) {
  H = row();
  api.css('keyframe-rows.css');
  api.timeline.layer({
    id: 'rows', name: 'Keyframes', items: () => [],
    under: (track) => lines(track).length * H, drawUnder: draw,
    underKey: keyOf, underHead: head,
    pressUnder: press, openUnder: dbl, hoverUnder: (at) => { const c = clipOf(at.track); return c && !at.track.locked && keyUnder(at, c, lineAt(at)) !== null ? 'pointer' : 'default'; },
    menuUnder: (at, x, y) => menu(api, at, x, y),
    trackButtons: (track) => { const on = open.has(track.id); return [{ label: 'fx', icon: `<path d="${on ? OPEN : SHUT}"/>`, open: on, on: track.clips.some((c) => c.effects?.length), title: on ? 'Hide Effects and Keyframes (U)' : 'Show Effects and Keyframes (U)', run: () => toggle([track]) }]; },
    holdsKeys: (clip) => { const t = trackOf(ed.project, clip); return !!t && open.has(t.id) && clipOf(t) === clip; },
    clipMenuEnd: (clip) => { const t = trackOf(ed.project, clip); return t ? [[open.has(t.id) ? 'Hide Keyframes' : 'Show Keyframes', () => toggle([t])]] : []; },
    let: drop, edit,
  });
  api.commands.add('keyframe-rows.show', () => toggle(tracksOf(selectedClips())), { label: 'Show &Keyframes', menu: 'Clip', accelerator: 'U', enabled: () => ed.sel.size > 0, checked: () => { const l = tracksOf(selectedClips()); return l.length > 0 && l.every((t) => open.has(t.id)); } });
  api.commands.add('keyframe-rows.all', toggleAll, { label: 'Collapse or Expand &All Effects', menu: 'Clip', accelerator: 'Shift+U', enabled: () => ed.project.tracks.some((t) => t.clips.length) });
  api.timeline.button({ id: 'all', label: 'fx', get title() { return `${anyOpen() ? 'Collapse' : 'Expand'} All Effects (Shift+U)`; }, get icon() { return anyOpen() ? '<path d="M4 7l4-4 4 4M4 13l4-4 4 4"/>' : '<path d="M4 3l4 4 4-4M4 9l4 4 4-4"/>'; }, run: toggleAll });
  api.commands.add('keyframe-rows.ease', () => ease('ease'), { label: 'Easy Ease Selected &Keyframes', menu: 'Clip/&Keyframe Interpolation', accelerator: 'F9', enabled: () => picked.size > 0 });
  api.menus.add({ path: 'E&xtensions', label: '&Keyframe Rows', command: 'keyframe-rows.show' });
  api.onChange((kinds) => {
    // Another clip was picked: these keyframes are let go of.
    if (picked.size && (!theClip() || !ed.sel.has(of))) drop();
    if (kinds.has('style')) { const n = row(); if (n !== H) { H = n; made.clear(); changed('view'); } }
    if (kinds.has('open')) { last.clear(); made.clear(); }
    if (open.size) for (const [id, m] of made) if (open.has(id) && m.el.isConnected) for (const r of m.rows) r.render();
  });
  keep('keyframe-rows', { save: () => ({ open: [...open], groups: [...groupOpen] }), restore: (s) => { open = new Set(s?.open); groupOpen = new Map(s?.groups); changed('view'); } });
  api.onDispose(() => { open.clear(); made.clear(); });
}
