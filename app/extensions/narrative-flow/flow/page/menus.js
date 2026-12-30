// Right-click menus.

import { initContextMenu } from '../../contextmenu.js';
import { dsConfirm } from '../../modal.js';
import { renderSheet } from './sheet.js';
import { state } from './state.js';
import { nudgeCount, resetAllLines, resetLine, resetWord, sel } from './words.js';

// Run once, by editor.js.
export function startMenus() {
  // Right-click on the timeline, through the app's own context menu.
  initContextMenu((target) => {
    const cell = target.closest && target.closest('.vf-w');
    const bar = target.closest && target.closest('.vf-bar-text');
    if (!cell && !bar) return [];
    const line = state.lines[Number((cell || bar).dataset.line)];
    if (!line) return [];

    const items = [];
    if (cell) {
      const wi = Number(cell.dataset.w);
      // Drift almost always runs to the end of the line, so make that one click.
      items.push({
        label: 'Select this word and the rest of the line',
        act: () => {
          sel.line = line.index; sel.anchor = wi; sel.wis.clear();
          for (const wd of line.words) if (wd.wi >= wi) sel.wis.add(wd.wi);
          state.selectedLine = line.index;
          renderSheet();
        },
      });
      items.push({
        label: 'Select the whole line',
        act: () => {
          sel.line = line.index; sel.anchor = line.words[0] ? line.words[0].wi : 0;
          sel.wis.clear();
          for (const wd of line.words) sel.wis.add(wd.wi);
          state.selectedLine = line.index;
          renderSheet();
        },
      });
      const word = line.words.find((w) => w.wi === wi);
      if (word && word.nudge) {
        items.push({
          label: `Reset "${word.word}" to its measured position`,
          act: () => resetWord(line, wi),
        });
      }
    }
    const n = nudgeCount(line);
    if (n) {
      items.push({
        label: `Re-align this line (clears ${n} correction${n === 1 ? '' : 's'})`,
        act: () => resetLine(line),
      });
    }
    const all = Object.keys(state.flow.nudges || {}).length;
    if (all) {
      items.push({
        label: `Re-align the whole chapter (clears ${all})`,
        act: async () => {
          if (await dsConfirm(
            `Clear all ${all} hand corrections and re-align every line from the audio?`,
            { title: 'Re-align everything', okLabel: 'Re-align', danger: true })) resetAllLines();
        },
      });
    }
    // An empty list lets the ordinary menu through.
    return items;
  });
}
