// What Windows' taskbar calls the app: run from source it is Electron's own
// program, so its window has to say the app's name (main.js).
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { app, ok, run, start } from './copy.mjs';

const brand = createRequire(import.meta.url)('../electron/brand.js');
const READ = `
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Bar {
  [StructLayout(LayoutKind.Sequential, Pack = 4)] public struct Key { public Guid f; public int id; }
  [StructLayout(LayoutKind.Sequential)] public struct Var { public ushort t, a, b, c; public IntPtr p, q; }
  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface Store { void GetCount(out int n); void GetAt(int i, out Key k); void GetValue(ref Key k, out Var v); }
  [DllImport("shell32.dll", PreserveSig = false)] static extern void SHGetPropertyStoreForWindow(IntPtr w, ref Guid g, out Store s);
  delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr w, out int pid);
  static string Get(IntPtr w, int id) {
    var g = typeof(Store).GUID; Store s; SHGetPropertyStoreForWindow(w, ref g, out s);
    var k = new Key { f = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), id = id }; Var v; s.GetValue(ref k, out v);
    return v.t == 31 ? Marshal.PtrToStringUni(v.p) : "";
  }
  public static string[] Of(int pid) {
    var o = new List<string>();
    EnumWindows((w, l) => { int p; GetWindowThreadProcessId(w, out p); if (p == pid && IsWindowVisible(w)) o.Add(Get(w, 4) + "|" + Get(w, 5) + "|" + Get(w, 2)); return true; }, IntPtr.Zero);
    return o.ToArray();
  }
}
'@
[Bar]::Of(PID)`;

if (process.platform !== 'win32') console.log('only for Windows');
else await run(async () => {
  await start();
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from("$ProgressPreference='SilentlyContinue'" + READ.replace('PID', String(app.pid)), 'utf16le').toString('base64')], { encoding: 'utf8' });
  const rows = r.stdout.trim().split(/\r?\n/).map((l) => l.split('|')), main = rows.find((x) => x[0]);
  ok('the taskbar has the app\'s name', main?.[0] === brand.name, [rows, r.stderr]);
  ok('and an entry of its own', main?.[1]?.startsWith(brand.appId), rows);
  ok('starting it again starts the app', /electron\.exe" ".*Video Editor"/i.test(main?.[2] || ''), rows);
});
