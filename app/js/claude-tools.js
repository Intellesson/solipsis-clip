// What an agent can do here, as tools: read the project, look at a frame, change
// clips, run a command or a script, and look after the extensions. Extensions
// add their own (api.agent.tool). Each has a kind, which the panel's mode checks
// before running it: 'read', 'edit' (the project), 'outward' (writes a file) or
// 'script'. Times go in and out as timecode.

import { addTrackOf, trackKinds } from './track-names.js';
import { labelsOn } from './labels.js';
import { agentTools, formats, effects, transitions, audioEffects, clipKinds, commands } from './registry.js';
import { trackName } from './track-names.js';
import { ed, changed, asOne, select, undo, keepOnFrames } from './editor.js';
import { findClip, addTrack, newClip, nextId, placeClip, splitClip, valueAt, endOf, setSpeed, trackOf, mediaOf, allClips, everyClip, runsOn } from './model.js';
import { timecode, readTime, secs, fpsOf, snapFrame, frameTicks } from './time.js';
import { frameCanvas, sizeOf, setParent } from './render.js';
import { Pictures } from './media.js';
import { run, commandIds } from './commands.js';
import { extensionStatus } from './extensions.js';
import { NAME, EXT, EXTS } from './brand.js';
import { saveFile } from './save-file.js';
import { whyNot } from './apply.js';

const tc = (t) => timecode(t, ed.project.rate);
const time = (s, what) => { const t = typeof s === 'number' ? Math.round(s * 705600000) : readTime(s, ed.project.rate); if (!Number.isFinite(t)) throw new Error(`${what}: "${s}" isn't a time. Use 0:00:01:12 (hours, minutes, seconds, frames) or 1.5s.`); return snapFrame(t, ed.project.rate); };
const clipOf = (id) => { const f = findClip(ed.project, id); if (!f) { const top = ed.project.tracks.flatMap((t) => t.clips).find((c) => c.comp && everyClip(c.comp).some((x) => x.id === id)); throw new Error(top ? `${id} is in the pre-comp ${top.id}: open that with pre_comps first.` : `There is no clip ${id}.`); } return f; };
// A pre-comp's contents, in its own time.
const contents = (c, deep = '    ') => (c.comp ? [...c.comp.tracks.flatMap((t) => [`${deep}track "${trackName(c.comp, t)}" (${t.kind}):`, ...t.clips.flatMap((x) => [`${deep}  ${line(x)}`, ...contents(x, `${deep}    `)])]), ...c.comp.markers.map((m) => `${deep}marker ${tc(m.at)} ${m.name}`)] : []);
const text = (t) => ({ content: [{ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t, null, 1) }] });
const NUMBERS = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'anchorX', 'anchorY', 'opacity', 'gain', 'pan'];
const plain = (v) => (v?.k ? { keys: v.k.map(([t, x, e]) => [tc(t), x, e]) } : v);
const line = (c) => `${c.id} ${c.kind} "${c.name}"${c.media ? ` ${c.media}` : ''} ${tc(c.at)} to ${tc(endOf(c))}${c.speed !== 1 ? ` at ${c.speed}x` : ''}${c.effects.length ? ` effects: ${c.effects.map((e) => `${e.kind}${e.on ? '' : ' (off)'}`).join(', ')}` : ''}${c.transIn ? ` in: ${c.transIn.kind}` : ''}${c.transOut ? ` out: ${c.transOut.kind}` : ''}`;
const str = { type: 'string' };
const own = new Pictures(4);   // the agent's own place in the media: the user's playhead stays put

const settingsOf = (reg) => reg.entries().map(([k, d]) => `${k}: ${d.name}${Object.keys(d.params || {}).length ? ` (${Object.entries(d.params).map(([n, p]) => `${n}=${JSON.stringify(p.value)}${p.type === 'choice' ? ` of ${p.options.map((o) => o[0]).join('/')}` : p.min !== undefined ? ` ${p.min}..${p.max}` : ''}`).join(', ')})` : ''}`).join('\n');
function value(v) { return v && typeof v === 'object' && Array.isArray(v.keys) ? { k: v.keys.map(([t, x, e]) => [time(t, 'A keyframe'), x, e || 'linear']).sort((a, b) => a[0] - b[0]) } : v; }

