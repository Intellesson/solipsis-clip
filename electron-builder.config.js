// Build settings for electron-builder (npm run pack / npm run dist), here
// rather than in package.json so the program's name comes from app/brand.json.
// The appId follows the id: a new id installs as a new program beside the old.

const fs = require('fs'), path = require('path');
const brand = require('./electron/brand');

// Programs of their own that go beside the app. Neither is in git, and a build
// without them would lack captions or most export formats without a word.
const HELPERS = ['whisper/whisper-cli.exe', 'ffmpeg/ffmpeg.exe', 'ffmpeg/LICENSE.txt', 'ffmpeg/README.txt'];

module.exports = {
  appId: brand.appId,
  productName: brand.name,
  copyright: `Copyright (C) 2026 ${brand.publisher}`,
  // What the packaged package.json says, so Electron's defaults agree.
  extraMetadata: { name: brand.id, productName: brand.name },
  directories: { output: 'dist' },
  // Of ONNX Runtime (electron/likely-words.js) only what runs a model without a graphics card, unpacked for its thread.
  files: ['electron/**/*', 'app/**/*', 'build/icon.ico', 'package.json', '!node_modules/onnxruntime-web/**', 'node_modules/onnxruntime-web/package.json', 'node_modules/onnxruntime-web/dist/ort.node.min.js', 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}'],
  // The page's files stay plain files too, so an agent changing the app can
  // read the shipped source (agent runs are given app.asar.unpacked/app).
  asarUnpack: ['app/**/*', 'node_modules/onnxruntime-{web,common}/**'],
  // Speech recognition for captions (electron/listen.js), without the model, which is downloaded when asked for.
  // FFmpeg (electron/encoder.js) for the other export formats and media the page can't read,
  // with its licence (GPL 3) and the README that says which source it was built from.
  extraResources: [{ from: 'LICENSE', to: 'LICENSE.txt' }, { from: 'NOTICES.txt', to: 'NOTICES.txt' }, { from: 'native/whisper', to: 'whisper', filter: ['whisper-cli.exe', 'whisper-server.exe', 'whisper.dll', 'ggml.dll', 'ggml-base.dll', 'ggml-cpu-*.dll'] }, { from: 'native/piper/piper', to: 'piper', filter: ['piper.exe', '*.dll', 'libtashkeel_model.ort', 'espeak-ng-data/**/*'] }, { from: 'native/piper/voices', to: 'piper-voices', filter: ['*.onnx', '*.onnx.json'] }, { from: 'native/ffmpeg', to: 'ffmpeg', filter: ['ffmpeg.exe', 'LICENSE.txt', 'README.txt'] }],
  beforePack: () => { const gone = HELPERS.filter((f) => !fs.existsSync(path.join(__dirname, 'native', f))); if (gone.length) throw new Error(`Not in native/: ${gone.join(', ')}`); },
  fileAssociations: brand.exts.map((ext) => ({ ext, name: brand.docType, role: 'Editor' })),
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    // The program's icon (16 to 256 px), also the window's (main.js).
    icon: 'build/icon.ico',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: brand.name,
    installerIcon: 'build/icon.ico',
    uninstallerIcon: 'build/icon.ico',
  },
};
