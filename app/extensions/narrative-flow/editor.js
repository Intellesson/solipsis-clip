// The NarrativeFlow editor: a chapter's words, animated to its own voice.
// frame.js opens this page over the app. Its parts are in flow/page/.

import { host } from './host.js';
import { startAssetPanel } from './flow/page/asset-panel.js';
import { startBoxes } from './flow/page/boxes.js';
import { startCardPanel } from './flow/page/card-panel.js';
import { startControls } from './flow/page/controls.js';
import { startElementList } from './flow/page/element-list.js';
import { startElements } from './flow/page/elements.js';
import { startFlowLibrary } from './flow/page/flow-library.js';
import { overlay } from './flow/page/helpers.js';
import { redo, startHistory, undo } from './flow/page/history.js';
import { startKeys } from './flow/page/keys.js';
import { boot, takeDesign } from './flow/page/loading.js';
import { startMenus } from './flow/page/menus.js';
import { startOutput } from './flow/page/output.js';
import { stop } from './flow/page/playback.js';
import { give } from './flow/page/saving.js';
import { startStageMouse } from './flow/page/stage-mouse.js';
import { startStageZoom } from './flow/page/stage-zoom.js';
import { startState } from './flow/page/state.js';

for (const start of [startState, startStageMouse, startElements, startBoxes, startStageZoom, startAssetPanel, startElementList, startCardPanel,
  startFlowLibrary, startHistory, startOutput, startControls, startMenus, startKeys]) start();
host.editor = { undo, redo, takeDesign, give, stop };

boot().then(() => host.opened(), (err) => {
  console.error('NarrativeFlow could not open:', err);
  overlay('NarrativeFlow could not open the chapter', String(err.message || err), [{ label: 'Close', primary: true, onClick: () => host.close() }]);
});
