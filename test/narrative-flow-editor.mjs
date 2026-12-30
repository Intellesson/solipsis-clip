// The NarrativeFlow editor, used as a person would: test/narrative-flow/ has a file for
// each part of it. chapters.json has what Narrative Studio sends for their chapters.
//   node test/narrative-flow-editor.mjs [part ...]
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { dir, ff, start, js as main, ok, near, wait, run } from './copy.mjs';

const require = createRequire(import.meta.url), PORT = Number(process.env.PORT_FOR_TEST) || 9779;
const chapters = require('./narrative-flow/chapters.json'), PARTS = ['start', 'style', 'frame', 'transport', 'words', 'assets', 'elements', 'animations', 'storyboard', 'cards', 'flows'];
const folder = path.join(dir, 'chapter'), project = path.join(folder, 'One.solc');
const blank = JSON.stringify({ format: 'videoeditor', version: 1, name: 'One', tracks: [] });
const FRAME = "document.querySelector('.nf-editor')";

// Code run in the editor's own page, which has its own globals.
async function inEditor() {
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:'));
  const ws = new WebSocket(page.webSocketDebuggerUrl), calls = new Map(), frames = new Map();
  let n = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.executionContextCreated') { const c = m.params.context; if (c.auxData?.isDefault) frames.set(c.id, c.auxData.frameId); }
    if (m.method === 'Runtime.executionContextDestroyed') frames.delete(m.params.executionContextId);
    calls.get(m.id)?.(m);
  };
  const call = (method, params = {}) => { const id = ++n; ws.send(JSON.stringify({ id, method, params })); return new Promise((r) => calls.set(id, r)); };
  await call('Runtime.enable');
  const top = (await call('Page.getFrameTree')).result.frameTree.frame.id;
  return {
    close: () => ws.close(),
    async js(code) {
      const context = [...frames].filter(([, f]) => f !== top).map(([id]) => id).at(-1);
      if (!context) throw new Error('the editor is not open');
      const m = await call('Runtime.evaluate', { contextId: context, expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (m.error || m.result.exceptionDetails) throw new Error(`${m.error?.message || m.result.exceptionDetails.exception?.description} in: ${code.slice(0, 160)}`);
      return m.result.result.value;
    },
  };
}

run(async () => {
  fs.mkdirSync(folder);
  ff('-f', 'lavfi', '-i', 'sine=f=300:d=60:r=48000', 'chapter/voice.wav');
  fs.writeFileSync(project, blank);
  await start(project, '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows');
  await main('window.resizeTo(1280, 940)');
  const page = await inEditor(), { js } = page;
  const until = async (code, ms = 15000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(40)) if (await js(`return !!(${code})`).catch(() => false)) return true; return false; };
  const opened = async () => {
    for (let i = 0; i < 300; i += 1, await wait(50)) if (await main(`const f=${FRAME}; return !!f?.host?.editor && !!f.contentDocument.querySelector('.vf-lane') && !f.contentDocument.getElementById('vf-overlay').classList.contains('on')`)) return;
    throw new Error('the editor never opened');
  };
  const design = () => main(`const f=${FRAME}; f?.host.editor.give(); return app.ed.project.ext['narrative-flow'].design`);
  const said = () => main("return document.querySelector('dialog[open]')?.innerText || ''");
  const dialogText = async () => { for (let i = 0; i < 100; i += 1, await wait(50)) { const s = await said(); if (s) return s; } return ''; };
  let made = 0;
  const pictures = {};   // name in the design -> file
  const t = {
    ok, near: (a, b, by = 0.03) => near(a, b, by), js, until, wait, sleep: wait, main, dir, design, dialogText,
    // Lines and fields as the chapter has them in Narrative Studio.
    async build(lines, { videoflow = null, ...rest } = {}, more = {}) {
      const key = crypto.createHash('sha256').update(JSON.stringify([lines, rest])).digest('hex').slice(0, 12), chapter = chapters[key];
      if (!chapter) throw new Error(`chapters.json has no ${key}`);
      made += 1;
      const files = Object.fromEntries((videoflow?.assets || []).filter((a) => pictures[a.filename]).map((a) => [a.filename, pictures[a.filename]]));
      fs.writeFileSync(path.join(folder, 'narrative-flow.json'), JSON.stringify({
        format: 'narrative-flow', version: 1, stamp: `s${made}`, book: 'Test Book', title: 'One', ...chapter, ...more, design: videoflow, files, fonts: ['Arial', 'Georgia'], flows: [], sounds: [{ id: 'voice', name: 'Voice', voice: true, path: path.join(folder, 'voice.wav') }],
      }));
      await main(`if (${FRAME}) ${FRAME}.host.close(); const {openProject}=await app.load('editor'), {readProject}=await app.load('model'); openProject(readProject(${JSON.stringify(blank)}), app.ed.path);`);
      await opened();
    },
    async reopen() { await main(`${FRAME}?.host.close(); await app.run('narrative-flow.edit')`); await opened(); },
    async answer(button = 'ok', value = null) {
      if (!await dialogText()) return false;
      await main(`const d=document.querySelector('dialog[open]'); ${value != null ? `const i=d.querySelector('input'); i.value=${JSON.stringify(value)}; i.dispatchEvent(new Event('input',{bubbles:true}));` : ''} [...d.querySelectorAll('button')].find((b)=>(b.textContent==='Cancel')===${button === 'cancel'}).click(); await new Promise(r=>setTimeout(r,60))`);
      return true;
    },
    async pick(label) {
      for (let i = 0; i < 100; i += 1, await wait(50)) if (await main(`const b=[...document.querySelectorAll('.flyout.menu button')].find((x)=>x.textContent.replace('✓','').trim()===${JSON.stringify(label)}); if(!b) return false; b.click(); return true`)) return;
      throw new Error(`no menu with "${label}"`);
    },
    menu: () => main("return [...document.querySelectorAll('.flyout.menu button')].map((b)=>b.textContent.trim())"),
    // Pictures picked in the file window while `act` runs.
    async choose(list, act) {
      const paths = [];
      for (const [name, ...rest] of list) {   // [name, w, h, colour, right half's colour] or [name, the file's text]
        const file = path.join(dir, `pictures${++made}`, name);
        fs.mkdirSync(path.dirname(file));
        fs.writeFileSync(file, rest.length === 1 ? rest[0] : Buffer.from(await js(`const f=await V.picture('x.png',...${JSON.stringify(rest)}); return btoa(String.fromCharCode(...new Uint8Array(await f.arrayBuffer())))`), 'base64'));
        paths.push(file);
      }
      await main(`const h=${FRAME}.host; h.pick=async()=>h.take(await bridge.media.grant(${JSON.stringify(paths)}))`);
      await js(act);
      await wait(300);
      Object.assign(pictures, await main("const p=app.ed.project; return Object.fromEntries(Object.entries(p.ext['narrative-flow'].files).map(([f,id])=>[f,p.media.find((m)=>m.id===id)?.path]))"));
    },
    exists: (file) => main(`return !!${FRAME}.host.urlOf(${JSON.stringify(file)})`),
    clean() {},
  };
  const parts = process.argv.slice(2);
  for (const part of parts.length ? parts : PARTS) {
    console.log(`     ${part}`);
    await main("for (const k of Object.keys(localStorage)) if (k.includes('.narrative-flow.')) localStorage.removeItem(k)");
    try { await require(`./narrative-flow/${part}.cjs`)(t); } catch (err) { ok(`${part} to the end`, false, String(err.message || err)); }
  }
  page.close();
});
