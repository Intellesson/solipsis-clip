// Loaded into a test copy before the app (electron -r). With one monitor
// --second-screen never shows the window, and a window that isn't shown draws
// about a frame a second, so what the tests wait for comes too late. This shows
// it past the edge of the screen instead, without the focus.
const { app, dialog, screen } = require('electron');

let done = false;
app.on('browser-window-created', (_e, win) => win.once('ready-to-show', () => {
  if (done || win.isDestroyed() || !win.webContents.getURL().startsWith('app:')) return;
  done = true;
  const all = screen.getAllDisplays();
  if (all.length > 1) return;
  win.setPosition(Math.min(...all.map((d) => d.bounds.x)) - 6000, 100);
  win.showInactive();
}));

// The system's message boxes, answered from a file: BOX_ANSWERS names its folder
// (`answer` is the button's number; what was asked goes into `boxes`).
const answers = process.env.BOX_ANSWERS;
if (answers) dialog.showMessageBox = async (...a) => { const fs = require('fs'), path = require('path'); fs.appendFileSync(path.join(answers, 'boxes'), `${JSON.stringify(a.at(-1))}\n`); return { response: Number(fs.readFileSync(path.join(answers, 'answer'), 'utf8')) }; };
