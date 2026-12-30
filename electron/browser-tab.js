// Brings forward a tab the user already has open in their own browser, told by
// its title: the window whose tab in front it is, else the tab is picked in the
// browser's own tab strip (UI Automation). Nothing in a page is read or
// touched. Windows only (LINUX.md).

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Text.RegularExpressions; using System.Windows.Automation;
public class OpenTab {
  delegate bool Each(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder b, int n);
  public static bool Look;
  static bool Front(IntPtr w) { if (Look) return true; if (IsIconic(w)) ShowWindow(w, 9); SetForegroundWindow(w); return true; }
  static AutomationElement Tab(AutomationElement e, Regex want, int deep, ref int left) {
    var walk = TreeWalker.ControlViewWalker;
    for (var c = walk.GetFirstChild(e); c != null && left-- > 0; c = walk.GetNextSibling(c)) {
      var kind = c.Current.ControlType;
      if (kind == ControlType.Document) continue;
      if (kind == ControlType.TabItem) { if (want.IsMatch(c.Current.Name ?? "")) return c; continue; }
      if (deep > 0) { var got = Tab(c, want, deep - 1, ref left); if (got != null) return got; }
    }
    return null;
  }
  public static string Go(string name, string title) {
    var want = new Regex(title, RegexOptions.IgnoreCase); var all = new List<IntPtr>(); string found = "";
    EnumWindows((w, l) => { uint pid; var b = new StringBuilder(600); if (!IsWindowVisible(w) || GetWindowText(w, b, 600) == 0) return true; GetWindowThreadProcessId(w, out pid);
      try { if (!String.Equals(Process.GetProcessById((int)pid).ProcessName, name, StringComparison.OrdinalIgnoreCase)) return true; } catch { return true; }
      if (want.IsMatch(b.ToString())) { found = "window"; Front(w); return false; } all.Add(w); return true; }, IntPtr.Zero);
    if (found != "") return found;
    foreach (var w in all) try {
      int left = 1500; var t = Tab(AutomationElement.FromHandle(w), want, 14, ref left); if (t == null) continue; object p; if (Look) return "tab";
      if (t.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p)) ((SelectionItemPattern)p).Select(); else if (t.TryGetCurrentPattern(InvokePattern.Pattern, out p)) ((InvokePattern)p).Invoke(); else continue;
      Front(w); return "tab";
    } catch { }
    return "none";
  }
}
'@
$g = $env:APP_TAB | ConvertFrom-Json
[OpenTab]::Look = [bool]$g.look; [OpenTab]::Go($g.name, $g.title)
`;
const shellPath = () => { const p = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'); return fs.existsSync(p) ? p : 'powershell.exe'; };

// 'window', 'tab' (look: only whether it is there), or '' when there is none.
const showTab = (exe, title, { look = false } = {}) => (process.platform !== 'win32' ? Promise.resolve('') : new Promise((done) => {
  execFile(shellPath(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
    { windowsHide: true, timeout: 9000, env: { ...process.env, APP_TAB: JSON.stringify({ name: path.basename(exe).replace(/\.exe$/i, ''), title, look }) } },
    (err, out) => { if (err) console.warn('Open tab:', err.message); const got = String(out || '').trim(); done(/^(window|tab)$/.test(got) ? got : ''); });
}));
// Flow's own pages, not the help about it.
const FLOW = '^(?!.*(help|community|forum|search|youtube)).*\\b(google flow|flow)\\b';

module.exports = { showTab, FLOW };
