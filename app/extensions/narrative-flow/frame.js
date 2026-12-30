// The editor, a page of its own over the app (editor.html), and what the app
// gives it: the chapter, the project's pictures and sounds, the app's dialogs.

import { ed, changed, checkpoint, onChange } from '/js/editor.js';
import { run } from '/js/commands.js';
import { ask, choose, notify, tell } from '/js/dialog.js';
import { importFiles, urlOf } from '/js/media.js';
import { pause } from '/js/player.js';
import { popup } from '/js/popup.js';
import { KEY } from './chapter.js';
import { follow } from './layout.js';
import * as designs from './designs.js';

const COLOURS = ['--bg', '--bg-deep', '--line', '--hover', '--field', '--text', '--muted', '--accent', '--ui-font'];
const pack = () => ed.whole.ext[KEY];
const media = (id) => ed.whole.media.find((m) => m.id === id);
export const pictureUrl = (file) => { const m = media(pack()?.files?.[file]); return m ? urlOf(m) : ''; };
let open = null;   // { frame, off, given }

const closeMenu = () => { for (const m of document.querySelectorAll('.flyout.menu')) m.remove(); };

// Pictures picked in the file window become the project's.
async function takePictures(granted) {
  const out = [], got = await importFiles(granted), left = granted.filter((g) => !got.some((m) => m.path === g.path)).map((g) => g.name);
  // The app's own note about them would be under the editor.
  if (left.length) { tell('', []); notify('Not imported', left.join('\n')); }
  for (const m of got.filter((x) => x.kind === 'image')) {
    const known = Object.entries(pack().files).find(([, id]) => id === m.id)?.[0], file = known || `${m.id}/${m.name}`;
    if (!known) { pack().files = { ...pack().files, [file]: m.id }; changed('doc'); }
    out.push({ file, name: m.name, width: m.width, height: m.height });
  }
  return out;
}

function hostFor(mine) {
  let begun = false;
  return {
    get pack() { return pack(); },
    get fonts() { return designs.fonts(); },
    urlOf: pictureUrl,
    soundUrl: (s) => { const m = media(s.media); return m ? urlOf(m) : ''; },
    // The first change since the editor opened is the project's undo step.
    change(design) {
      if (!pack()) return;
      if (!begun) { checkpoint('NarrativeFlow'); begun = true; }
      const before = structuredClone(pack());
      pack().design = structuredClone(design);
      mine.given = pack().design;
      follow(ed.whole, before, pack());
      changed('doc');
    },
    pick: async (many = false) => takePictures(await window.bridge.media.choose(!many)),
    take: takePictures,
    save: () => run('file.save'),
    designs,
    tell: (title, text) => notify(title || text, title ? text : ''),
    confirm: async (text, ok) => (await choose(text, { buttons: [ok, 'Cancel'], defaultId: 0, cancelId: 1 })) === 0,
    prompt: async (title, ok, value) => (await ask(title, [{ key: 'v', label: 'Name', text: true, value }], [ok]))?.v ?? null,
    menu(x, y, items) { const r = mine.frame.getBoundingClientRect(); popup(r.left + x, r.top + y, items); },
    closeMenu,
    opened: () => mine.frame.contentWindow.focus(),
    close: () => closeEditor(),
  };
}

export function closeEditor() {
  if (!open) return;
  const mine = open;
  open = null;
  try { mine.host.editor?.stop(); mine.host.editor?.give(); } catch (err) { console.error(err); }
  mine.off();
  closeMenu();
  mine.frame.remove();
}
export const isOpen = () => !!open;

export function openEditor(api) {
  if (open || !pack()) return;
  pause();
  const mine = open = { frame: document.createElement('iframe'), given: pack().design }, { frame } = mine;
  mine.host = frame.host = hostFor(mine);
  frame.className = 'nf-editor';
  frame.title = 'NarrativeFlow';
  frame.src = api.url('editor.html');
  const dress = () => {
    const root = frame.contentDocument?.documentElement, now = getComputedStyle(document.documentElement);
    if (root) for (const k of COLOURS) root.style.setProperty(k, now.getPropertyValue(k));
  };
  frame.addEventListener('load', () => { dress(); frame.classList.add('on'); });
  document.body.append(frame);

  // The Edit menu works on what is open here, not on the timeline behind.
  const field = () => { const f = frame.contentDocument?.activeElement; return f?.matches('input[type="text"], input[type="number"], textarea') ? frame.contentDocument : null; };
  const offs = [['undo', 'Undo'], ['redo', 'Redo'], ['cut', 'Cu&t'], ['copy', '&Copy'], ['paste', '&Paste'], ['delete', 'De&lete'], ['duplicate', '&Duplicate'], ['select-all', 'Select &All']].map(([id, label]) => api.commands.add(`edit.${id}`, () => {
    const doc = field();
    if (doc) { if (id !== 'duplicate') doc.execCommand(id === 'select-all' ? 'selectAll' : id); } else if (id === 'undo' || id === 'redo') mine.host.editor?.[id]();
  }, { label }));
  const project = ed.whole;
  offs.push(onChange((k) => {
    if (open !== mine) return;
    if (!pack() || (k.has('open') && ed.whole !== project)) { closeEditor(); return; }
    if (k.has('style') || k.has('open')) dress();
    if (k.has('doc') && pack().design !== mine.given) { mine.given = pack().design; mine.host.editor?.takeDesign(pack().design); }
  }));
  mine.off = () => offs.forEach((off) => off());
}
