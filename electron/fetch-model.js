// A model downloaded once, when the user asks for it, into the user data folder:
// checked as it comes, and only put in place whole. spec: { url, size, algorithm, hash }.
const { net } = require('electron');
const crypto = require('crypto'), fs = require('fs'), path = require('path');

module.exports = (spec, where, what) => {
  let going = null;
  return {
    stop() { going?.abort(); },
    async fetch(progress) {
      if (going) return { error: 'It is being downloaded already.' };
      const to = where(), part = `${to}.${process.pid}.part`, quit = going = new AbortController(); let out = null;
      try {
        await fs.promises.mkdir(path.dirname(to), { recursive: true });
        const res = await net.fetch(spec.url, { signal: quit.signal }), hash = crypto.createHash(spec.algorithm); let n = 0;
        if (!res.ok || !res.body) throw new Error(`the server answered ${res.status}`);
        out = await fs.promises.open(part, 'w');
        for await (const v of res.body) { n += v.length; if (n > spec.size) throw new Error('it is bigger than it should be'); hash.update(v); await out.write(v); progress(n / spec.size); }
        await out.close(); out = null;
        if (n !== spec.size || hash.digest('hex') !== spec.hash) throw new Error('it isn’t the file expected');
        await fs.promises.rename(part, to);
        return { ok: true };
      } catch (err) {
        await out?.close().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {});
        return quit.signal.aborted ? { stopped: true } : { error: `${what} couldn’t be downloaded: ${err.message}.` };
      } finally { going = null; }
    },
  };
};
