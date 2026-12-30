// A box dragged past the timeline's edge: the timeline follows, and all it goes over is picked.
import { T, start, js, ok, wait, run } from './copy.mjs';
const PORT = Number(process.env.PORT_FOR_TEST) || 9868;
run(async () => {
  await start();
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  const mouse = (type, x, y) => ws.send(JSON.stringify({ id: 1, method: 'Input.dispatchMouseEvent', params: { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 } }));
  const drag = async (from, to, hold, back) => { mouse('mouseMoved', ...from); mouse('mousePressed', ...from); await wait(60); for (let i = 1; i <= 5; i++) { mouse('mouseMoved', from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5); await wait(20); } await wait(hold); if (back) { mouse('mouseMoved', ...back); await wait(120); } mouse('mouseReleased', ...(back || to)); await wait(150); };
  const at = () => js("const X = await import('/ext/timeline/index.js'), r = X.hold().getBoundingClientRect(), s = X.scrolled(); return { x: r.left, y: r.top, w: r.width, h: r.height, left: s.left, top: s.top, rows: X.rows().map((q) => [q.y, q.h, q.clips]) }");
  // One clip of 60 s, a keyframe a second on five settings, opened out.
  await js(`const M = await app.load('model'), e = await app.load('editor'), p = M.newProject(), t = p.tracks.find((x) => x.kind === 'picture'), c = M.newClip({ id: 'c1', kind: 'solid', name: 'a', at: 0, length: 60 * ${T} });
    for (const k of ['x', 'y', 'scaleX', 'rotation', 'opacity']) c[k] = { k: Array.from({ length: 58 }, (_, i) => [(i + 1) * ${T}, i, 'linear']) }; t.clips.push(c); e.openProject(p); e.select(['c1'])`); await wait(150);
  await js("await app.run('keyframe-rows.show')"); await wait(200); await js("for (const b of document.querySelectorAll('.kr-name[aria-expanded=false]')) if (!b.disabled) b.click(); app.ed.timeline.left = 0; app.ed.timeline.scale = 60; (await import('/ext/timeline/index.js')).redraw()"); await wait(250);
  const left = () => js("const c = (await app.load('model')).findClip(app.ed.project, 'c1').clip; return ['x', 'y', 'scaleX', 'rotation', 'opacity'].map((k) => c[k]?.k?.length || 0)");
  let s = await at(), row = s.rows.find((r) => r[1] > r[2]), y = s.y + row[0] + row[2] + 4;
  await drag([s.x + 20, y], [s.x + s.w + 30, s.y + s.h - 30], 900); let n = await at(); ok('sideways it follows', n.left > s.left + 3, [s.left, n.left]);
  await js("await app.run('edit.delete')"); await wait(120); let k = await left(); const seen = Math.floor(s.w / 60) + 3; ok('more than was in sight is picked', Math.max(...k) >= 58 - 60 && Math.min(...k) < 58 - seen, [k, seen]); await js("await app.run('edit.undo')"); await wait(120);
  await js("app.ed.timeline.left = 0; const X = await import('/ext/timeline/index.js'); X.scrollBy(0, -9999)"); await wait(150);
  s = await at(); row = s.rows.find((r) => r[1] > r[2]); y = s.y + row[0] + row[2] + 4;
  await drag([s.x + 20, y], [s.x + 200, s.y + s.h + 25], 1200); n = await at(); ok('downwards too', n.top > s.top, [s.top, n.top, s.h, row]);
  await js("await app.run('edit.delete')"); await wait(120); k = await left(); ok('all five rows, from where it began', k.every((x) => x > 50 && x < 58), k); await js("await app.run('edit.undo')"); await wait(120);
  // And back: what it no longer goes over is let go of.
  await js("app.ed.timeline.left = 0; const X = await import('/ext/timeline/index.js'); X.scrollBy(0, -9999)"); await wait(150);
  await drag([s.x + 100, y], [s.x + s.w - 40, y + 60], 100); n = await at(); ok('away from the edge it stays put', n.left === 0 && n.top === 0, n);
  await drag([s.x + 100, y], [s.x + s.w + 400, y + 40], 6000); n = await at(); ok('it stops at the end of the film', n.left < 62, n.left);
});
