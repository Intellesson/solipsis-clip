// Edit > Preferences: the questions to be asked (asking.js), the Agent Guidebook and how many steps undo keeps,
// and how large the playhead's handle is.
import { ask } from './dialog.js';
import { questions, asks, setAsks } from './asking.js';
import { agentOff } from './library-state.js';
import { undoSteps, setUndoSteps, changed } from './editor.js';
import { handleSize, setHandleSize, SMALL, LARGE } from './playhead.js';
import { FEWEST, MOST } from './undo-store.js';

export async function openPreferences() {
  const ws = window.bridge?.workspace, changes = agentOff() ? null : await ws?.changesPrefs?.();
  const list = questions(), answer = ask('Preferences', [...list.map(([id, label]) => ({ key: id, label, check: true, value: asks(id) })), ...(changes ? [{ key: 'guidebook', label: 'Agent Guidebook', check: true, value: changes.guidebook }] : []), { key: 'undo', label: 'Undo Steps', value: undoSteps(), min: FEWEST, max: MOST, step: 1 }, { key: 'playhead', label: 'Playhead Size', value: handleSize(), min: SMALL, max: LARGE, step: 1 }]);
  document.querySelector('dialog[open]')?.classList.add('ticks');
  const r = await answer; if (!r) return;
  for (const [id] of list) setAsks(id, r[id]);
  setUndoSteps(r.undo); setHandleSize(r.playhead); changed('view');
  if (changes && r.guidebook !== changes.guidebook) await ws.setChangesPrefs({ guidebook: r.guidebook });
}
