// Speech to words, with when each is said, on this computer: whisper.cpp's
// whisper-cli and its English model. The program is native/whisper/ when run from
// source, resources/whisper/ when installed. The model (148 MB) is whisper/ in the
// user data folder, downloaded only when the user asks and checked against its
// SHA-1; or the one beside the program. Nothing is sent anywhere.
const { app, ipcMain } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const MODEL = { file: 'ggml-base.en.bin', size: 147964211, algorithm: 'sha1', hash: '137c40403d78fd54d454da0f9bd998f78703390c', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin' };
const RATE = 16000, MOST = RATE * 2 * 3600 * 6;   // six hours
const home = () => (app.isPackaged ? path.join(process.resourcesPath, 'whisper') : path.join(__dirname, '..', 'native', 'whisper'));
const program = () => { const p = path.join(home(), process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'); return fs.existsSync(p) ? p : null; };
const ownModel = () => path.join(app.getPath('userData'), 'whisper', MODEL.file);
const model = () => [ownModel(), path.join(home(), MODEL.file)].find((p) => { try { return fs.statSync(p).size === MODEL.size; } catch { return false; } }) || null;

function header(n) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
  return h;
}
// What whisper wrote -> [[word, when it is said, its end]] in seconds. What it makes up from noise is left out.
function wordsOf(json) {
  const out = [];
  for (const s of json.transcription || []) {
    const text = String(s.text || '').trim(), t = (s.tokens || []).filter((x) => !String(x.text).startsWith('[_'));
    if (!text || !t.length) continue;
    const at = t[0].t_dtw >= 0 ? t[0].t_dtw / 100 : s.offsets.from / 1000;
    // A piece of a word, or a stop on its own, goes with the word before.
    if (out.length && !/^\s/.test(s.text) || (out.length && !/[\p{L}\p{N}]/u.test(text))) { const w = out.at(-1); w[0] += text; w[2] = s.offsets.to / 1000; continue; }
    out.push([text, at, s.offsets.to / 1000]);
  }
  const plain = []; let inside = false;
  for (const w of out) { if (/^[[(*♪]/.test(w[0])) inside = true; if (!inside) plain.push(w); if (/[\])*♪]\W*$/.test(w[0])) inside = false; }
  return plain;
}
let job = null;
async function words(bytes, progress) {
  const b = bytes instanceof Uint8Array ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null, exe = program(), m = model();
  if (!b || b.length % 2 || b.length > MOST) return { error: 'The sound could not be read.' };
  if (!exe || !m) return { error: 'Speech recognition isn’t set up.' };
  if (job) return { error: 'Speech is being recognised already.' };
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'words-')), mine = job = {};
  try {
    const file = path.join(dir, 'sound.wav');
    await fs.promises.writeFile(file, Buffer.concat([header(b.length), b]));
    const threads = String(Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))));
    const code = await new Promise((done) => {
      const p = mine.child = spawn(exe, ['-m', m, '-f', file, '-l', 'en', '-np', '-pp', '-t', threads, '-ml', '1', '-sow', '-nfa', '-dtw', 'base.en', '-ojf', '-of', path.join(dir, 'words')], { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      p.stderr.setEncoding('utf8'); p.stderr.on('data', (d) => { const got = [...d.matchAll(/progress\s*=\s*(\d+)%/g)].at(-1); if (got) progress(Number(got[1]) / 100); });
      p.on('error', () => done(-1)); p.on('exit', done);
    });
    if (mine.stopped) return { stopped: true };
    if (code) return { error: 'The speech could not be recognised.' };
    return { words: wordsOf(JSON.parse(await fs.promises.readFile(path.join(dir, 'words.json'), 'utf8'))) };
  } catch (err) { return { error: err.message }; } finally { job = null; fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
function stop() { if (job) { job.stopped = true; job.child?.kill(); } getting.stop(); }

const getting = require('./fetch-model')(MODEL, ownModel, 'The speech model');
module.exports = {
  wordsOf,
  register(ours) {
    const tell = (e) => (v) => { if (!e.sender.isDestroyed()) e.sender.send('listen:progress', v); };
    ipcMain.handle('listen:state', (e) => (ours(e) ? { program: !!program(), model: !!model(), size: MODEL.size } : null));
    ipcMain.handle('listen:words', (e, bytes) => (ours(e) ? words(bytes, tell(e)) : null));
    ipcMain.handle('listen:download', (e) => (ours(e) ? getting.fetch(tell(e)) : null));
    ipcMain.handle('listen:stop', (e) => { if (ours(e)) stop(); });
  },
};
