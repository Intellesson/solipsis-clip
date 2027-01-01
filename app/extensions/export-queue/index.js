// The Export Queue: its panel, its commands and what agents can do with it.

import { el } from '/js/controls.js';
import { popup } from '/js/popup.js';
import { notify } from '/js/dialog.js';
import { endTime, ed, projectName } from '/js/editor.js';
import { pause } from '/js/player.js';
import { run as runCommand } from '/js/commands.js';
import { isOpen } from '/js/dock.js';
import { working } from '/js/loading.js';
import { flash } from '/js/app.js';
import { exportHooks } from '/js/background.js';
import { projectOf } from '/js/media.js';
import { queue, onQueue, formats, formatOf, snapshot, add, addFile, start, stop, remove, again, runOne, addOwn, onFinished } from './run.js';
import { openExport, presets, settle, last } from './dialog.js';

const STATE = { waiting: 'Waiting', going: '', done: 'Done', stopped: 'Stopped', failed: 'Failed' };
export function activate(api) {
  api.css('queue.css');
  let list = null, go = null, foot = null, there = null;
  const ready = async () => { there ??= (await formats()).length > 0; if (!there) notify('FFmpeg isn’t on this computer.', { detail: 'These formats are made by FFmpeg, a free program. MP4, WAV and PNG work without it.' }); return there; };
  const nothing = () => { if (endTime()) return false; notify('There is nothing on the timeline to export.'); return true; };
  async function dialog(only = false) {
    if (nothing() || !(await ready())) return; pause();
    const from = snapshot(), r = await openExport(from, null, projectName()); if (!r) return;
    const item = await add(r.settings, from, r.name); if (!item) return;
    show(); if (r.go !== 'queue') { item.now = true; start(false); }
  }
  const show = () => { if (!isOpen('export-queue')) runCommand('window.export-queue'); };
  exportHooks.queue = (o) => { const over = addOwn(o); show(); return over; };
  onFinished((x) => { if (x.state === 'done') flash(`Exported ${x.path.split(/[\\/]/).pop()}.`); else if (x.state === 'failed' && !x.go) notify('It could not be exported.', { detail: x.error }); });
  const guarded = (fn) => async () => { try { await fn(); } catch (err) { notify('It could not be exported.', { detail: err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }); } };
  async function files() {
    if (!(await ready())) return;
    const got = await window.bridge.media.choose(); if (!got?.length) return;
    let beside = null; await working('Reading', async (job) => { for (const f of got) f.project = await projectOf(f, (v) => job.progress(v, f.name)); }, { can: false });
    const r = await openExport({ project: got[0].project, marks: null }, null, got[0].project.name); if (!r) return;
    for (const f of got) { const item = await add(r.settings, { project: f.project, marks: null }, f === got[0] ? r.name : f.project.name, { beside }); if (!item) return; beside ||= item.place.token; }
    if (r.go === 'export') start();
  }
  const watch = guarded(async () => {
    if (!(await ready())) return; const dir = await window.bridge.encoder.watch(); if (!dir) return;
    const r = await openExport({ project: structuredClone(ed.whole), marks: null }, null, 'Watched Folder'); if (!r) { window.bridge.encoder.unwatch(dir); return; }
    queue.watching = [...queue.watching.filter((w) => w.dir !== dir), { dir, settings: r.settings }]; draw();
  });
  window.bridge?.encoder?.onFound?.(async ({ dir, file, beside }) => { const w = queue.watching.find((x) => x.dir === dir); if (!w) return; try { await addFile(file, w.settings, beside); start(); } catch (err) { console.warn(`${file}: ${err.message}`); } });

  function draw(light = false) {
    if (!list) return;
    if (light && queue.going) { const r = list.querySelector(`[data-id="${queue.going.item.id}"]`); if (r) { r.querySelector('.xq-bar i').style.width = `${queue.going.item.progress * 100}%`; r.querySelector('.xq-text').textContent = queue.going.item.text; return; } }
    list.replaceChildren(...queue.items.map((x) => {
      const r = el('div', `xq-item ${x.state}`), top = el('div', 'xq-top'), name = el('span', 'xq-name', x.path.split(/[\\/]/).pop()), more = el('button', 'ic', '⋯'), under = el('div', 'xq-text', x.state === 'going' ? x.text : x.error || (x.state === 'done' && x.text) || STATE[x.state]), bar = el('div', 'xq-bar'), i = el('i');
      r.dataset.id = x.id; r.title = x.settings ? `${formatOf(x.settings.format)?.name}\n${x.path}` : x.path; i.style.width = `${(x.state === 'done' ? 1 : x.progress) * 100}%`; bar.append(i); more.type = 'button'; more.title = 'More';
      more.addEventListener('click', () => { const b = more.getBoundingClientRect(); popup(b.left, b.bottom, [
        ...(x.state === 'done' ? [{ label: 'Show in Folder', run: () => window.bridge.exporting.show(x.path) }] : []),
        ...(x.state !== 'going' && x.settings ? [{ label: 'Settings…', run: async () => { const g = await openExport(x, x.settings, x.name); if (g) { x.settings = g.settings; again(x); if (g.go === 'export') start(); } } }] : []),
        ...(['done', 'failed', 'stopped'].includes(x.state) && x.settings ? [{ label: 'Export Again', run: () => { again(x); } }] : []),
        ...(x.settings ? [{ label: 'Duplicate…', run: guarded(async () => { const g = await openExport(x, x.settings, x.name); if (g) await add(g.settings, x, g.name); }) }] : []),
        ...(x.state === 'going' ? [{ label: 'Stop', run: () => stop(x) }] : []), { label: 'Remove', run: () => remove(x) },
      ]); });
      top.append(name, more); r.append(top, bar, under); return r;
    }), ...queue.watching.map((w) => { const r = el('div', 'xq-item watched'), top = el('div', 'xq-top'), x = el('button', 'ic', '×'); x.type = 'button'; x.title = 'Stop watching'; x.addEventListener('click', () => { window.bridge.encoder.unwatch(w.dir); queue.watching = queue.watching.filter((q) => q !== w); draw(); }); top.append(el('span', 'xq-name', w.dir.split(/[\\/]/).pop()), x); r.title = w.dir; r.append(top, el('div', 'xq-text', `Watched: ${formatOf(w.settings.format)?.name}`)); return r; }));
    go.textContent = queue.going ? 'Stop' : 'Start'; go.disabled = !queue.going && !queue.items.some((x) => x.state === 'waiting');
  }
  onQueue(draw); api.onDispose(() => { exportHooks.queue = null; stop(); for (const w of queue.watching) window.bridge.encoder.unwatch(w.dir); queue.watching = []; });
  api.panels.add({ id: 'export-queue', name: 'Export Queue', icon: '<path d="M3 4h12v4H3zM3 11h9v4H3zM3 18h6v3H3zM18 7v13M14.5 16.5L18 20l3.5-3.5"/>', render: () => draw(), mount(b) {
    list = el('div', 'xq-list'); foot = el('div', 'xq-foot'); const plus = el('button', 'small', 'Add'); go = el('button', 'small default', 'Start'); plus.type = go.type = 'button';
    plus.addEventListener('click', () => { const r = plus.getBoundingClientRect(); popup(r.left, r.top, [{ label: 'This Project…', run: guarded(() => dialog(true)) }, { label: 'Files…', run: guarded(files) }, { label: 'Watch Folder…', run: watch }, { label: 'Clear Finished', run: () => { queue.items = queue.items.filter((x) => !['done', 'stopped'].includes(x.state)); draw(); } }]); });
    go.addEventListener('click', () => (queue.going ? stop() : start())); foot.append(plus, go); b.append(list, foot); draw();
  } });
  api.commands.add('file.export-more', guarded(() => dialog()));
  api.formats.add({ id: 'media', name: 'Other Formats', exts: ['mov', 'mkv', 'webm', 'gif', 'mp3', 'm4a', 'flac', 'aiff', 'ogg', 'opus', 'avi', 'mxf', 'mpg', 'wmv'], export: { label: 'Other &Formats…', accelerator: 'CmdOrCtrl+Shift+M', run: guarded(() => dialog()) } });
  api.commands.add('export-queue.files', guarded(files)); api.commands.add('export-queue.watch', watch); api.commands.add('export-queue.start', () => start());
  for (const [label, command] of [['&Export…', 'file.export-more'], ['&Convert Files…', 'export-queue.files'], ['&Watch Folder…', 'export-queue.watch'], ['&Start Queue', 'export-queue.start'], ['Show &Queue', 'window.export-queue']]) api.menus.add({ path: 'E&xtensions/Export Queue', label, command });

  api.agent.tool({
    name: 'export_media', kind: 'outward',
    description: 'Exports the project in any format there is, or puts it in the Export Queue. action "list": formats with their options, and presets; "export": writes it now to file (the whole path; its ending is put right for the format); "queue": puts it in the queue and starts it, and "status" says how the queue is getting on. settings: { format, options: { … }, size: "1" | "0.5" | "own", width, height, fit: "bars" | "fill" | "stretch", fps: "" | "25", range: "whole" | "marks", sound, timecode }, over the preset if one is named.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'export', 'queue', 'status'] }, file: { type: 'string' }, preset: { type: 'string' }, settings: { type: 'object' } }, required: ['action'] },
    async run({ action, file, preset, settings = {} }) {
      if (!(await formats()).length) throw new Error('FFmpeg isn’t on this computer: only MP4, WAV and PNG can be exported, with save_file.');
      if (action === 'status') return queue.items.map((x) => `${x.path}: ${x.state}${x.state === 'going' ? ` ${Math.round(x.progress * 100)}%` : ''}${x.error ? `, ${x.error}` : ''}`).join('\n') || 'The queue is empty.';
      if (action === 'list') return `Presets: ${presets().filter((p) => formatOf(p[2].format)).map(([g, n]) => `${g}: ${n}`).join('; ')}.\nFormats:\n${queue.formats.map((f) => `${f.id} (${f.name}): ${f.fields.map((x) => `${x.key}${x.options ? `=${x.options.map(([v]) => v || '""').join('|')}` : x.check ? '=true|false' : ` ${x.min}..${x.max}`}`).join(', ')}`).join('\n')}`;
      const p = preset && presets().find((x) => x[1].toLowerCase() === preset.toLowerCase()); if (preset && !p) throw new Error(`There is no preset called ${preset}.`);
      if (settings.format && !formatOf(settings.format)) throw new Error(`There is no format called ${settings.format}.`);
      const base = p ? p[2] : settings.format ? { format: settings.format } : last(), s = settle({ ...base, ...settings, options: { ...(!settings.format || settings.format === base.format ? base.options : {}), ...settings.options } });
      if (!file) throw new Error('Say where it goes, in file.');
      const to = await window.bridge.saveTo(file); if (to.why) throw new Error(to.why);
      let item; try { item = await add(s, snapshot(), projectName()); } finally { await window.bridge.saveTo(''); }
      if (!item) throw new Error('It has nowhere to go.');
      if (action === 'queue') { start(); return `In the queue: ${item.path}.`; }
      item.state = 'going'; try { const ok = await runOne(item, { progress(v) { item.progress = v; }, cancelled: () => false }); item.state = ok ? 'done' : 'stopped'; } catch (err) { item.state = 'failed'; item.error = err.message; throw err; } finally { draw(); }
      return `Exported ${item.path}.`;
    },
  });
}
