// The language model of likely.js, in a thread of its own so nothing waits for it.
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
const { Words, questions, odd, answer, sift } = require('./likely');

const AT = 4;   // words asked about at a time
const ready = (async () => {
  const ort = require(path.join(workerData.engine, 'ort.node.min.js'));
  ort.env.wasm.wasmPaths = `${pathToFileURL(workerData.engine).href}/`; ort.env.wasm.numThreads = Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));
  const words = new Words(fs.readFileSync(workerData.vocab, 'utf8').split(/\r?\n/).filter(Boolean));
  return { ort, words, model: await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(workerData.model)), { executionProviders: ['wasm'] }) };
})();
async function check({ lines, at: line }) {
  const { ort, words, model } = await ready, asked = questions(words, lines, line), out = []; if (!asked.length) return out;
  // list of ids -> (which, place) => the scores there. Shorter ones are padded.
  const run = async (list) => {
    const N = Math.max(...list.map((l) => l.length)), ids = new BigInt64Array(list.length * N), on = new BigInt64Array(list.length * N);
    list.forEach((l, b) => l.forEach((v, k) => { ids[b * N + k] = BigInt(v); on[b * N + k] = 1n; }));
    const { logits } = await model.run({ input_ids: new ort.Tensor('int64', ids, [list.length, N]), attention_mask: new ort.Tensor('int64', on, [list.length, N]) }), V = logits.dims[2];
    return (b, k) => logits.data.subarray((b * N + k) * V, (b * N + k + 1) * V);
  };
  // The line is read once as it is; only what looks odd in it is gone into.
  const known = (q) => words.ids.get(q.word.toLowerCase()), whole = asked.find((q) => known(q) !== undefined); let all = asked;
  if (whole) { const ids = whole.ids.slice(); ids[whole.mask] = known(whole); const seen = await run([ids]); all = asked.filter((q) => { const k = whole.mask + q.place - whole.place; return known(q) === undefined || ids[k] !== known(q) || odd(words, q, seen(0, k)); }); }
  for (let i = 0; i < all.length; i += AT) { const part = all.slice(i, i + AT), seen = await run(part.map((q) => q.ids)); part.forEach((q, b) => { const better = answer(words, q, seen(b, q.mask)); if (better.length) out.push({ at: q.at, word: q.word, better }); }); }
  return sift(out);
}
let turn = Promise.resolve();
parentPort.on('message', (m) => { turn = turn.then(() => check(m)).then((found) => parentPort.postMessage({ id: m.id, found }), (e) => parentPort.postMessage({ id: m.id, error: e.message })); });
