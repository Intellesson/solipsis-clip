# Extensions

Each folder here is an extension that ships with the app: `extension.json` and a module that exports `activate(api)`.

```json
{ "id": "soft-glow", "name": "Soft Glow", "version": "1.0.0", "description": "A soft light round bright parts.", "apiVersion": 1, "main": "index.js" }
```

The `id` is the folder's name: lowercase letters, digits and dashes, starting with a letter. `requires` lists the extensions that must start first.

```js
export function activate(api) {
  api.effects.add({
    kind: 'soft-glow', name: 'Soft Glow', category: 'Stylise',
    params: { amount: { label: 'Amount', value: 50, min: 0, max: 100 } },
    passes: [`vec4 effect(vec2 uv) { vec4 c = texture(u_src, uv); return vec4(c.rgb * (1.0 + p_amount / 100.0), c.a); }`],
  });
}
```

## What `api` offers

- **`effects.add`**: `{ kind, name, category, params, passes, pre?, tables?, frames?, canvas?, spread?, points?, track?, after?, backdrop? }`. Always with `params`: every effect has settings. `needs(clip)` says what it needs when it can't go on that clip ('a video'), or ''. `after` is the kind of effect it has to follow. Each pass is GLSL with `vec4 effect(vec2 uv)`. The top of `/js/gl.js` lists what a pass can read. Colours come and go with their transparency multiplied in. `key-cleaner` uses `pre` and `frames`; `stylise` uses `spread`. `backdrop(params)` gives a tile (a canvas) put behind the clip in the preview only, never in an export; settings for it alone have `preview: true` and don't reach the passes. A setting with `when(params)` is shown only while that is true (`chroma-key` has both). One with `hidden: true` is kept and keyed but never shown, for what isn't a number (a path, strokes). `canvas(picture, { params, clip, time, full, scale, edge })` returns another canvas the same size, drawn with ordinary 2D calls before the passes, which can then be left out: `puppet` and `cut-out`. `spread(params, [w, h], clip, time)` is the room it needs round the picture, in the clip's pixels. `track: { way, area, move }` lets Tracking move it with what is filmed: see `object-blur`.
- **`transitions.add`**: `{ kind, name, params, shader }`, with `vec4 transition(vec2 uv)`, as gl-transitions has it. See `transitions`.
- **`audio.add`**: `{ kind, name, params, make(rate) }`. See `audio-effects`.
- **`clips.add`**: a kind of clip the app draws: `{ kind, name, defaults, size(clip, time, project), draw(ctx, clip, time, project), spread?(clip, time, project) }`. See `tool-text`.
- **`clips.letters(id, { state(clip, time, cells, m), spread?(clip, time), under?(ctx, clip, time, cells, m) })`** (`under` draws beneath the letters): how text's letters stand at a time: a list with `{ x, y, scale, rot, alpha, blur, color, char }` or null for each of `cells`, or null to leave the text alone. See `text-animation`.
- **`tools.add`**: `{ id, name, shortcut, slot, icon, description, features, cursor, stage, timeline, key, draw }`. `stage` and `timeline` hold `down`, `move`, `up` and `hover`; one of them needs `down`. Tools with the same `slot` share a place on the toolbar. On the stage an event has `x`, `y` (the project's pixels), `sx`, `sy` (the screen's), `shift`, `alt` and `ctrl`; `inClip()` and `outOf()` in `/js/stage.js` go between the project's pixels and a clip's own. `tool-razor` works on the timeline, `tool-shapes` on the stage.
- **`commands.add(id, run, { label, menu, accelerator, separator, enabled, checked })`**: a command, in the menu bar if it has a `menu` path (`'Clip/&New'`). **`menus.add`** puts any command in a menu: `{ path, label, command }`.
- **`settings(fields, changed)`**: settings the app draws and remembers: `[{ key, label, kind: 'range' | 'number' | 'color' | 'select' | 'check', value, min, max, step, options }]`. `mount(body)` puts them in a panel, `values.<key>` reads one. The fields are listed at the top of `/js/setting-rows.js`.
- **`panels.add`**: a dock panel: `{ id, name, icon, group, fill, mount(body), render() }`.
- **`regions.add`**: a tab that is always on screen: `{ id, name, place: 'left' | 'bottom', mount(body), render(kinds) }`.
- **`properties.add`**: a Properties section: `{ id, title, order, group?, when(clips), mount(body), render(clips, kinds), applied?(clips), clear?(clips) }`. It goes under Properties, what the clip itself is (its place, speed, sound, masks), or with `group: 'effects'` under Effects, what is done to its picture (`'transitions'` is the third group). Properties shows only what is on the clip: give one that isn't always in use `applied`, whether the clips have it, and `clear`, which takes it off. It is then offered by Add, and has a × (`transform`). `control()` in `/js/controls.js` makes a setting with its stopwatch and keyframes.
- **`formats.add`**: `{ id, name, export: { label, accelerator, run() }, import: { label, run() } }`. Each becomes a File menu command.
- **`timeline.layer`**: bars on the tracks that the user can pick, move, trim, copy and delete: see below. Use it for anything on the timeline that can be clicked.
- **`timeline.track`**: `{ id, name, kind }`, a kind of track in Add Track. Every kind of clip (`clips.add`) is there by itself, unless it has `made: false`.
- **`timeline.button`**: `{ id, title, icon, label, on, run, menu }`, a button above the tracks, after Snap; `on()` says whether it is lit, and `menu()` gives the rows of a right-click (`trim-handles` has one).
- **`timeline.mark(id, fn)`**, **`stage.overlay(id, fn)`**: draw over the timeline or the preview, for looks only: `fn(ctx, view)`. The timeline's `view` has `xOf`, `tOf`, `rows`, `W`, `H` and `RULER`. Neither is in an export.
- **`stage.handles(id, fn)`**: points on the selected clip's picture to drag with the Selection tool: `fn(clip, time)` gives `[{ x, y, name, set(x, y), to?, color? }]` in the clip's own pixels. An effect whose settings are places in hundredths of the picture needs only `points: [['x', 'y', 'Position']]`.
- **`render.ready(id, fn)`**: something an export waits for first.
- **`agent.tool`**: a tool for the Agent Backdoor: `{ name, description, input_schema, kind: 'read' | 'edit', run(input) }`.
- **`editor`** (`ed`, `checkpoint`, `changed`, `selectedClips`), **`onChange(fn)`**, **`onDispose(fn)`**, **`css(file)`**, **`url(file)`**: state, changes, tidying up, and the extension's own files.