// A percentage given as a volume makes a sound a hundred times too loud.
function level(v) { const over = (v?.k ? v.k.map((k) => k[1]) : [v]).find((n) => !(n >= 0 && n <= 4)); if (over !== undefined) throw new Error(`gain ${over} can't be: it is a multiple of the sound as recorded, 0 to 4. 1 leaves it as it is, 0.5 is half; it isn't a percentage.`); return v; }

const OWN = {
  get_project: { kind: 'read', description: 'The project: its size and rate, the media, every track with its clips (short ids, times) and labels (named points and regions the user has marked, on a label track or on a clip with sound: the parts of a song, say), markers, what is selected and where the playhead is. Call it first, and again after big changes.', input_schema: { type: 'object', properties: {} },
    run() {
      const p = ed.project;
      return text([...(ed.inside.length ? [`Open: a pre-comp of "${ed.whole.name}". Its tracks and times are below; pre_comps closes it.`] : []), `${p.name}: ${p.size.join('x')}, ${fpsOf(p.rate).toFixed(3)} fps, playhead ${tc(ed.t)}, selected: ${[...ed.sel].join(', ') || 'nothing'}`, 'Media:', ...p.media.map((m) => `  ${m.id} ${m.kind} "${m.name}"${m.length ? ` ${tc(m.length)}` : ''}${m.width ? ` ${m.width}x${m.height}` : ''}`),
        ...p.tracks.flatMap((t) => [`Track ${t.id} "${trackName(p, t)}" (${t.kind}${t.hidden ? ', hidden' : ''}${t.muted ? ', muted' : ''}${t.locked ? ', locked' : ''}, level ${t.gain}):`, ...t.clips.flatMap((c) => [`  ${line(c)}`, ...contents(c)]), ...labelsOn(t).map((l) => `  label ${l.id} ${l.point ? tc(l.at) : `${tc(l.at)}-${tc(l.at + l.length)}`} "${l.name}"${l.clip ? ` (on ${l.clip.id})` : ''}`)]), ...(p.markers.length ? ['Markers:', ...p.markers.map((m) => `  ${tc(m.at)} ${m.name}`)] : [])].join('\n'));
    } },
  get_clip: { kind: 'read', description: 'Everything about one clip: position, scale, rotation, opacity, sound level, effects with their settings, masks, keyframes (times from the clip\'s start).', input_schema: { type: 'object', properties: { id: str }, required: ['id'] },
    run({ id }) { const { clip: c, track } = clipOf(id); return text({ summary: line(c), track: track.id, size: sizeOf(ed.project, c), in: tc(c.in), ...Object.fromEntries(NUMBERS.map((k) => [k, plain(c[k])])), blend: c.blend, fadeIn: tc(c.fadeIn), fadeOut: tc(c.fadeOut), data: Object.fromEntries(Object.entries(c.data).map(([k, v]) => [k, plain(v)])), effects: c.effects.map((e) => ({ id: e.id, kind: e.kind, on: e.on, params: Object.fromEntries(Object.entries(e.params).map(([k, v]) => [k, plain(v)])) })), masks: c.masks.length }); } },
  look: { kind: 'read', description: 'Shows the video\'s picture at a time (the playhead if none is given), or several as a sheet.', input_schema: { type: 'object', properties: { times: { type: 'array', items: str, maxItems: 9 } } },
    async run({ times }) {
      const list = times?.length ? times.map((t) => time(t, 'look')) : [ed.t], p = ed.project, w = list.length > 1 ? 480 : Math.min(1280, p.size[0]), scale = w / p.size[0], h = Math.round(p.size[1] * scale), cols = Math.min(3, list.length);
      const c = new OffscreenCanvas(w * cols, h * Math.ceil(list.length / cols)), g = c.getContext('2d');
      for (const [i, t] of list.entries()) g.drawImage(await frameCanvas(p, t, own, { scale }), (i % cols) * w, Math.floor(i / cols) * h, w, h);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return { content: [{ type: 'text', text: list.map(tc).join(', ') }, { type: 'image', data: btoa(s), mimeType: 'image/jpeg' }] };
    } },
  list_effects: { kind: 'read', description: 'The effects, transitions, sound effects and kinds of clip there are, with their settings.', input_schema: { type: 'object', properties: {} }, run: () => text(`Effects:\n${settingsOf(effects)}\n\nTransitions:\n${settingsOf(transitions)}\n\nSound effects:\n${settingsOf(audioEffects)}\n\nKinds of clip: video, image, audio, ${clipKinds.ids().filter((k) => clipKinds.get(k).made !== false).join(', ')}\n${clipKinds.entries().filter(([, d]) => d.made !== false).map(([k, d]) => `${k} data: ${JSON.stringify(d.defaults || {})}`).join('\n')}`) },
  edit_clips: { kind: 'edit', description: 'Changes the timeline. actions run in order: { do: "add", track?, kind, media?, at, length?, in? (where in its media it starts), name?, data? } | { do: "move", id, at, track? } | { do: "trim", id, start?, end? } (timeline times) | { do: "split", id, at } | { do: "delete", id, ripple? } | { do: "set", id, ... } with any of name, x, y, scaleX, scaleY, rotation, anchorX, anchorY, opacity, gain (the volume: 1 is as recorded, 0.5 half, 4 at most; not a percentage), pan (a number, or { keys: [[time from the clip\'s start, value, "linear"|"ease"|"in"|"out"|"hold"|[x1, y1, x2, y2] (a curve by its handles)]] }), blend, speed (what follows on the track moves along, unless ripple is false), fadeIn, fadeOut, data, time (where in its media it is, seconds from the start of the media, in place of speed: { keys } slows, stops or runs it backwards; null for none), parent (a clip it moves with, or null), matte ({ id, mode: "alpha"|"alpha-inverted"|"luma"|"luma-inverted" }, the clip it is cut out by, or null), motionBlur (true, false or a shutter angle) | { do: "transition", id, kind, length, end? } | { do: "add_track", kind: "video", "audio", "label", or a kind of clip as list_effects names them, such as "text" }. All of them are one undo step.',
    input_schema: { type: 'object', properties: { actions: { type: 'array', items: { type: 'object' } } }, required: ['actions'] },
    run: ({ actions }) => text(actions.map(edit).join('\n')) },
  set_effect: { kind: 'edit', description: 'Adds an effect to a clip (kind), or changes one (effect: its id): params by name, each a value or { keys: [...] }; on; remove; to: its place in the order (0 first).', input_schema: { type: 'object', properties: { clip: str, kind: str, effect: str, params: { type: 'object' }, on: { type: 'boolean' }, remove: { type: 'boolean' }, to: { type: 'integer' } }, required: ['clip'] },
    run(a) {
      const { clip } = clipOf(a.clip);
      let e = clip.effects.find((x) => x.id === a.effect);
      if (!e) {
        const def = effects.get(a.kind) || audioEffects.get(a.kind);
        if (!def) throw new Error(`There is no effect "${a.kind || a.effect}". list_effects names them.`);
        const why = whyNot(a.kind, clip); if (why) throw new Error(why);
        e = { id: nextId(ed.project, 'e'), kind: a.kind, on: true, params: Object.fromEntries(Object.entries(def.params || {}).map(([k, d]) => [k, d.value])) };
        clip.effects.push(e);
      }
      if (a.remove) clip.effects.splice(clip.effects.indexOf(e), 1);
      for (const [k, v] of Object.entries(a.params || {})) e.params[k] = value(v);
      if (typeof a.on === 'boolean') e.on = a.on;
      if (Number.isInteger(a.to) && !a.remove) { clip.effects.splice(clip.effects.indexOf(e), 1); clip.effects.splice(a.to, 0, e); }
      changed('doc');
      return text(a.remove ? 'Removed.' : `${e.id} ${e.kind} on ${clip.id}.`);
    } },
  look_window: { kind: 'read', description: "Shows the app's window as the user sees it: the panels, the toolbar, the preview, the timeline and any menu or dialog of the page's that is open (not the menu bar, which is the system's). Use it to check anything you changed in the app itself; look shows only the video's picture. area looks closer at a part of it, in the window's pixels.", input_schema: { type: 'object', properties: { area: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } }, required: ['x', 'y', 'w', 'h'] } } },
    async run({ area }) {
      const s = await window.bridge.backdoor.lookWindow(area);
      if (!s?.ok) throw new Error(s?.message || 'The window could not be seen.');
      return { content: [{ type: 'text', text: `${s.area.width}×${s.area.height} px of the window at ${s.area.x},${s.area.y} (the whole window is ${s.window.join('×')}), as a ${s.size.width}×${s.size.height} px picture.` }, { type: 'image', data: s.data, mimeType: s.type }] };
    } },
  select: { kind: 'read', description: 'Selects clips for the user to see.', input_schema: { type: 'object', properties: { ids: { type: 'array', items: str } }, required: ['ids'] }, run({ ids }) { select(ids.filter((id) => findClip(ed.project, id))); return text('Done.'); } },
  run_command: { kind: 'edit', description: 'Runs a menu command by id. Without an id, lists them.', input_schema: { type: 'object', properties: { id: str } }, async run({ id }) { if (/^file\.(save-as|export-)/.test(id) || (id === 'file.save' && !ed.path)) throw new Error('That opens a save window, which only the user can use. Use save_file with where it should go; if you don\'t know where, ask the user.'); if (!id) return text(commandIds().map((c) => `${c}: ${commands.get(c).label || ''}`).join('\n')); await run(id); return text(`Ran ${id}.`); } },
  run_script: { kind: 'script', description: 'Runs JavaScript in the page as the body of an async function, given app ({ ed, run, registry, changed, checkpoint, setTime, player, load(module name) }). Return a value to see it. Call app.changed("doc") after changing app.ed.project. Keyframes belong on whole frames (app.load("time") has atFrame and snapFrame): any put between two are moved to the nearest. For what no other tool can do.', input_schema: { type: 'object', properties: { code: str }, required: ['code'] },
    async run({ code }) { const r = await window.bridge.backdoor.script(`(async (app) => { const v = await (async () => { ${code}\n })(); return v === undefined ? 'Done.' : JSON.stringify(v, null, 1); })(window.app)`); if (!r.ok) throw new Error(r.error.message); return text(String(r.value ?? 'Done.')); } },
  extensions: { kind: 'edit', description: 'The app\'s extensions. action: "list" (default), or "enable", "disable", "fork" (copy a shipped one into the workspace to change it), "original" (go back to it), "remove" (take one of the user\'s own out of the workspace: it stays in Versions and they can put it back; only when they ask, or when what you made replaces it), "updated", "merge", "bug-fix", "not-bug-fix", with id.', input_schema: { type: 'object', properties: { action: str, id: str } },
    async run({ action = 'list', id }) {
      if (action === 'list') { const all = await window.bridge.workspace.extensions(), on = new Map(extensionStatus().map((s) => [s.id, s])); return text(all.map((e) => `${e.id}: ${e.name} ${e.version || ''} (${e.source}${e.forked ? ', modded' : ''}${e.disabled ? ', off' : on.get(e.id)?.status === 'failed' ? `, FAILED: ${on.get(e.id).error}` : ''}) ${e.description || ''}`).join('\n')); }
      if (id === 'credit-cap') throw new Error('Credit Cap is the user’s guard on their money: only the user turns it off or changes it.');
      const r = await window.bridge.workspace.extension(action, id);
      if (r?.ok === false) throw new Error(r.message);
      return text(r?.message || 'Done.');
    } },
  save_file: { kind: 'outward', description: `Saves the project or exports the video, with no save window to wait for. file is the whole path, or only a name to put it beside the project (in the user's Documents if it has never been saved). Its ending says what is made: .${EXT} saves the project itself there, as Save As does; .mp4 exports the video, .wav the sound, .png the frame at the playhead, .srt the subtitles. options fills in the export's own settings by the names on screen, as { "Quality": "High", "Size": "1080p: 1920 × 1080" }; the rest stay as the app has them. It answers when the file is finished, which for a long video takes a while. Save only what the user asked to have saved, where they said. A file already there is only replaced if the user says so when asked. For another export, give its command id as command (file.export-png-sequence, with a folder as file).`, input_schema: { type: 'object', properties: { file: str, options: { type: 'object' }, command: str }, required: ['file'] }, run: saveAsFile },
  save_picture: { kind: 'edit', description: 'Saves the picture at a time as a PNG in the workspace (file: its path there, under extensions/ or app/).', input_schema: { type: 'object', properties: { file: str, time: str }, required: ['file'] },
    async run({ file, time: at }) { const c = await frameCanvas(ed.project, at ? time(at, 'time') : ed.t, own), r = await window.bridge.workspace.savePicture(file, new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())); if (r?.ok === false) throw new Error(r.message); return text(r?.message || `Saved ${file}.`); } },
};

