// Exports made in the background, in the export window (electron/exporter.js),
// which has a process of its own. DO is how each kind is made, there or, if that
// window can't start, here. Each is given the project as it was, so what is done
// to it meanwhile changes nothing.

import { exportMp4, exportWav, exportPictures } from './export.js';
import { working } from './loading.js';

const files = () => window.bridge.exporting;
// kind -> (what, job) => { ok, path }.
export const DO = {
  mp4: async ({ token, ...o }, job) => ({ ok: await exportMp4({ ...o, write: (at, bytes) => files().write(token, at, bytes) }, job) }),
  wav: async ({ token, ...o }, job) => ({ ok: await exportWav({ ...o, write: (at, bytes) => files().write(token, at, bytes) }, job) }),
  pictures: async ({ token, ...o }, job) => ({ ok: await exportPictures({ ...o, file: (name, bytes) => files().file(token, name, bytes) }, job) }),
  media: async (o, job) => (await import('/ext/export-queue/run.js')).encode(o, job),
};

const heard = new Map();   // id -> progress(v, text)
window.bridge?.exporter?.onProgress?.((id, v, text) => heard.get(id)?.(v, text));

// job: { progress(v, text), cancelled() }. Resolves { ok, path }.
export async function away(kind, what, job) {
  const there = window.bridge?.exporter;
  if (!there) return DO[kind](what, job);
  const id = crypto.randomUUID(), look = setInterval(() => { if (job.cancelled()) there.stop(id); }, 200);
  heard.set(id, (v, text) => job.progress(v, text));
  try {
    const r = await there.run(id, kind, what);
    if (!r.absent) return r;
    console.warn(`${r.absent} Exporting here instead.`);
  } catch (err) { throw new Error(err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); } finally { clearInterval(look); heard.delete(id); }
  return DO[kind](what, job);
}

// "1:05": how long, from milliseconds.
export const lasted = (ms) => { const s = Math.round(ms / 1000), m = Math.floor(s / 60), two = (n) => String(n).padStart(2, '0'); return m >= 60 ? `${Math.floor(m / 60)}:${two(m % 60)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };
// How long something has taken and has to go. v: how far it has got, 0 to 1.
export function times(from, v, now = performance.now()) {
  const took = now - from;
  return `${lasted(took)} so far${v > 0.02 && v < 1 && took > 1500 ? `, about ${lasted((took / v) * (1 - v))} left` : ''}`;
}
export const timed = (job, from = performance.now()) => ({ ...job, progress: (v, text) => job.progress(v, `${text ? `${text}, ` : ''}${times(from, v)}`) });

// The queue's (app/extensions/export-queue), if it is on: queue({ name, path,
// go(job) }) resolves whether it was made.
export const exportHooks = { queue: null };

// o: { name, path, kind, what, end(ok) }, end closing the file. Resolves { ok, queued }.
// later: it waits in the queue until Start is pressed there.
export const waysToExport = () => (exportHooks.queue ? ['Export', 'Add to Queue'] : ['Export']);
export async function sendExport({ name, path, kind, what, end, later = false }) {
  const go = async (job) => { let ok = false; try { ({ ok } = await away(kind, what, job)); } finally { await end(ok); } return ok; };
  if (exportHooks.queue) return { ok: await exportHooks.queue({ name, path, go, drop: () => end(false), later }), queued: true };
  return { ok: await working('Exporting', (job) => go(timed(job))), queued: false };
}
