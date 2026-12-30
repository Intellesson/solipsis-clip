# Linux considerations

What would need doing or checking before this runs on Linux. Started 2026-12-25. It has never been run there. **Known** means the code says so; **To check** means it needs trying.

- **Known.** `Start Video Editor.bat` is for Windows. Linux needs a launcher of its own.
- **Known.** The Text tool's font list is mostly Windows fonts. It shows only those installed, and a project's text in a missing font falls back to another.
- **Known.** A project keeps media paths as Windows writes them, so media has to be found again when a project moves to Linux.
- **To check.** H.264 and AAC, reading and writing. They depend on what Electron and the graphics driver offer there.
- **To check.** WebGL 2 effects and hardware decoding on Linux graphics drivers.
- **Known.** The installer and updates are for Windows: `electron/updater.js` only knows the Windows installer (`…Setup….exe`), and `electron/updating.js`, the window shown while it works, is drawn by Windows' PowerShell.
- **Known.** Other export formats and unreadable media need FFmpeg (`electron/encoder.js`), which any Linux has or can install; it is found on the PATH. The Windows installer ships `native/ffmpeg/ffmpeg.exe`; a Linux package should ship its own build or depend on the distribution's.
- Captions (`electron/listen.js`): whisper.cpp's `whisper-cli.exe` is shipped for Windows; a Linux build of it is needed. Without it Captions says it can't listen. Fix Captions' suggestions (`electron/likely-words.js`) need nothing: the engine is WebAssembly.
- Face Blur (`electron/faces.js`): Windows' own face finder (`Windows.Media.FaceAnalysis`) through PowerShell. Elsewhere `find()` gives null and the app says so; it needs a finder of its own there.
- The ElevenLabs key (`electron/elevenlabs.js`), like the Claude one, is encrypted with `safeStorage`: Linux needs a keyring (GNOME Keyring or KWallet) running, without which Electron only scrambles it.
- Google Flow (`electron/flow.js`) reads where a download came from in Windows' `Zone.Identifier`; elsewhere every new video in Downloads counts while a shot is waited for. Its Browser menu lists what Windows' registry has; elsewhere there is only the usual one. Reusing the open Flow tab (`electron/browser-tab.js`) is user32 and UI Automation; elsewhere it is always a new tab.
- Voice calls (`electron/voice.js`, `electron/speak.js`): whisper.cpp's and Piper's programs are the Windows ones, and Windows' own voices stand in where Piper has none; Linux builds of both are needed.