function edit(a) {
  const p = ed.project;
  if (a.do === 'add_track') { const id = { picture: 'video', sound: 'audio' }[a.kind] || a.kind || 'video', all = trackKinds(); if (!all.some((k) => k.id === id)) throw new Error(`There is no kind of track "${id}". There are: ${all.map((k) => k.id).join(', ')}.`); const t = addTrackOf(p, id); changed('doc'); return `Added track ${t.id}, ${trackName(p, t)}.`; }
  if (a.do === 'add') {
    const m = a.media && p.media.find((x) => x.id === a.media);
    if (a.media && !m) throw new Error(`There is no media ${a.media}.`);
    const kind = m ? m.kind : a.kind, def = clipKinds.get(kind);
    if (!m && (!def || def.made === false)) throw new Error(`There is no kind of clip "${kind}".`);
    const want = kind === 'audio' ? 'sound' : 'picture', track = a.track ? p.tracks.find((t) => t.id === a.track) : p.tracks.findLast((t) => t.kind === want) || addTrack(p, want);
    if (!track) throw new Error(`There is no track ${a.track}.`);
    const c = newClip({ id: nextId(p, 'c'), kind, name: a.name || m?.name || def?.name || kind, at: time(a.at ?? 0, 'at'), ...(m && { media: m.id }), ...(a.in && m && { in: time(a.in, 'in') }), length: a.length ? time(a.length, 'length') : m?.length || 5 * 705600000, data: { ...structuredClone(def?.defaults || {}), ...(a.data || {}) } });
    placeClip(p, track, c); changed('doc');
    return `Added ${line(c)}`;
  }
  const { clip: c, track } = clipOf(a.id);
  if (a.do === 'move') { const to = a.track ? p.tracks.find((t) => t.id === a.track) : track; if (!to || to.kind !== track.kind) throw new Error('It can only go on a track of the same kind.'); track.clips.splice(track.clips.indexOf(c), 1); c.at = time(a.at ?? tc(c.at), 'at'); placeClip(p, to, c); }
  else if (a.do === 'trim') { const m = mediaOf(p, c), end = a.end ? time(a.end, 'end') : endOf(c), start = a.start ? time(a.start, 'start') : c.at, inAt = Math.round(c.in + (start - c.at) * c.speed); if (end <= start) throw new Error('It would have no length.'); if (m && m.kind !== 'image') { if (inAt < 0) throw new Error('Its media starts later than that.'); if (inAt + (end - start) * c.speed > m.length + 1) throw new Error('Its media ends before that.'); c.in = inAt; } else if (runsOn(p, c)) c.in = Math.max(0, inAt); c.at = start; c.length = end - start; placeClip(p, track, c); }
  else if (a.do === 'split') { const r = splitClip(p, track, c, time(a.at, 'at')); if (!r) throw new Error('That time is outside the clip.'); changed('doc'); return `${c.id} and ${r.id}.`; }
  else if (a.do === 'delete') { track.clips.splice(track.clips.indexOf(c), 1); if (a.ripple) for (const x of track.clips) if (x.at >= endOf(c)) x.at -= c.length; changed('doc'); return `Deleted ${c.id}.`; }
  else if (a.do === 'set') { for (const k of NUMBERS) if (k in a) c[k] = k === 'gain' ? level(value(a[k])) : value(a[k]); if ('name' in a) c.name = String(a.name); if ('blend' in a) c.blend = String(a.blend); links(p, c, a); if (a.speed > 0) setSpeed(p, track, c, a.speed, { ripple: a.ripple !== false, frame: frameTicks(p.rate) }); for (const k of ['fadeIn', 'fadeOut']) if (k in a) c[k] = time(a[k], k); for (const [k, v] of Object.entries(a.data || {})) c.data[k] = value(v); }
  else if (a.do === 'transition') { if (!transitions.has(a.kind)) throw new Error(`There is no transition "${a.kind}".`); c[a.end ? 'transOut' : 'transIn'] = { kind: a.kind, length: time(a.length || '1s', 'length'), params: a.params || {} }; }
  else throw new Error(`"${a.do}" isn't an action.`);
  changed('doc');
  return line(c);
}

