// ElevenLabs, against a pretend one on this computer: the key, the caps, who may
// spend, Change Voice and Generate Sound Effect. Nothing goes to the real one.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { dir, ff, T, start, js, ok, near, wait, box, press, until, run } from './copy.mjs';

const PORT = Number(process.env.PORT_FOR_TEST) || 9779, KEY = 'pretend-key-for-tests';
ff('-f', 'lavfi', '-i', 'sine=300:r=48000:d=4', 'talk.wav'); ff('-f', 'lavfi', '-i', 'sine=500:r=48000:d=4.06', 'said.wav'); ff('-f', 'lavfi', '-i', 'sine=700:r=44100:d=5', 'thud.mp3');
let used = 100, header = true, fail = 0; const asked = [];
const server = http.createServer(async (req, res) => {
  const parts = []; for await (const p of req) parts.push(p); const body = Buffer.concat(parts), url = new URL(req.url, 'http://x'), json = (v, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
  if (req.headers['xi-api-key'] !== KEY) return json({ detail: { status: 'invalid_api_key', message: 'no' } }, 401);
  if (url.pathname === '/v1/user/subscription') return json({ character_count: used, character_limit: 50000, tier: 'creator' });
  if (url.pathname === '/v1/voices') return json({ voices: [{ voice_id: 'v1', name: 'Ada', category: 'cloned', labels: { accent: 'British' } }, { voice_id: 'v2', name: 'Bill' }] });
  asked.push({ path: url.pathname, format: url.searchParams.get('output_format'), body }); if (fail) return json({ detail: { status: 'busy', message: 'Too busy' } }, fail);
  const send = (file, cost) => { used += cost; res.writeHead(200, header ? { 'character-cost': String(cost) } : {}); res.end(fs.readFileSync(path.join(dir, file))); };
  if (url.pathname.startsWith('/v1/voice-changer/')) return send('said.wav', 70);
  if (url.pathname === '/v1/sound-generation') return url.searchParams.get('output_format').startsWith('wav') ? json({ detail: { status: 'x', message: 'output_format not allowed on your plan' } }, 403) : send('thud.mp3', Math.round(JSON.parse(body).duration_seconds * 40));
  return json({}, 404);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
// The app's question about spending, in a window of its own: read, then really pressed.
// leave: the places in the list to untick first.
const targets = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((x) => x.type === 'page' && /^(Make|Change|Spend) .*[?]$/.test(x.title)), boxes = [];
async function answer(yes, leave = [], shot = '') {
  let t; for (let i = 0; i < 80 && !t; i++) { [t] = await targets(); if (!t) await wait(100); } if (!t) throw new Error('Nothing was asked.');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m.result); };
  const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); }), read = async (x) => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true })).result.value;
  const click = async (sel, k = 0) => { const [x, y] = await read(`(()=>{const r=document.querySelectorAll('${sel}')[${k}].getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await wait(250); };
  for (let i = 0; i < 40 && !(await read("performance.now()>=from")); i++) await wait(100);
  for (const k of leave) await click('input', k);
  const b = { text: await read('document.body.innerText'), focus: await read('document.activeElement.id'), rows: await read("document.querySelectorAll('li').length"), seen: await read('document.visibilityState'), back: await read("getComputedStyle(document.querySelector('main')).backgroundColor") }; boxes.push(b);
  if (shot && process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, shot), Buffer.from((await Promise.race([cdp('Page.captureScreenshot', { format: 'png' }), wait(4000)]))?.data || '', 'base64'));
  click(yes ? '#yes' : '#no').catch(() => {}); for (let i = 0; i < 40 && (await targets()).length; i++) await wait(100); ws.close(); return b;
}
run(async () => {
  await start(`--eleven-from=http://127.0.0.1:${server.address().port}`);
  const page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('app:')), ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let n = 0; const waits = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m); }; const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const mouse = (type, x, y) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  const click = async (x, y) => { await Promise.all([mouse('mousePressed', x, y), mouse('mouseReleased', x, y)]); };
  const hit = async (sel, text = '') => { const at = await js(`const b=[...document.querySelectorAll(${JSON.stringify(sel)})].filter((x)=>x.textContent.includes(${JSON.stringify(text)})).at(-1),r=b.getBoundingClientRect(); return [r.left+r.width/2,r.top+r.height/2]`); await click(...at); await wait(200); };
  const tool = (name, input) => js(`const r=await (await app.load('claude-tools')).runTool('${name}',${JSON.stringify(input)}); return {error:!!r.isError, text:r.content[0].text}`), clips = () => js('return app.ed.project.tracks.flatMap((t)=>t.clips.map((c)=>({id:c.id,track:t.name,name:c.name,at:c.at,length:c.length,speed:c.speed,gain:c.gain,ext:c.ext})))');
  let s;
  await js(`await (await app.load('media')).importFiles(await bridge.media.grant([${JSON.stringify(path.join(dir, 'talk.wav'))}])); const M=await app.load('model'),e=app.ed; const t=e.project.tracks.find((x)=>x.kind==='sound'); t.clips.push(M.newClip({id:'c50',kind:'audio',name:'Talk',media:e.project.media[0].id,at:${T},length:${4 * T},gain:0.8})); e.project.next=60; app.changed('doc')`);

  // ---------- the key ----------
  s = await js("return bridge.eleven.connect('wrong')"); ok('a wrong key is refused', /isn’t valid/.test(s.error), s);
  await js("window.__c=(await app.load('commands')).run('elevenlabs.connect')&&0; await new Promise((r)=>setTimeout(r,400))"); await js(`const i=document.querySelector('dialog.eleven input'); i.value='${KEY}'`); await press('Connect'); ok('connected in the dialog', (await until("return (await bridge.eleven.status()).connected")) === true && (await box()) === '');
  s = fs.readdirSync(path.join(dir, 'data')).filter((f) => /eleven/.test(f)).map((f) => fs.readFileSync(path.join(dir, 'data', f), 'latin1')).join(''); ok('the key is on disk only encrypted', s.length > 20 && !s.includes(KEY)); ok('the page can’t get it back', !JSON.stringify(await js('return [await bridge.eleven.status(true), await bridge.credits.get()]')).includes(KEY));

  // ---------- an agent, with no caps: asked every time ----------
  const door = { sounds: [{ text: 'a door slams', at: '6s', seconds: 2 }] }; let q; [s, q] = await Promise.all([tool('generate_sound', door), answer(false, [], 'one.png')]); ok('no caps: the user is asked, and no is no', s.error && /said no/.test(s.text) && boxes.length === 1 && /Make this sound\?/.test(q.text) && /About 80 credits/.test(q.text) && !asked.length, [s, boxes]); ok('Cancel has the focus, and it looks like the app’s dialogs', q.focus === 'no' && q.back === await js("const d=document.createElement('dialog'); document.body.append(d); const c=getComputedStyle(d).backgroundColor; d.remove(); return c"), q);
  [s] = await Promise.all([tool('generate_sound', door), answer(true)]); ok('yes: made, placed and priced', !s.error && /80 credits/.test(s.text) && !/about 80/.test(s.text), s); let c = (await clips()).at(-1); ok('it fills the time asked for', near(c.length, 2 * T, T / 20) && c.at === 6 * T, c); ok('a plan without WAV gets MP3', asked.at(-1).format.startsWith('mp3') && asked.length === 2);
  s = await tool('generate_sound', { text: 'A door slams', at: '9s', seconds: 2 }); ok('the same again costs nothing and asks nothing', !s.error && /cost nothing/.test(s.text) && asked.length === 2 && boxes.length === 2, s);
  s = await tool('run_script', { code: "return JSON.stringify(await bridge.credits.setCaps({request:null,day:1e6,month:null}))" }); ok('an agent can’t change the caps', /Only the user/.test(s.text), s);
  s = await tool('extensions', { action: 'disable', id: 'credit-cap' }); ok('or turn Credit Cap off', s.error && /user/.test(s.text), s);
  s = await js("return bridge.eleven.send('made-up')"); ok('nothing is sent without a ticket', /wasn’t agreed/.test(s.error));

  // ---------- the caps, set by hand ----------
  await js("(await app.load('commands')).run('credits.cap'); await new Promise((r)=>setTimeout(r,500))");
  const cap = async (i, v) => { await js(`const x=document.querySelectorAll('.cc-row input')[${i}]; x.scrollIntoView()`); const at = await js(`const r=document.querySelectorAll('.cc-row input')[${i}].getBoundingClientRect(); return [r.left+20,r.top+r.height/2]`); await click(...at); await js(`document.querySelectorAll('.cc-row input')[${i}].select()`); await cdp('Input.insertText', { text: String(v) }); for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await wait(300); };
  await cap(1, 200); s = await js('return bridge.credits.get()'); ok('the user can', s.caps.day === 200 && s.spent.day === 80, s); ok('the panel says what is left', /80 spent, 120 left/.test(await js("return document.querySelector('[data-panel=\"credit-cap\"]').innerText")));
  await wait(5200); s = await tool('generate_sound', { sounds: [{ text: 'glass breaks', at: '12s', seconds: 2 }] }); ok('within a cap an agent isn’t held up, and is told it is close', !s.error && /Close to/.test(s.text) && boxes.length === 2, s);
  [s, q] = await Promise.all([tool('generate_sound', { text: 'thunder', at: '14s', seconds: 2 }), answer(false)]); ok('over it, it stops and the user is asked', s.error && boxes.length === 3 && /goes over your credit cap/.test(q.text) && /160 of 200/.test(q.text), [s, q]);

  // ---------- by hand ----------
  await js("(await app.load('dock')).showPanel('credit-cap')"); await js("app.setTime(0); (await app.load('editor')).select(['c50']); window.__v=(await app.load('commands')).run('voice.change')&&0; await new Promise((r)=>setTimeout(r,900))");
  s = await box(); ok('Change Voice lists the voices and the price', /Ada/.test(await js("return document.querySelector('dialog.eleven select').innerText")) && /about 67 credits/.test(s), s);
  await hit('dialog.eleven .buttons button', 'Change Voice'); await wait(500); s = await box(); ok('over the cap, the user is asked in the window', /over your credit cap/.test(s) && !asked.some((a) => /voice/.test(a.path)), s); await hit('dialog.message .buttons button', 'Go Ahead');
  await until("return app.ed.project.tracks.some((t)=>t.name==='Voice'&&t.clips.length)"); s = await clips(); const was = s.find((x) => x.id === 'c50'); c = s.find((x) => x.track === 'Voice');
  ok('the original is kept, silent', was.gain === 0 && was.length === 4 * T); ok('the new voice has its own track, level and place', c && c.gain === 0.8 && c.at === T && c.name === 'Talk (Ada)', c); ok('a little long, it is run a touch faster to end together', near(c.speed, 4.06 / 4, 0.002) && near(c.length, 4 * T, T / 50), c);
  const v = asked.at(-1); ok('what was sent is that clip, as WAV', v.path === '/v1/voice-changer/v1' && v.body.includes('RIFF') && near(v.body.length, 4 * 96000, 2000), v.body.length);
  await js("await app.run('edit.undo')"); s = await clips(); ok('one undo', s.find((x) => x.id === 'c50').gain === 0.8 && !s.some((x) => x.ext.voice), s); await js("await app.run('edit.redo')");
  const many = asked.length; await js("const V=await import('/ext/change-voice/index.js'),M=await app.load('model'); await V.changeVoice(M.findClip(app.ed.project,'c50').clip,{id:'v1',name:'Ada'})"); ok('the same voice again costs nothing', asked.length === many); ok('and replaces the first', (await clips()).filter((x) => x.ext.voice).length === 1);
  await js("(await app.load('editor')).select([app.ed.project.tracks.flatMap((t)=>t.clips).find((c)=>c.ext.voice).id]); await app.run('voice.original')"); s = await clips(); ok('Original Voice puts it back', s.find((x) => x.id === 'c50').gain === 0.8 && !s.some((x) => x.ext.voice || x.ext.voiceWas), s);

  // ---------- the drag, and a failure ----------
  await cap(1, ''); await js("(await app.load('dock')).closePanel?.('credit-cap'); (await app.load('toolbar')).chooseTool('sound-effect'); await new Promise((r)=>setTimeout(r,300))");
  const g = await js(`const X=await import('/ext/timeline/index.js'),c=X.hold().getBoundingClientRect(),row=X.rows().find((r)=>r.track.kind==='sound'); return {a:c.left+X.xOf(0),b:c.left+X.xOf(${T}),y:c.top+row.y+12}`), X = (t) => g.a + (g.b - g.a) * t;
  await mouse('mousePressed', X(6.02), g.y); for (const t of [6.5, 7, 7.5]) await mouse('mouseMoved', X(t), g.y); await mouse('mouseReleased', X(7.5), g.y); await until("return !!document.querySelector('dialog.eleven textarea')"); await wait(300);
  s = await js("return [...document.querySelectorAll('dialog.eleven input')].slice(0,3).map((i)=>i.value)"); ok('dragging sets the length', near(Number(s[0]), 1.5, 0.15), s); ok('sounds made before are there to use again', /a door slams/.test(await box()));
  fail = 503; const at = asked.length; await js("const t=document.querySelector('dialog.eleven textarea'); t.value='a small bell'; t.dispatchEvent(new Event('input'))"); await hit('dialog.eleven .buttons button', 'Generate'); await until("return /Too busy/.test(document.querySelector('dialog.eleven').innerText)"); ok('a failure is said, and isn’t tried again', asked.length === at + 1, asked.length - at); fail = 0;
  header = false; const before = (await js('return bridge.credits.get()')).spent.day; await hit('dialog.eleven .buttons button', 'Generate'); await until("return /spent\\./.test(document.querySelector('dialog.eleven').innerText)"); s = (await js('return bridge.credits.get()')).spent.day - before; ok('with no price in the answer, the balance gives it', near(s, 60, 8), s); ok('no caps: the user’s own press isn’t asked about', boxes.length === 3, boxes.length);
  await hit('dialog.eleven .buttons button', 'Add to Timeline'); await wait(600); c = (await clips()).find((x) => x.name === 'a small bell'); ok('it goes where it was dragged', c && near(c.at, 6.02 * T, T / 5), c); ok('the sounds are kept in a folder', fs.existsSync(path.join(dir, 'a small bell.mp3')));

  // ---------- many at once: one question ----------
  await wait(5200); header = true; const sent = asked.length, had = (await clips()).length, many4 = { sounds: [{ text: 'footsteps on gravel', at: '20s', seconds: 2 }, { text: 'an owl hoots', at: '23s', seconds: 1 }, { text: 'Footsteps on gravel', at: '26s', seconds: 2 }, { text: 'a car passes', at: '29s', seconds: 3 }, { text: 'a door slams', at: '33s', seconds: 2 }] };
  [s, q] = await Promise.all([tool('generate_sound', many4), answer(true, [1], 'many.png')]);
  ok('one list for all of them, without what is made already or twice over', boxes.length === 4 && q.rows === 3 && /Make 3 sounds\?/.test(q.text), q); ok('leaving one out changes the price and the button', /About 200 credits/.test(q.text) && /Go Ahead with 2/.test(q.text), q.text);
  const now = await clips(); ok('only what was agreed to is made, each in its place', asked.slice(sent).filter((x) => x.format.startsWith('mp3')).length === 2 && now.length === had + 4 && [20, 26, 29, 33].every((x) => now.some((k) => k.at === x * T)) && !now.some((k) => k.name === 'an owl hoots'), [asked.length - sent, now.slice(had)]);
  ok('the agent hears what was left out and the whole cost', !s.error && /2: the user left this out/.test(s.text) && /200 credits/.test(s.text), s.text);
  fail = 503; const bad = asked.length; [s] = await Promise.all([tool('generate_sound', { sounds: [{ text: 'rain', at: '40s', seconds: 1 }, { text: 'wind', at: '42s', seconds: 1 }] }), answer(true)]); ok('one that fails stops the rest', s.error && /Too busy/.test(s.text) && asked.length === bad + 1, s); fail = 0;
  s = await tool('change_voice', { clips: ['c50'], voice: 'v1', stability: 0.5, similarity: 0.75 }); ok('a voice made before isn’t asked about', !s.error, s);
  s = await js("return (await app.load('menus')).menuTree().find((m)=>/xtensions/.test(m.label)).submenu.find((m)=>/ElevenLabs/.test(m.label)).submenu.map((m)=>m.label)"); ok('they are in Extensions', s.length === 5, s);
}, /503|401|403/).finally(() => server.close());
