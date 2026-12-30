// What a wrong caption was probably meant to say (likely.js), on this computer:
// DistilBERT (Apache 2.0) run by ONNX Runtime (MIT) in a thread of its own. The
// model (67 MB) is likely/ in the user data folder, downloaded only when the user
// asks; or native/likely/ when run from source. Nothing is sent anywhere.
const { app, ipcMain } = require('electron');
const { Worker } = require('worker_threads');
const fs = require('fs'), path = require('path');

const FILE = 'model_int8.onnx', MODEL = { size: 67462808, algorithm: 'sha256', hash: 'e99a895d751f63e33786ba17216ae813be48a1ddd35fce19fb11adb6830e5757', url: 'https://huggingface.co/Xenova/distilbert-base-uncased/resolve/5d73105e39e322b779ff7a8fcd11530fa579165b/onnx/model_int8.onnx' };
const own = () => path.join(app.getPath('userData'), 'likely', FILE), IDLE = 60000;
const model = () => [own(), path.join(__dirname, '..', 'native', 'likely', FILE)].find((p) => { try { return fs.statSync(p).size === MODEL.size; } catch { return false; } }) || null;
const getting = require('./fetch-model')(MODEL, own, 'The language model');
const engine = () => path.join(__dirname, '..', 'node_modules', 'onnxruntime-web', 'dist').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');

let worker = null, n = 0, rest = null; const waiting = new Map();
function away() { clearTimeout(rest); const w = worker; worker = null; for (const done of waiting.values()) done({ error: 'It stopped.' }); waiting.clear(); w?.terminate(); }
function up() {
  if (worker) return worker;
  const w = worker = new Worker(path.join(__dirname, 'likely-worker.js'), { workerData: { engine: engine(), vocab: path.join(__dirname, 'likely-vocab.txt'), model: model() } });
  w.on('message', (m) => { waiting.get(m.id)?.(m); waiting.delete(m.id); });
  w.on('error', (e) => { console.error('Suggestions stopped:', e); if (worker === w) away(); });
  return w;
}
// lines: up to a few in a row; at: which of them is asked about. -> { found: [{ at, word, better: [[word, how much better]] }] }
async function ask({ lines, at } = {}) {
  if (!Array.isArray(lines) || lines.length > 9 || !lines.every((l) => typeof l === 'string' && l.length < 2000) || !lines[at]) return { found: [] };
  if (!model()) return { error: 'The language model isn’t here.' };
  clearTimeout(rest);
  const r = await new Promise((done) => { const id = ++n; waiting.set(id, done); up().postMessage({ id, lines, at }); });
  if (!waiting.size) { clearTimeout(rest); rest = setTimeout(away, IDLE); }   // its memory back
  return { found: r.found || [], error: r.error };
}
module.exports = {
  register(ours) {
    const handle = (name, fn) => ipcMain.handle(name, (e, ...a) => (ours(e) ? fn(e, ...a) : null));
    handle('likely:state', () => ({ model: !!model(), size: MODEL.size }));
    handle('likely:ask', (_e, q) => ask(q));
    handle('likely:download', (e) => getting.fetch((v) => { if (!e.sender.isDestroyed()) e.sender.send('likely:progress', v); }));
    handle('likely:stop', () => getting.stop());
    app.on('will-quit', away);
  },
};