// What ties a clip to time and to other clips.
function links(p, c, a) {
  if ('time' in a) { if (a.time === null) delete c.time; else { const v = value(a.time), s = (x) => Math.round(Number(x) * 705600000); c.time = v?.k ? { k: v.k.map(([t, x, e]) => [t, s(x), e]) } : s(v); } }
  for (const k of ['parent', 'matte']) if (k in a) { const id = a[k]?.id || a[k]; if (!id) { delete c[k]; continue; } const { clip: o } = clipOf(id); if (o === c) throw new Error('It can\'t be tied to itself.'); if (k === 'matte') c.matte = { id, mode: a.matte.mode || 'alpha' }; else if (!setParent(p, c, o, Math.max(0, ed.t - c.at))) throw new Error('That would go round in a circle.'); }
  if ('motionBlur' in a) { if (a.motionBlur) c.motionBlur = a.motionBlur; else delete c.motionBlur; }
}
async function saveAsFile({ file, options, command }) {
  let to = String(file).trim(), id = command;
  const ext = /\.([a-z0-9]+)$/i.exec(to)?.[1].toLowerCase() || '';
  if (!/[\\/]/.test(to) && ed.path) to = ed.path.replace(/[^\\/]*$/, to);
  // A project under the old extension is saved where it is; a new one gets today's.
  if (EXTS.includes(ext) && ext !== EXT && to.toLowerCase() !== ed.path?.toLowerCase()) to = to.replace(/[^.]+$/, EXT);
  if (!id && (!ext || EXTS.includes(ext))) id = ed.path && to.toLowerCase() === ed.path.toLowerCase() ? 'file.save' : 'file.save-as';
  if (!id) {
    const f = formats.values().find((x) => x.export && x.exts?.includes(ext));
    if (!f) throw new Error(`There is no .${ext} export. There are: ${formats.values().filter((x) => x.export).flatMap((x) => x.exts || []).map((x) => `.${x}`).join(', ')}.`);
    id = `file.export-${f.id}`;
  }
  if (!commands.has(id)) throw new Error(`There is no command ${id}.`);
  if (id === 'file.save') { await run(id); if (ed.dirty) throw new Error('It was not saved.'); return `Saved ${ed.path}.`; }
  const { file: at, said } = await saveFile({ file: to, options, run: () => run(id) });
  return [`Saved as ${at}.`, ...said].join(' ');
}

