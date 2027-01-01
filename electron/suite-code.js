// The code of the suite's other apps, for the user's agent to read (never to
// change), so it knows what they do when it makes something about them. Only
// those named in app/brand.json (suite), whose source is public. An app is
// looked for beside this one, run from source or installed, and known by its
// own brand.json, or by its package name and folder (an old copy may have the
// name alone). No electron here, so Node can test it.

const fs = require('fs');
const path = require('path');

const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// The folder of an app's code in one of its homes, if that is the app.
function codeIn(home, app) {
  if (app.package) return path.basename(home) === app.package && json(path.join(home, 'package.json'))?.name === app.package ? path.join(home, app.folder) : null;
  for (const dir of [path.join(home, 'app'), path.join(home, 'resources', 'app.asar.unpacked', 'app')]) if (json(path.join(dir, 'brand.json'))?.id === app.id) return dir;
  return null;
}

// suite: [{ name, id } or { name, package, folder }]; home: this app's own
// folder, the others being beside it. Resolves to [{ name, dir }].
function suiteCode(suite, home) {
  let beside;
  try { beside = fs.readdirSync(path.dirname(home), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(path.dirname(home), e.name)); } catch { return []; }
  return (suite || []).flatMap((app) => {
    for (const other of beside) { if (other === home) continue; const dir = codeIn(other, app); if (dir && fs.existsSync(dir)) return [{ name: app.name, dir }]; }
    return [];
  });
}

module.exports = { suiteCode };