Everything an extension adds is taken back when it is turned off or fails to start. An extension may also import the app's modules, for example `import { ed } from '/js/editor.js'`.

Keep your data in `clip.ext[key]`, or `project.ext[key]`. A clip whose kind or effect isn't there keeps its data and is saved with it. Project files are untrusted: use `textContent`, not markup, for anything from one.

## How the app hangs together

- **A pre-comp** is a clip with tracks of its own, `clip.comp` (`{ size, tracks, markers }`). While one is open, `ed.project` is its contents, in its own time, and `ed.whole` is the whole project (saved and exported). `allClips(ed.project)` gives the clips on the timeline; `everyClip(ed.whole)` gives those inside pre-comps too. `insideOf(p, clip)` (`/js/model.js`) gives a pre-comp as a project. Ask `runsOn(p, clip)` and `hasSound(p, clip)`, not the clip's media, whether it plays or sounds, and give a copy new ids with `freshIds(p, clip)`.
- **State** is `ed` (`/js/editor.js`): `ed.project`, `ed.t` (the playhead), `ed.sel` (a Set of clip ids), `ed.effect` (the effect picked), `ed.tool`, `ed.playing`, `ed.timeline`, `ed.view`. The parts of a project are listed at the top of `/js/model.js`.
- **A change** is `checkpoint('Label')`, then the change, then `changed('doc')`. That is one step of undo. A drag makes its checkpoint once, as it begins, and works from how things were at the start, so dragging back undoes itself. `select([ids])` selects; `changed('selection')` follows a change to `ed.effect`.
- **Undo puts a new project in place.** Never keep a clip or an effect between events: keep its id and find it again with `findClip(ed.project, id)`, which gives `{ clip, track }` or null.
- **Time** is whole ticks (`TICKS` a second, `/js/time.js`): `secs()`, `ticks()`, `frameTicks(rate)`, `snapFrame(t, rate)`, `timecode(t, rate)`. A clip starts at `clip.at` on the timeline; keyframes count from there (`clipTime(clip)` in `/js/controls.js` is the playhead in it).
- **Numbers that can move** are read with `valueAt(v, t)` and set with `withValue(v, t, value)`, which adds a key only if there are keys already. `isAnimated(v)` tells them apart. Keys are `{ k: [[t, value, ease]] }`, always on whole frames (`snapFrame(clip.at + t, rate) - clip.at`); `'hold'` keeps a value until the next, for switching something on and off. Splitting, trimming and changing the speed of a clip carry its keys along.
- **Effects** on a clip are `clip.effects`: `[{ id, kind, on, params }]`. `addEffect(kind, clips, params)` (`/js/apply.js`) adds one with its undo step.
- **Tracks** may be `locked` or `hidden`. Nothing on a locked track may be changed, by the mouse, a menu, a key or a command alike.
- **Pictures**: `Pictures` in `/js/media.js` reads frames of media; close it when done. `frameCanvas(project, t, pictures)` in `/js/render.js` draws a finished frame.
- **Menus and dialogs**: `popup(x, y, [[label, fn], null, [label, null, items]])` (`/js/popup.js`), `ask()`, `choose()` and `notify()` (`/js/dialog.js`), `flash(text)` (`/js/app.js`) for a word in the status bar, `working()` (`/js/loading.js`) for what takes time.
- **Rows of settings**: an effect's `params` make their own rows in Effect Controls. Elsewhere, `control()` (`/js/controls.js`) makes one, with its stopwatch, keys and undo.