const find = (name) => agentTools.get(name) || (Object.hasOwn(OWN, name) ? OWN[name] : null);
export const toolList = () => [...Object.entries(OWN), ...agentTools.entries()].map(([name, t]) => ({ name, description: t.description || name, inputSchema: t.input_schema || { type: 'object', properties: {} } }));
export const kindOf = (name, input) => { const t = find(name); if (name === 'extensions' && (input?.action || 'list') === 'list') return 'read'; if (name === 'run_command' && !input?.id) return 'read'; return t?.kind || 'edit'; };
// Whatever an agent does, by a script too, its keyframes end up on frames. Those that
// were between frames before the call are left.
async function onFrames(fn) {
  const r = await fn();
  if (keepOnFrames()) changed('doc');
  return r;
}
export async function runTool(name, input) {
  const t = find(name);
  if (!t) return { ...text(`There is no tool ${name}.`), isError: true };
  const before = ed.revision;
  try {
    const r = await (kindOf(name, input) === 'read' ? t.run(input || {}) : asOne('Agent', () => onFrames(() => t.run(input || {}))));
    return r?.content ? r : text(r ?? 'Done.');
  } catch (err) {
    // All of it or none: what was done before it went wrong is put back.
    const undone = kindOf(name, input) !== 'read' && ed.revision !== before && undo();
    return { ...text(`${err?.message || err}${undone ? ' Nothing was changed.' : ''}`), isError: true };
  }
}
export const clipCount = () => allClips(ed.project).length;
void valueAt; void trackOf; void secs;
