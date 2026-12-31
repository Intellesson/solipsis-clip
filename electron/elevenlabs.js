// ElevenLabs, for changing a voice (speech to speech) and making sound effects.
// It does no text to speech. The key lives
// only here, encrypted with safeStorage; the page and agents never see it.
//
// Nothing is sent without a ticket (begin()), which is good for one request:
// here the price is worked out, the caps (credits.js) are looked at and the user
// is asked. A request is taken as the user's own only if they really pressed
// something in the window just before and no agent is at work; any other must
// fit within caps the user has set, or be allowed in a window of ours
// (spend-box.js), which nothing in the page can press.

const { app, net, safeStorage, shell } = require('electron');
const crypto = require('crypto'), fs = require('fs/promises'), path = require('path');
const credits = require('./credits'), { askToSpend } = require('./spend-box');

const SITE = 'https://api.elevenlabs.io', RATE = 48000, LONGEST = { voice: 300, sound: 30 };
const PRICE = { voice: 1000 / 60, sound: 40 };   // credits a second, until a real one is known
const WHAT = { voice: 'Change the voice', sound: 'Make the sound' };
const PRESSED = 5000, HOLDS = 15 * 60000, WAIT = 180000;

function register({ handle, win, ask, brand, capped, agentBusy, grant, mayWrite, from, soundsIn }) {
  const base = from || SITE, data = (f) => path.join(app.getPath('userData'), f), ledger = credits.store(data('credits.json'));
  const tickets = new Map(); let voices = [], pressed = 0, money = null;

  // ---------- the key ----------
  const keyFile = () => data('elevenlabs-key.bin');
  const key = async () => { try { return safeStorage.decryptString(await fs.readFile(keyFile())); } catch { return ''; } };
  const call = (at, token, o = {}) => net.fetch(base + at, { ...o, headers: { 'xi-api-key': token, ...o.headers }, signal: AbortSignal.timeout(o.wait || 20000) });
  const reason = async (r) => { const t = await r.text().catch(() => ''); let d = null; try { d = JSON.parse(t).detail; } catch { /* not JSON */ } return { status: String(d?.status || d?.code || ''), message: String(d?.message || (typeof d === 'string' ? d : '')).slice(0, 300), text: t.slice(0, 2000) }; };
  const NEEDS = { voice: 'Speech to Speech', sound: 'Sound Effects', voices: 'Voices' };
  function plain(status, why, kind) {
    if (why.status === 'invalid_api_key') return 'ElevenLabs says this key isn’t valid.';
    if (why.status === 'missing_permissions') return `Your ElevenLabs key isn’t allowed to use ${NEEDS[kind] || 'this'}. Turn it on for the key on elevenlabs.io, under API Keys.`;
    if (why.status === 'quota_exceeded') return 'Your ElevenLabs account hasn’t enough credits for this.';
    return `ElevenLabs refused: ${why.message || `it answered ${status}`}`;
  }
  async function account(token) {
    let r; try { r = await call('/v1/user/subscription', token); } catch { return { error: 'ElevenLabs couldn’t be reached.' }; }
    if (r.ok) { const v = await r.json().catch(() => ({})); return { connected: true, used: Number(v.character_count) || 0, limit: Number(v.character_limit) || 0, tier: String(v.tier || '') }; }
    const why = await reason(r); return why.status === 'missing_permissions' ? { connected: true } : { error: plain(r.status, why) };
  }
  const known = async () => ({ ...(await status()), ...(await key() && await account(await key())) });
  const status = async () => ({ connected: !!(await key()) });
  async function connect(token) {
    token = String(token || '').trim(); if (!token) return { error: 'No key was given.' };
    if (!safeStorage.isEncryptionAvailable()) return { error: 'This computer can’t encrypt the key, so it wasn’t saved.' };
    const a = await account(token); if (a.error) return a;
    await fs.writeFile(keyFile(), safeStorage.encryptString(token)); voices = []; return a;
  }

  // ---------- whose request it is ----------
  const watched = new WeakSet();
  const watch = () => { const w = win(); if (!w || watched.has(w.webContents)) return; watched.add(w.webContents); w.webContents.on('input-event', (_e, i) => { if (/^(mouseDown|rawKeyDown|keyDown)$/.test(i.type)) pressed = Date.now(); }); };
  app.on('browser-window-created', () => setImmediate(watch)); watch();
  const own = () => Date.now() - pressed < PRESSED && !agentBusy();

  // ---------- what was made ----------
  // Kept by what was asked for, so the same is never paid for twice.
  const madeFile = () => data('made-sounds.json');
  const made = async () => { try { const v = JSON.parse(await fs.readFile(madeFile(), 'utf8')); return Array.isArray(v) ? v.filter((m) => m && typeof m.file === 'string') : []; } catch { return []; } };
  const there = async (m) => !!(await fs.stat(m.file).catch(() => null))?.isFile();
  async function remember(m) { const all = [m, ...await made()].slice(0, 1000), part = `${madeFile()}.${process.pid}.part`; await fs.writeFile(part, JSON.stringify(all)); await fs.rename(part, madeFile()); }
  async function keep(bytes, name, project) {
    const ext = bytes.toString('latin1', 0, 4) === 'RIFF' ? 'wav' : bytes.toString('latin1', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) ? 'mp3' : null;
    if (!ext) throw new Error('What ElevenLabs sent back isn’t a sound.');
    const dir = soundsIn || (mayWrite(project) ? path.join(path.dirname(project), 'Generated Sounds') : path.join(app.getPath('documents'), brand.name, 'Generated Sounds'));
    await fs.mkdir(dir, { recursive: true });
    const stem = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).replace(/[. ]+$/, '') || 'Sound';
    for (let i = 1; ; i++) { const file = path.join(dir, `${stem}${i > 1 ? ` ${i}` : ''}.${ext}`); try { await fs.writeFile(file, bytes, { flag: 'wx' }); return file; } catch (err) { if (err.code !== 'EEXIST' || i > 5000) throw err; } }
  }

  // ---------- asking to spend ----------
  const guess = (kind, seconds) => Math.max(1, Math.ceil(ledger.rate(kind, PRICE[kind]) * seconds));
  const held = () => [...tickets.values()].reduce((s, t) => s + t.credits, 0);
  const so = () => { const t = ledger.totals(), h = held(); return { day: t.day + h, month: t.month + h }; };
  // spec: { kind: 'voice' | 'sound', seconds, label, voice, settings, text, influence, loop, same, again, project }.
  // same: what makes two requests alike. -> { made } | { ticket, credits, near } | { cancelled } | { error }
  async function look(v) {
    const kind = v?.kind, seconds = Number(v?.seconds); if (!PRICE[kind] || !(seconds > 0)) return { error: 'That isn’t something to ask ElevenLabs for.' };
    if (!(await key())) return { error: 'ElevenLabs isn’t connected.', connect: true };
    if (seconds > LONGEST[kind] + 0.5) return { error: kind === 'voice' ? 'ElevenLabs takes 5 minutes at most at a time. Split the clip first.' : 'A sound effect is 30 seconds at most.' };
    const text = String(v.text || '').trim().slice(0, 1000), voice = String(v.voice || ''), spec = { kind, seconds, text, voice, label: String(v.label || text).slice(0, 80), project: typeof v.project === 'string' ? v.project : '' };
    if (kind === 'sound') { if (!text) return { error: 'Describe the sound first.' }; spec.seconds = Math.min(30, Math.max(0.5, seconds)); spec.influence = Math.min(1, Math.max(0, Number.isFinite(v.influence) ? v.influence : 0.3)); spec.loop = v.loop === true; } else { if (!/^[A-Za-z0-9_-]{1,64}$/.test(voice)) return { error: 'Choose a voice first.' }; spec.settings = { stability: Math.min(1, Math.max(0, Number(v.settings?.stability ?? 0.5))), similarity_boost: Math.min(1, Math.max(0, Number(v.settings?.similarity ?? 0.75))) }; }
    spec.id = crypto.createHash('sha256').update(JSON.stringify([kind, Math.round(spec.seconds * 100), text.toLowerCase(), voice, spec.influence, spec.loop, spec.settings, String(v.same || '')])).digest('hex');
    if (v.again !== true) for (const m of await made()) if (m.id === spec.id && await there(m)) return { made: await grant(m.file) };

    return { spec, cost: guess(kind, spec.seconds) };
  }
  const NONE = { request: null, day: null, month: null };
  // What a list of costs would do to the caps: the dearest by itself, then all together.
  const judged = (caps, costs) => { const a = credits.judge({ ...NONE, request: caps.request }, so(), Math.max(0, ...costs)), b = credits.judge({ ...caps, request: null }, so(), costs.reduce((x, y) => x + y, 0)); return { over: [...a.over, ...b.over], near: [...a.near, ...b.near] }; };
  const voiceName = (id) => voices.find((v) => v.id === id)?.name || '';
  function listed(l) {
    const n = l.length, sounds = l.filter((x) => x.spec.kind === 'sound').length, one = n === 1, sum = (p) => p.reduce((s, i) => s + l[i].cost, 0), { caps } = ledger.read(), on = capped();
    return {
      title: sounds === n ? (one ? 'Make this sound?' : `Make ${n} sounds?`) : sounds ? 'Spend these credits?' : one ? 'Change this voice?' : `Change ${n} voices?`,
      items: l.map(({ spec, cost }) => ({ text: spec.kind === 'sound' ? spec.text : `${spec.label}${voiceName(spec.voice) ? `, as ${voiceName(spec.voice)}` : ''}`, note: `${Number(spec.seconds.toFixed(1))} s`, cost: `${credits.say(cost)} credits` })),
      ok: (p) => (p.length < 2 ? 'Go Ahead' : `Go Ahead with ${p.length}`),
      about: (p) => { const over = on ? judged(caps, p.map((i) => l[i].cost)).over : []; return { total: `About ${credits.say(sum(p))} credits`, over: over.length ? `This goes over your credit cap.\n${over.join('\n')}` : '' }; },
    };
  }
  // A list is asked about in one question, where any can be left out. -> an
  // answer for each: as begin()'s, or { same } for one alike further up the list.
  async function beginAll(list) {
    list = (Array.isArray(list) ? list : []).slice(0, 60); const out = [], want = [], mine = own();
    for (const [i, v] of list.entries()) {
      const r = await look(v), twin = r.spec && v.again !== true ? want.find((x) => x.spec.id === r.spec.id) : null;
      if (twin) out[i] = { same: twin.i }; else if (r.spec) want.push({ ...r, i }); else out[i] = r;
    }
    for (const [id, t] of tickets) if (!t.sent && Date.now() - t.at > HOLDS) tickets.delete(id);
    if (!want.length) return out;
    const on = capped(), { caps } = ledger.read(), all = want.map((w) => w.cost), over = on ? judged(caps, all).over : []; let yes = want;
    if (mine) {
      const total = credits.say(all.reduce((a, b) => a + b, 0)), what = want.length > 1 ? `Go ahead with ${want.length}` : `${WHAT[want[0].spec.kind]}${want[0].spec.label ? ` “${want[0].spec.label}”` : ''}`;
      if (over.length && (await ask({ message: `${what} for about ${total} credits?`, detail: `This goes over your credit cap.\n${over.join('\n')}`, buttons: ['Go Ahead', 'Cancel'], defaultId: 1, cancelId: 1 })) !== 0) yes = [];
    } else if (over.length || !on || !credits.anyCap(caps)) { const picked = await askToSpend(win(), listed(want)); yes = want.filter((_w, n) => picked.includes(n)); }
    const near = on ? judged(caps, yes.map((w) => w.cost)).near : [];
    for (const w of want) {
      if (!yes.includes(w)) { out[w.i] = { cancelled: true, ...(!mine && { agent: true }) }; continue; }
      const ticket = crypto.randomUUID(); tickets.set(ticket, { ...w.spec, at: Date.now(), credits: w.cost, near }); out[w.i] = { ticket, credits: w.cost, near };
    }
    return out;
  }
  const begin = async (v) => (await beginAll([v]))[0];

  // ---------- the requests ----------
  const wav = (pcm) => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]); };
  const post = {
    voice: (token, t, format, model, sound) => { const f = new FormData(); f.append('audio', new Blob([sound], { type: 'audio/wav' }), 'voice.wav'); f.append('model_id', model); f.append('voice_settings', JSON.stringify(t.settings)); return call(`/v1/voice-changer/${t.voice}?output_format=${format}`, token, { method: 'POST', body: f, wait: WAIT }); },
    sound: (token, t, format, model) => call(`/v1/sound-generation?output_format=${format}`, token, { method: 'POST', wait: WAIT, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: t.text, model_id: model, duration_seconds: Math.round(t.seconds * 100) / 100, prompt_influence: t.influence, ...(t.loop && { loop: true }) }) }),
  };
  const MODELS = { voice: ['eleven_voice_changer_v2', 'eleven_multilingual_sts_v2'], sound: ['eleven_text_to_sound_v3', 'eleven_text_to_sound_v2'] };
  // One request. A refusal costs nothing, so one over the format or the model is
  // asked for in the other; nothing that may have been paid for is sent again.
  async function send(ticket, pcm) {
    const t = tickets.get(ticket); if (!t || t.sent) return { error: 'That wasn’t agreed to, or has been used.' };
    if (t.kind === 'voice') { pcm = Buffer.from(pcm || []); if (!pcm.length || pcm.length / 2 / RATE > t.seconds + 0.5) { tickets.delete(ticket); return { error: 'That isn’t the sound that was agreed to.' }; } }
    t.sent = true; const token = await key(), before = await account(token), sound = t.kind === 'voice' && wav(pcm); let format = 'wav_48000', model = 0, went = false;
    const settle = async (r) => {
      let real = Number(r?.headers.get('character-cost')) || 0;
      if (!real && Number.isFinite(before.used)) { const after = await account(token); real = after.used - before.used; }
      real = real > 0 && real < t.credits * 50 ? Math.round(real) : 0;
      const cost = real || t.credits; ledger.add({ kind: t.kind, credits: cost, guess: t.credits, seconds: t.seconds, real: !!real }); return { cost, real: !!real };
    };
    try {
      for (let i = 0; i < 3; i++) {
        went = true; const r = await post[t.kind](token, t, format, MODELS[t.kind][model], sound);
        if (r.ok) {
          went = false; const paid = await settle(r), bytes = Buffer.from(await r.arrayBuffer()), file = await keep(bytes, t.kind === 'voice' ? `${t.label} voice` : t.text, t.project);
          await remember({ id: t.id, kind: t.kind, text: t.text || t.label, voice: t.voice, seconds: t.seconds, file, at: Date.now() });
          return { made: await grant(file), credits: paid.cost, guess: t.credits, real: paid.real, near: t.near };
        }
        went = r.status >= 500; const why = await reason(r);
        if (went) { await settle(r); went = false; return { error: plain(r.status, why, t.kind) }; }
        if (why.status !== 'quota_exceeded' && why.status !== 'missing_permissions' && /output.?format|wav_|pcm/i.test(why.text) && format !== 'mp3_44100_128') { format = 'mp3_44100_128'; continue; }
        if (/model/i.test(why.text) && !model) { model = 1; continue; }
        return { error: plain(r.status, why, t.kind) };
      }
      return { error: 'ElevenLabs refused.' };
    } catch (err) {
      // It may have been made and paid for though the answer never came.
      if (went) await settle(null);
      return { error: /timeout|abort/i.test(`${err.name} ${err.message}`) ? 'ElevenLabs took too long to answer. It may still have charged for it.' : `The sound didn’t arrive: ${err.message}` };
    } finally { tickets.delete(ticket); win()?.webContents.send('eleven:spent'); }
  }

  handle('eleven:status', (full) => (full ? known() : status()));
  handle('eleven:connect', connect);
  handle('eleven:disconnect', async () => { await fs.rm(keyFile(), { force: true }); voices = []; return status(); });
  handle('eleven:keys-page', () => shell.openExternal('https://elevenlabs.io/app/settings/api-keys'));
  handle('eleven:voices', async (fresh) => {
    const token = await key(); if (!token) return { error: 'ElevenLabs isn’t connected.', connect: true };
    if (!voices.length || fresh) { let r; try { r = await call('/v1/voices', token); } catch { return { error: 'ElevenLabs couldn’t be reached.' }; } if (!r.ok) return { error: plain(r.status, await reason(r), 'voices') }; voices = ((await r.json().catch(() => ({}))).voices || []).filter((v) => typeof v?.voice_id === 'string').map((v) => ({ id: v.voice_id, name: String(v.name || 'Voice'), category: String(v.category || ''), about: Object.values(v.labels || {}).filter((x) => typeof x === 'string').join(', ').slice(0, 120), sample: String(v.preview_url || '') })); }
    return { voices: voices.map(({ sample, ...v }) => ({ ...v, sample: !!sample })) };
  });
  // A voice's own sample, which is free.
  handle('eleven:sample', async (id) => {
    const at = voices.find((v) => v.id === id)?.sample || '', ours = () => { const u = new URL(at); return u.origin === new URL(base).origin || (u.protocol === 'https:' && /(^|\.)(elevenlabs\.io|googleapis\.com)$/.test(u.hostname)); };
    try { if (!at || !ours()) return null; const r = await net.fetch(at, { signal: AbortSignal.timeout(20000) }), b = r.ok ? new Uint8Array(await r.arrayBuffer()) : null; return b && b.length < 8e6 ? b : null; } catch { return null; }
  });
  handle('eleven:guess', (kind, seconds) => (PRICE[kind] && seconds > 0 ? guess(kind, seconds) : 0));
  handle('eleven:begin', begin);
  handle('eleven:begin-all', beginAll);
  handle('eleven:send', send);
  handle('eleven:drop', (ticket) => { if (!tickets.get(ticket)?.sent) tickets.delete(ticket); });
  handle('eleven:made', async (kind) => { const out = []; for (const m of await made()) if (m.kind === kind && await there(m)) { out.push({ ...m, media: await grant(m.file) }); if (out.length >= 60) break; } return out; });
  handle('credits:get', () => { const { caps } = ledger.read(); return { caps, spent: ledger.totals() }; });
  handle('credits:set-caps', (caps) => (own() ? { caps: ledger.setCaps(caps) } : { error: 'Only the user can change the caps, in Credit Cap.' }));
}
module.exports = { register };
