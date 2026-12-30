// pageyield.js - giving the page a turn without a timer. Chromium throttles
// timers in a hidden page, so a long loop yielding with setTimeout(0) crawls
// while minimised; a MessageChannel message is a task but not a timer.

let channel = null;
let waiters = [];

/** Resolve on the next task, throttled by nothing. */
export function yieldToPage() {
  if (typeof MessageChannel === 'undefined') {
    // Nothing better available; the throttled fallback is still a yield.
    return new Promise((r) => setTimeout(r, 0));
  }
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => {
      const batch = waiters;
      waiters = [];
      for (const r of batch) r();
    };
    // Not unref'd: in Node that lets the process exit mid-await.
  }
  return new Promise((r) => {
    waiters.push(r);
    channel.port2.postMessage(0);
  });
}

// Wait until an encoder's queue is down to `limit`, woken by its `dequeue`
// event. The timer is only a safety net for a faulted encoder that never
// dequeues again; the caller checks its error on waking.
export const SAFETY_MS = 250;

export async function drainEncoder(encoder, limit = 8) {
  while (encoder.encodeQueueSize > limit) {
    if (typeof encoder.addEventListener === 'function') {
      await new Promise((r) => {
        const timer = setTimeout(done, SAFETY_MS);
        function done() {
          clearTimeout(timer);
          encoder.removeEventListener('dequeue', done);
          r();
        }
        encoder.addEventListener('dequeue', done);
      });
    } else {
      // No events on this encoder (an older engine): the old poll, throttled.
      await new Promise((r) => setTimeout(r, 1));
    }
  }
}
