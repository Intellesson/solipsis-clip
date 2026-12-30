// Writes core-extensions.json from what is in app/extensions: run after adding one.
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'app', 'extensions');
fs.writeFileSync(path.join(__dirname, 'core-extensions.json'), JSON.stringify(fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'extension.json'))), null, 1));
