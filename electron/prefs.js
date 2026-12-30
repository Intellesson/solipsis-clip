// What the user chose about changes to the app: { reloadOnChange, guidebook },
// in changes.json in the user data folder, read afresh each time.
const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const file = () => path.join(app.getPath('userData'), 'changes.json');
const clean = (v) => ({ reloadOnChange: v?.reloadOnChange !== false, guidebook: v?.guidebook !== false });
function readChanges() { try { return clean(JSON.parse(fs.readFileSync(file(), 'utf8'))); } catch { return clean({}); } }
let heard = () => {};
function register() {
  ipcMain.handle('prefs:changes', () => readChanges());
  ipcMain.handle('prefs:set-changes', (_e, v) => {
    const before = readChanges(), now = clean({ ...before, ...(v && typeof v === 'object' ? v : {}) });
    fs.writeFileSync(file(), JSON.stringify(now, null, 1));
    heard(now, before);
    return now;
  });
}
module.exports = { register, readChanges, onChanges: (fn) => { heard = fn; } };