## Items on the timeline

`timeline.layer` puts bars on the tracks, under the clips' names. The app does the rest: picking, dragging, trimming with snapping, undo, locked tracks, Alt+drag to copy, and Edit > Cut, Copy, Paste, Duplicate and Delete with their keys and the right-click menu. Copy, then click anywhere, then Paste works, as for clips. Times are the timeline's, in ticks.

```js
// When each clip's label shows: clip.ext.label = [{ id, from, to, text }], from the clip's start.
const { ed } = api.editor, labels = (c) => c.ext.label || [];
const at = (key) => { const [clip, id] = key.split('/'), c = findClip(ed.project, clip)?.clip; return { c, l: c && labels(c).find((x) => x.id === id) }; };
const add = (c, l) => { const id = nextId(ed.project, 'l'); c.ext.label = [...labels(c), { ...l, id }]; return `${c.id}/${id}`; };
api.timeline.layer({
  id: 'labels', name: 'Label',
  items: () => allClips(ed.project).flatMap((c) => labels(c).map((l, row) => ({ key: `${c.id}/${l.id}`, clip: c.id, at: c.at + l.from, length: l.to - l.from, row, tip: l.text, color: '#ffb35c' }))),
  set({ key }, { at: t, length }) { const { c, l } = at(key); l.from = t - c.at; l.to = l.from + length; },
  duplicate({ key }) { const { c, l } = at(key); return add(c, l); },
  remove({ key }) { const { c, l } = at(key); c.ext.label = labels(c).filter((x) => x !== l); },
  copy({ key }) { return { ...at(key).l }; },
  paste(l, t) { const c = clipAt(ed.project.tracks.find((k) => !k.locked && clipAt(k, t)) || { clips: [] }, t); return c ? add(c, { ...l, from: t - c.at, to: Math.min(c.length, t - c.at + l.to - l.from) }) : null; },
  open({ key }, x, y) { /* a double-click: popup() or ask() */ },
});
```

- `items()` is asked often: work it out from the project, keep nothing. `key` must stay the same while an item is dragged; if it can't, `set` returns the new one.
- An item has `clip` (it stays within that clip) or `track`, `at`, `length`, and may have `row` (0 is the top), `color`, `tip`, `min` and `max` (how far it may go), and `off`: drawn hollow and not dragged, for something switched off that must still be there to switch on again.
- `set`, `duplicate`, `remove` and `paste` only change the project. The app makes the checkpoint and calls `changed()`. `paste` returns null when there is nowhere to put it.
- `menu(item)` adds rows to the right-click menu, over Cut, Copy and the rest. A change made from it, or from `open`, makes its own checkpoint. `pick(item)` hears it picked, to set `ed.effect` for instance.
- Leave out a part and that can't be done to it.

- For one moment rather than a stretch, give `point: true` with `length: 0`: it is drawn as a flag, `wide` pixels of it for the name, with a line down the clip. `line: true` draws one at each end of a bar. `fine: true` lets it lie between two frames, as a beat does. `track-labels` uses all three.

A layer may also have a say in the clips themselves (how tall one is, what is drawn on it, buttons in its title, what a double-click opens, places to snap to), and an item may have its own height, name and keyframes: the top of `extensions/timeline/layers.js` lists the parts, and `pre-comps/sheet.js` uses them all. `under(track)` and the parts beside it give a layer rows of its own below a track's clips, as `keyframe-rows` has.

## Trying it

`reload_app`, then `look` for the video's picture and `look_window` for the window. Try what you made as the user would, and at its edges: a locked track, a clip that starts late, one that is trimmed, split or slowed down, nothing selected, a click somewhere else between Copy and Paste, undo and redo, the playhead outside the clip, and saving and opening again.

## In the libraries

`category` is what it is for in a word or two (`Sound`, `Effects`, `Colour`, `Text`, `Timeline`, `Drawing`, `Export`, `Themes`): the library groups the cards by it, and it is the tag in a card's corner. Left out, it takes that of what it requires. `description` (one line), `features` (a few short phrases) and `icon.svg` (48 × 48, light strokes, no background) are what a card shows. A theme has `"requires": ["themes"]` and calls `addTheme(api, …)`; see `edit-dark-theme`.
