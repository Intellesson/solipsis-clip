// Edit > Preferences: the questions to be asked (asking.js) and the Agent Guidebook.
import { ask } from './dialog.js';
import { questions, asks, setAsks } from './asking.js';
import { agentOff } from './library-state.js';

export async function openPreferences() {
  const ws = window.bridge?.workspace, changes = agentOff() ? null : await ws?.changesPrefs?.();
  const list = questions(), answer = ask('Preferences', [...list.map(([id, label]) => ({ key: id, label, check: true, value: asks(id) })), ...(changes ? [{ key: 'guidebook', label: 'Agent Guidebook', check: true, value: changes.guidebook }] : [])]);
  document.querySelector('dialog[open]')?.classList.add('ticks');
  const r = await answer; if (!r) return;
  for (const [id] of list) setAsks(id, r[id]);
  if (changes && r.guidebook !== changes.guidebook) await ws.setChangesPrefs({ guidebook: r.guidebook });
}
