// Questions that can be told not to come again: a track's delete button, Don't
// Ask Again, and Preferences to have it asked once more.
import { start, js, ok, box, press, run } from './copy.mjs';

run(async () => {
  await start();
  const tracks = () => js('return app.ed.project.tracks.map((t) => t.id)');
  const bin = () => js("document.querySelector('.tl-track .del').click(); await new Promise((r) => setTimeout(r, 300))");
  await js("const M=await app.load('model'); M.addTrack(app.ed.project,'sound'); M.addTrack(app.ed.project,'sound'); app.changed('doc'); await new Promise((r)=>setTimeout(r,1200))");
  const was = await tracks(); let s;
  ok('each track has the button', (await js("return document.querySelectorAll('.tl-track .del').length")) === was.length);
  await bin(); s = await box(); ok('it asks first', /^Delete /.test(s) && /Don't Ask Again/.test(s), s);
  await press('Cancel'); ok('Cancel keeps the track', (await tracks()).length === was.length);
  await bin(); await js("document.querySelector('dialog .again input').click()"); await press('Cancel');
  await bin(); ok('ticked but cancelled, it still asks', /^Delete /.test(await box()));
  await js("document.querySelector('dialog .again input').click()"); await press('Delete'); s = await tracks(); ok('Delete takes that track', s.length === was.length - 1 && !s.includes(was[0]), s);
  await js('await new Promise((r)=>setTimeout(r,1200))'); await bin(); ok('then it goes unasked', (await box()) === '' && (await tracks()).length === was.length - 2);
  await js("await app.run('edit.undo')"); ok('one undo brings it back', (await tracks()).length === was.length - 1);
  await js("app.run('edit.preferences'); await new Promise((r)=>setTimeout(r,500))"); s = await box(); ok('Preferences lists the question', /Ask Before Deleting a Track/.test(s) && /Agent Guidebook/.test(s), s);
  ok('it is off there', (await js("return document.querySelector('dialog[open] input').checked")) === false);
  await js("document.querySelector('dialog[open] input').click()"); await press('OK'); await js('await new Promise((r)=>setTimeout(r,1200))');
  await bin(); ok('turned on, it asks again', /^Delete /.test(await box())); await press('Cancel');
  ok('it is in the Edit menu', (await js("return (await app.load('menus')).menuTree().find((m)=>/Edit/.test(m.label)).submenu.at(-1).id")) === 'edit.preferences');
});
