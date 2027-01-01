// Dictation in the Agent Backdoor: a sentence played in place of a microphone
// comes out in the prompt box. No real microphone is opened, and nothing speaks.
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { start, js, ok, run, until } from './copy.mjs';

const wav = path.join(os.tmpdir(), `dictation-${process.pid}.wav`);
if (process.platform === 'win32') execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wav}'); $s.Speak('Please draw a red circle in the middle of the page.'); $s.Dispose()`]);
await run(async () => {
  await start();
  await js("app.run('agent.toggle')");
  ok('one microphone, and nothing to call with', await until("return document.querySelectorAll('.voice-dictate').length === 1 && !document.querySelector('.voice-call, .voice-menu')"));
  ok('nothing left that speaks', await js("return ['speak', 'voices', 'warm', 'hush'].every((k) => !(k in bridge.voice))"));
  if (!(await js('const s = await bridge.voice.status(); return s.whisper && s.model'))) { console.log('no speech model here: the rest is left out'); return; }
  await js("const c = new AudioContext(); navigator.mediaDevices.getUserMedia = async () => c.createMediaStreamDestination().stream; await (await import('/ext/voice-calls/index.js')).debug.dictate()");
  ok('it listens', await js("return document.querySelector('.voice-dictate').matches('.on') && document.getElementById('claude-input').placeholder === 'Listening…'"));
  const sound = fs.readFileSync(wav).toString('base64');
  await js(`const d = (await import('/ext/voice-calls/index.js')).debug; await d.feedDictation(Uint8Array.from(atob('${sound}'), (c) => c.charCodeAt(0))); await d.stopDictation(true)`);
  const said = await js("return document.getElementById('claude-input').value");
  ok('what was said is in the box, not sent', /red circle in the middle of the page/i.test(said), said);
  ok('and it has stopped', await js("return !document.querySelector('.voice-dictate').matches('.on')"));
});
fs.rmSync(wav, { force: true });
