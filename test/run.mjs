// All the tests: the app's own, each in a copy of the app. app.mjs
// times playback, so it runs alone; the others run side by side, three at a
// time, since each draws and more than that overloads the computer.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './logic.mjs';
import './last-folder.mjs';
import './menu-fit.mjs';
import './ext-package.mjs';
import './house-style.mjs';
import './extension-code.mjs';
import './updater.mjs';
import './other-agents.mjs';

const one = (name, port, ...args) => new Promise((done) => {
  let out = '';
  const p = spawn(process.execPath, [fileURLToPath(new URL(name, import.meta.url)), ...args], { env: { ...process.env, PORT_FOR_TEST: port } });
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('exit', (code) => { console.log(`\n${name}\n${out.trimEnd()}`); if (code) process.exitCode = 1; done(); });
});
const several = async (list) => { const left = [...list]; await Promise.all([1, 2, 3].map(async () => { while (left.length) await one(...left.shift()); })); };
await one('voice-words.mjs', 0);
await one('recent.mjs', 0);
await one('app.mjs', 9778);
await several([['clips.mjs', 9779], ['autosave.mjs', 9780], ['backdoor.mjs', 9781], ['library.mjs', 9782], ['track-buttons.mjs', 9864], ['drag-follow.mjs', 9868], ['trim-handles.mjs', 9871], ['labels.mjs', 9872], ['dictation.mjs', 9873], ['drag-trim.mjs', 9873], ['new-track.mjs', 9874], ['loop.mjs', 9875], ['picking.mjs', 9877], ['on-comp.mjs', 9878], ['stuck.mjs', 9876], ['scroll.mjs', 9783], ['items.mjs', 9784], ['keyframe-rows.mjs', 9813], ['effects-list.mjs', 9861], ['google-flow.mjs', 9862], ['waveforms.mjs', 9814], ['projects.mjs', 9860], ['switching.mjs', 9798], ['particles.mjs', 9799], ['motion.mjs', 9802], ['writing.mjs', 9803], ['tracking.mjs', 9804], ['rigs.mjs', 9805], ['cut-out.mjs', 9806], ['titles.mjs', 9807], ['captions.mjs', 9808], ['fix-captions.mjs', 9810], ['asking.mjs', 9811], ['elevenlabs.mjs', 9812], ['hearing.mjs', 9809], ['encoder.mjs', 9800, 'one'], ['encoder.mjs', 9801, 'two'], ['background-export.mjs', 9815], ['taskbar.mjs', 9785], ['sharing.mjs', 9786], ['pre-comps.mjs', 9792], ['comp.mjs', 9793], ['search.mjs', 9794], ['save.mjs', 9795], ['write-extensions.mjs', 9796], ['changes.mjs', 9797]]);
// NarrativeFlow: its maths, a chapter all the way through, then its editor.
await Promise.all(['elements', 'emphasis', 'ending', 'engine', 'intro', 'shaders', 'svg'].map((n) => one(`narrative-flow/maths-${n}.cjs`)));
await several([['narrative-flow.mjs', 9787], ['narrative-flow-editor.mjs', 9788, 'start', 'style', 'frame', 'transport'], ['narrative-flow-editor.mjs', 9789, 'words', 'assets', 'flows'], ['narrative-flow-editor.mjs', 9790, 'elements', 'animations'], ['narrative-flow-editor.mjs', 9791, 'storyboard', 'cards']]);
