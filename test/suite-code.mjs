// What the agent may read of the suite's other apps: only those named, wherever they are beside this one.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { suiteCode } = createRequire(import.meta.url)('../electron/suite-code.js');
const top = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-code-')), put = (f, v) => { fs.mkdirSync(path.dirname(path.join(top, f)), { recursive: true }); fs.writeFileSync(path.join(top, f), JSON.stringify(v)); };
try {
  put('mine/app/brand.json', { id: 'mine' }); put('one/app/brand.json', { id: 'one' }); put('Two/resources/app.asar.unpacked/app/brand.json', { id: 'two' });
  put('old/package.json', { name: 'three-app' }); put('old/studio/x.json', {}); put('three-app/package.json', { name: 'three-app' }); put('three-app/studio/x.json', {}); put('other/app/brand.json', { id: 'other' });
  const suite = [{ name: 'One', id: 'one' }, { name: 'Two', id: 'two' }, { name: 'Three', package: 'three-app', folder: 'studio' }, { name: 'Gone', id: 'gone' }];
  assert.deepEqual(suiteCode(suite, path.join(top, 'mine')).map((o) => [o.name, path.relative(top, o.dir).split(path.sep).join('/')]), [['One', 'one/app'], ['Two', 'Two/resources/app.asar.unpacked/app'], ['Three', 'three-app/studio']]);
  assert.deepEqual(suiteCode(undefined, path.join(top, 'mine')), []);
  assert.deepEqual(suiteCode(suite, path.join(top, 'nowhere', 'x')), []);
} finally { fs.rmSync(top, { recursive: true, force: true }); }
console.log('suite-code: ok');
