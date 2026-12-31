// Loaded into a test copy before the app (electron -r). With one monitor
// --second-screen never shows the window, and a window that isn't shown draws
// about a frame a second, so what the tests wait for comes too late. This shows
// it past the edge of the screen instead, without the focus.
const { app, screen } = require('electron');

let done = false;
app.on('browser-window-created', (_e, win) => win.once('ready-to-show', () => {
  if (done || win.isDestroyed() || !win.webContents.getURL().startsWith('app:')) return;
  done = true;
  const all = screen.getAllDisplays();
  if (all.length > 1) return;
  win.setPosition(Math.min(...all.map((d) => d.bounds.x)) - 6000, 100);
  win.showInactive();
}));
