// What the tests of the app share: a copy of it with data of its own, on the
// second monitor and silent, driven over CDP. Sounds are made with ffmpeg.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = Number(process.env.PORT_FOR_TEST) || 9779;
export const dir = fs.mkdtempSync(path.join(os.tmpdir(), 've-copies-')), T = 705600000;
export const ff = (...a) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...a], { cwd: dir, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stderr; };
export let app;
let ws, said = '', n = 0, fails = 0;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = new Map();
export const ok = (name, v, got) => { if (!v) fails++; console.log(v ? 'ok  ' : 'FAIL', name, v ? '' : JSON.stringify(got)); };
export const near = (a, b, by) => Math.abs(a - b) <= by;
// What is waited for is kept on the page, or its engine may clear it away first ("Promise was collected").
export const js = async (code) => { if (ws.readyState !== 1) return undefined; const id = ++n, m = await new Promise((r) => { calls.set(id, r); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(globalThis.asked ||= new Set()).add(globalThis.asking = (async()=>{${code}})()), globalThis.asking`, awaitPromise: true, returnByValue: true, userGesture: true } })); }); if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description); return m.result?.result?.value; };
export async function start(...more) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  app = spawn(path.join(root, 'node_modules/electron/dist', process.platform === 'win32' ? 'electron.exe' : 'electron'), ['-r', path.join(root, 'test/off-screen.cjs'), root, `--data-dir=${dir}/data`, ...(process.env.NO_EXPORT_DIR ? [] : [`--export-dir=${dir}`]), '--log', '--second-screen', '--mute-audio', `--remote-debugging-port=${PORT}`, ...more], { env });
  app.stdout.on('data', (d) => { said += d; }); app.stderr.on('data', (d) => { said += d; });
  for (let i = 0; i < 100; i++) { await wait(200); try { const pg = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')); if (!pg) continue; ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; }); ws.onclose = () => { for (const r of calls.values()) r({}); }; ws.onmessage = (e) => { const m = JSON.parse(e.data); calls.get(m.id)?.(m); }; for (let k = 0; k < 60; k++) { if (await js("return !!window.app && !document.getElementById('loading').classList.contains('starting')") === true) { await wait(100); await js("document.querySelector('dialog.newproj')?.close()"); return; } await wait(100); } } catch { /* not yet */ } }
  throw new Error(`The app did not start.\n${said}`);
}
export const crash = async () => { const gone = new Promise((r) => app.on('exit', r)); if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f']); else app.kill('SIGKILL'); await gone; await wait(400); };
export const box = () => js("const d=document.querySelector('dialog[open]'); return d ? d.innerText : ''");
export const press = (text) => js(`[...document.querySelectorAll('dialog[open] button')].find((b)=>b.textContent===${JSON.stringify(text)}).click(); await new Promise(r=>setTimeout(r,500))`);
export const until = async (code, tries = 60) => { for (let i = 0; i < tries; i++) { const v = await js(code); if (v) return v; await wait(100); } return false; };

// Runs the checks, then puts everything away. expected: an error the test brings about itself.
export async function run(fn, expected = null) {
  try { await fn(); const bad = said.split('\n').filter((l) => /^\[(page|export):error\]/.test(l) && !expected?.test(l)); ok('no errors on the way', !bad.length, bad); }
  catch (err) { fails++; console.error(err); } finally {
    if (app?.exitCode === null) await crash();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* still held: left in the temp folder */ }
  }
  console.log(fails ? `${fails} failed` : 'all passed');
  if (fails) process.exitCode = 1;
}
