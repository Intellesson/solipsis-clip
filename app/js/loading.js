// The loading bar: a box over the window that names what is being done and how
// far it has got, on the taskbar button too. It shows once the work has taken a
// moment. working() runs something under it.

const shield = document.getElementById('loading'), title = shield.querySelector('.loading-title'), fill = shield.querySelector('.loading-fill');
const rest = shield.querySelector('.loading-rest'), step = shield.querySelector('.loading-step'), cancelButton = shield.querySelector('.loading-cancel');
let job = null;
export const busy = () => !!job;
const idle = new Set();
// fn() each time the work ends. Returns what stops it.
export const onIdle = (fn) => { idle.add(fn); return () => idle.delete(fn); };
export function finishStarting() { shield.hidden = true; shield.classList.remove('starting'); }

// fn({ progress(0..1, text), cancelled() }) under a bar; can: whether it can be cancelled.
export async function working(label, fn, { can = true } = {}) {
  if (job) throw new Error('Something else is still being done.');
  const mine = job = { stop: false };
  title.textContent = label; step.textContent = ''; fill.style.transform = 'scaleX(0)'; rest.classList.add('sweep');
  cancelButton.hidden = !can; shield.hidden = false;
  const timer = setTimeout(() => shield.classList.add('shown'), 200);
  document.body.classList.add('is-loading');
  try {
    return await fn({
      progress(v, text) { rest.classList.toggle('sweep', !(v >= 0)); if (v >= 0) fill.style.transform = `scaleX(${v})`; if (text !== undefined) step.textContent = text; window.bridge?.progress?.(v >= 0 ? v : -1); },
      cancelled: () => mine.stop,
    });
  } finally {
    clearTimeout(timer);
    job = null;
    shield.hidden = true; shield.classList.remove('shown');
    document.body.classList.remove('is-loading');
    window.bridge?.progress?.(-1);
    for (const fn of [...idle]) { try { fn(); } catch (err) { console.error(err); } }
  }
}
const stop = () => { if (job && !cancelButton.hidden) { job.stop = true; step.textContent = 'Stopping'; } };
export { stop as cancel };
cancelButton.addEventListener('click', stop);
window.addEventListener('keydown', (e) => { if (job && e.key === 'Escape') { e.stopPropagation(); stop(); } }, true);
