// Finds the faces in a picture, for app/extensions/face-blur, with the finder
// Windows has built in (Windows.Media.FaceAnalysis), through one long-lived
// PowerShell process: our script as -EncodedCommand, a line per picture on stdin
// (base64), a line back. It says only where there is a face, never whose, and
// works offline; nothing is downloaded or sent. On other systems there is no
// finder and everything resolves null.

const { ipcMain } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const TIMEOUT = 30000, IDLE = 60000, MOST = 24 * 1048576;
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$out = [Console]::Out
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.FaceAnalysis.FaceDetector,Windows.Foundation.UniversalApiContract,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation.UniversalApiContract,ContentType=WindowsRuntime]
[void][Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Foundation.UniversalApiContract,ContentType=WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
$finder = Wait-Op ([Windows.Media.FaceAnalysis.FaceDetector]::CreateAsync()) ([Windows.Media.FaceAnalysis.FaceDetector])
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $id, $data = $line.Split(' ')
  try {
    $b = [Convert]::FromBase64String($data)
    $ra = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $st = [System.IO.WindowsRuntimeStreamExtensions]::AsStream($ra)
    $st.Write($b, 0, $b.Length); $st.Flush(); $ra.Seek(0)
    $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ra)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $raw = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $grey = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($raw, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)
    $found = Wait-Op ($finder.DetectFacesAsync($grey)) ([System.Collections.Generic.IList[Windows.Media.FaceAnalysis.DetectedFace]])
    $list = @($found | ForEach-Object { $q = $_.FaceBox; "$($q.X),$($q.Y),$($q.Width),$($q.Height)" }) -join ';'
    $out.WriteLine("$id ok $list")
    $grey.Dispose(); $raw.Dispose(); $st.Dispose()
  } catch { $out.WriteLine("$id no") }
  $out.Flush()
}
`;
const powershell = () => { const p = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'); return fs.existsSync(p) ? p : 'powershell.exe'; };
let proc = null, broken = false, next = 0, idle = null;
const waiting = new Map();   // id -> { resolve, timer }

function start() {
  const p = proc = spawn(powershell(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  p.stdout.setEncoding('latin1');
  p.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const [id, ok, list = ''] = buf.slice(0, i).trim().split(' ');
      buf = buf.slice(i + 1);
      const w = waiting.get(Number(id)); if (!w) continue;
      waiting.delete(Number(id)); clearTimeout(w.timer);
      w.resolve(ok === 'ok' ? list.split(';').filter(Boolean).map((s) => s.split(',').map(Number)).filter((b) => b.length === 4 && b.every(Number.isFinite)) : null);
    }
  });
  p.stdin.on('error', () => {});
  const gone = () => { if (proc !== p) return; proc = null; for (const w of waiting.values()) { clearTimeout(w.timer); w.resolve(null); } waiting.clear(); };
  p.on('error', () => { broken = true; gone(); });
  p.on('exit', gone);
}
// The faces in a JPEG or PNG: [[x, y, w, h]] in its pixels, or null when they can't be looked for.
function find(bytes) {
  const b = bytes instanceof Uint8Array ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
  if (!b || b.length < 24 || b.length > MOST || (b.readUInt32BE(0) !== 0x89504e47 && b.readUInt16BE(0) !== 0xffd8)) return Promise.resolve(null);
  if (process.platform !== 'win32' || broken) return Promise.resolve(null);
  if (!proc) start();
  clearTimeout(idle); idle = setTimeout(stop, IDLE); idle.unref?.();
  const id = ++next;
  return new Promise((resolve) => { waiting.set(id, { resolve, timer: setTimeout(() => { waiting.delete(id); resolve(null); }, TIMEOUT) }); proc.stdin.write(`${id} ${b.toString('base64')}\n`); });
}
function stop() { clearTimeout(idle); try { proc?.stdin.end(); proc?.kill(); } catch { /* gone */ } }
// ours: says whether a call comes from our own page.
module.exports = { find, stop, register(ours) { ipcMain.handle('faces:find', (e, bytes) => (ours(e) ? find(bytes) : null)); } };
