// Credit Cap: the most to spend per request, per day and per month. The caps and
// what was spent are kept, and held to, in the main process (electron/credits.js).

import { el } from '/js/controls.js';
import { isOpen, showPanel } from '/js/dock.js';
import { notify } from '/js/dialog.js';

const CAPS = [['request', 'Per Request', 'The most one request may cost'], ['day', 'Per Day', 'Midnight to midnight'], ['month', 'Per Month', 'From the 1st of the month']];
const say = (n) => Math.round(n).toLocaleString('en-GB');

export function activate(api) {
  api.css('credit-cap.css');
  let rows = null; const { credits, eleven } = window.bridge;
  async function draw() {
    if (!rows || !isOpen('credit-cap')) return; const { caps, spent } = await credits.get();
    for (const [k, r] of rows) {
      if (document.activeElement !== r.input) r.input.value = caps[k] ?? '';
      if (!r.bar) continue; const cap = caps[k], part = cap === null ? 0 : cap ? Math.min(1, spent[k] / cap) : 1;
      r.said.textContent = cap === null ? `${say(spent[k])} spent` : `${say(spent[k])} spent, ${say(Math.max(0, cap - spent[k]))} left`; r.bar.hidden = cap === null; r.bar.firstChild.style.width = `${part * 100}%`; r.bar.classList.toggle('near', part >= 0.8);
    }
  }
  api.panels.add({
    id: 'credit-cap', name: 'Credit Cap', icon: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v8M14.2 10.6c-.5-.7-1.3-1-2.2-1-1.3 0-2.2.7-2.2 1.7 0 2.4 4.5 1.1 4.5 3.5 0 1-1 1.7-2.3 1.7-1 0-1.8-.4-2.3-1.1"/><path d="M4 3.5h16"/>',
    mount(b) {
      rows = new Map(CAPS.map(([k, label, tip]) => {
        const l = el('label', 'cc-row', label), input = el('input'); input.type = 'number'; input.min = 0; input.step = 100; input.placeholder = 'No cap'; input.title = `${tip}, in credits. Blank for no cap`; l.append(input); b.append(l);
        const r = { input }; if (k !== 'request') { r.said = el('div', 'cc-said'); r.bar = el('div', 'cc-bar'); r.bar.append(el('i')); b.append(r.said, r.bar); }
        input.addEventListener('change', async () => { const { caps } = await credits.get(), v = input.value.trim(); caps[k] = v === '' ? null : Math.max(0, Number(v)); const done = await credits.setCaps(caps); if (done.error) notify(done.error); input.blur(); draw(); });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); }); return [k, r];
      }));
      draw();
    },
    render: draw,
  });
  api.onDispose(eleven.onSpent(draw));
  api.commands.add('credits.cap', () => showPanel('credit-cap'), { label: 'Credit Cap' });
  api.menus.add({ path: 'E&xtensions/&ElevenLabs', label: 'Credit C&ap…', command: 'credits.cap' });
  api.agent.tool({
    name: 'credits', kind: 'read', description: 'The user\'s caps on paid requests (per request, per day, per month) and what has been spent. Only the user changes them.', input_schema: { type: 'object', properties: {} },
    async run() { const { caps, spent } = await credits.get(); return CAPS.map(([k, label]) => `${label}: ${caps[k] === null ? 'no cap' : `cap ${say(caps[k])}`}${k === 'request' ? '' : `, ${say(spent[k])} spent${caps[k] === null ? '' : `, ${say(Math.max(0, caps[k] - spent[k]))} left`}`}`).join('\n') + (Object.values(caps).every((v) => v === null) ? '\nWith no caps set, the user is asked about every request you make.' : ''); },
  });
}
