// The picture itself: media and effects dropped on it, and its right-click menu.

import { ed, select } from '/js/editor.js';
import { toProject, hit, under } from '/js/stage.js';
import { importFiles } from '/js/media.js';
import { addMedia, makeDropped, addEffect, addTransition, presetOf } from '/js/apply.js';
import { popup } from '/js/popup.js';
import { clipMenu, menuItem } from './edit.js';

export const mediaIn = async (d) => (d.types.includes('application/x-media') ? JSON.parse(d.getData('application/x-media')).map((id) => ed.project.media.find((m) => m.id === id)) : importFiles((await window.bridge.media.grant(window.bridge.media.dropped(d.files))).filter(Boolean)));
const takes = (e) => ['Files', 'application/x-media', 'application/x-effect', 'application/x-make'].some((k) => e.dataTransfer.types.includes(k));

export function bindComp(api) {
  const stage = document.getElementById('stage'), off = new AbortController(), on = (name, fn) => stage.addEventListener(name, fn, { signal: off.signal });
  on('dragover', (e) => { if (!takes(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  on('drop', async (e) => {
    if (!takes(e)) return;
    e.preventDefault();
    const point = toProject(e), at = ed.t, kind = e.dataTransfer.getData('application/x-effect');
    if (e.dataTransfer.types.includes('application/x-make')) { makeDropped(e.dataTransfer.getData('application/x-make'), { at, point }); return; }
    if (kind) {
      const clip = hit(point.x, point.y);
      if (!clip) return;
      const got = presetOf(kind);
      if (got?.[1]) addTransition(got[0], clip, at > clip.at + clip.length / 2);
      else if (got) { const many = ed.sel.has(clip.id); if (!many) select([clip.id]); addEffect(kind, many ? undefined : [clip]); }
      return;
    }
    addMedia(await mediaIn(e.dataTransfer), at, null, point);
  });
  on('contextmenu', (e) => {
    if (e.target.closest('#notice')) return;
    e.preventDefault();
    const point = toProject(e), got = under(point.x, point.y), clip = got.held ? got.held.find((c) => c === got.clip) || got.held[0] : got.clip;
    if (clip) { if (!ed.sel.has(clip.id)) select([clip.id]); clipMenu(e.clientX, e.clientY, clip); return; }
    popup(e.clientX, e.clientY, [menuItem('Fit in Window', 'view.fit'), menuItem('100%', 'view.actual'), null, menuItem('Paste', 'edit.paste'), menuItem('Import…', 'media.import'), null, menuItem('Project Settings…', 'project.settings')]);
  });
  api.onDispose(() => off.abort());
}
