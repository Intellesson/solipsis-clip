// Captions: words into captions, which word is being said, and what trimming and correcting do.
import { start, js, ok, run, T } from './copy.mjs';

await run(async () => {
  await start();
  const r = await js(`const W = await import('/ext/captions/words.js'), C = await import('/ext/captions/index.js'), m = await app.load('model'), e = await app.load('editor');
    const words = 'Hello there, this is a test of captions. And here is another line of them.'.split(' ').map((w, i) => [w, 1 + i * 0.4, 1.35 + i * 0.4]);
    const list = W.phrases(words, { chars: 24, lines: 2 }); e.openProject(m.newProject()); const made = C.place(words, 'words'), c = made[0], at = (t) => W.sayingAt(c.data.say, Math.round(t * ${T}));
    const first = at(0.1), third = at(0.9); e.checkpoint('x'); m.trimHead(app.ed.project, c, Math.round(0.8 * ${T})); const after = at(0.1);
    const again = C.place(words, 'karaoke', { replace: true }), srt = (await import('/ext/subtitles/index.js')).write();
    return { all: list.map((q) => q.text.replace(/\\n/g, ' ')).join(' '), wide: Math.max(...list.flatMap((q) => q.text.split('\\n').map((l) => l.length))), stop: list.some((q) => /captions\\.$/.test(q.text)), first, third, after, left: app.ed.project.tracks.flatMap((t) => t.clips).length === again.length, lap: again.some((q, i) => i && q.at < m.endOf(again[i - 1])), srt: srt.slice(0, 40), state: await bridge.listen.state() };`);
  ok('every word is there, no line too long, a new one after a full stop', r.all.startsWith('Hello there, this') && r.all.endsWith('of them.') && r.wide <= 27 && r.stop, r);
  ok('knows which word is being said', r.first.n === 1 && r.third.n === 3, r);
  ok('and still does once trimmed', r.after.n === 3, r);
  ok('replaces the ones there were, none over another', r.left && !r.lap, r);
  ok('goes out as SRT', /-->/.test(r.srt), r);
  ok('says whether it can listen', r.state && typeof r.state.program === 'boolean', r);
});
