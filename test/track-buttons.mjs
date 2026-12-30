// The tracks' own buttons, also once undo has put other objects in the project.
import { start, js, ok, wait, run } from './copy.mjs';
const tracks = () => js("return app.ed.project.tracks.map((t) => ({ id: t.id, kind: t.kind, hidden: t.hidden, muted: t.muted, solo: t.solo, locked: t.locked }))");
const press = (id, title) => js(`const b = document.querySelector('.tl-track[data-id="${id}"] button[title="${title}"]'); if (!b || b.disabled) return false; b.click(); return true`);
await run(async () => {
  await start();
  await js("const { addTrack } = await import('/js/model.js'), { checkpoint, changed } = await import('/js/editor.js'); checkpoint('Add Track'); addTrack(app.ed.project, 'picture'); changed('doc')"); await wait(300);
  const all = async (when) => {
    const [a] = await tracks();
    for (const [k, on] of [['hidden', 'Hide Track'], ['muted', 'Mute Track'], ['solo', 'Solo Track'], ['locked', 'Lock Track']]) { await press(a.id, on); await wait(150); ok(`${on} ${when}`, (await tracks()).find((t) => t.id === a.id)[k] === true); }
    const before = (await tracks()).map((t) => t.id); await press(before[0], 'Move Down'); await wait(200); const after = (await tracks()).map((t) => t.id); ok(`Move Down ${when}`, after[1] === before[0], [before, after]);
    await press(before[0], 'Move Up'); await wait(200); ok(`Move Up ${when}`, (await tracks())[0].id === before[0]);
  };
  await all('at first');
  for (let i = 0; i < 6; i++) await js("await app.run('edit.undo')");
  await wait(200); await all('after undo');
  // One that changes nothing the buttons show.
  await js("const { checkpoint, changed } = await import('/js/editor.js'); checkpoint('Name'); app.ed.project.name = 'Another'; changed('doc')"); await wait(150); await js("await app.run('edit.undo')"); await wait(200);
  const [a] = await tracks(); await press(a.id, 'Unmute Track'); await wait(150); ok('Unmute after undoing something else', (await tracks())[0].muted === false);
  await press(a.id, 'Move Down'); await wait(150); ok('and Move Down', (await tracks())[1].id === a.id);
});
