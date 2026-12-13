/** Reads the controls of the app you're using (the front window that isn't Alton) through
 *  Windows UI Automation. Read-only: nothing is clicked or typed. Password boxes are skipped. */
import { execFile } from 'node:child_process';
import { MAX_CONTROLS, parseReading, type AppReading } from '@shared/app-controls';

const CS = `
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class ArcWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
  public static string Title(IntPtr h) { var s = new StringBuilder(300); GetWindowText(h, s, 300); return s.ToString(); }
  public static int Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return (int)p; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);
  // Older Windows password boxes don't always say so to UI Automation, and then give their text
  // away as their name. Ask the box itself.
  static bool Is(IntPtr h, string kind) {
    if (h == IntPtr.Zero) return false;
    var s = new StringBuilder(200); GetClassName(h, s, 200);
    return s.ToString().IndexOf(kind, StringComparison.OrdinalIgnoreCase) >= 0;
  }
  // Classic controls (old-style dialogs) show up as blank panes; say what they are.
  public static string Kind(IntPtr h) {
    if (Is(h, "combobox")) return "ComboBox";
    if (Is(h, "button")) {
      int b = GetWindowLong(h, -16) & 0x0F;
      if (b == 2 || b == 3 || b == 5 || b == 6) return "CheckBox";
      if (b == 4 || b == 9) return "RadioButton";
      return b == 7 ? "Group" : "Button";
    }
    if (Is(h, "edit")) return "Edit";
    return Is(h, "static") ? "Text" : "";
  }
  public static string Checked(IntPtr h) {
    IntPtr r;
    if (SendMessageTimeout(h, 0x00F0, IntPtr.Zero, IntPtr.Zero, 2, 500, out r) == IntPtr.Zero) return "";
    return r.ToInt64() == 1 ? "ticked" : r.ToInt64() == 2 ? "partly ticked" : "not ticked";
  }
  public static bool HidesText(IntPtr h) {
    if (!Is(h, "edit")) return false;
    if ((GetWindowLong(h, -16) & 0x20) != 0) return true;
    IntPtr mask;
    // EM_GETPASSWORDCHAR; no answer counts as a password box.
    if (SendMessageTimeout(h, 0x00D2, IntPtr.Zero, IntPtr.Zero, 2, 500, out mask) == IntPtr.Zero) return true;
    return mask != IntPtr.Zero;
  }
  // Windows come front to back; take the first real one that isn't ours.
  public static IntPtr Front(int[] skip, int only) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || IsIconic(h) || Title(h).Length == 0) return true;
      if ((GetWindowLong(h, -20) & 0x80) != 0) return true;
      int cloaked = 0; DwmGetWindowAttribute(h, 14, out cloaked, 4);
      if (cloaked != 0) return true;
      int pid = Pid(h);
      if (only != 0 ? pid != only : Array.IndexOf(skip, pid) >= 0) return true;
      if (Title(h) == "Program Manager") return true;
      found = h; return false;
    }, IntPtr.Zero);
    return found;
  }
}
`;

const pids = (list: number[]): string =>
  `[int[]]@(${list.filter((n) => Number.isInteger(n) && n > 0).join(',')})`;

/** `only` limits it to one program's window (used to try the helper on a window of our own). */
export function appReaderScript(skip: number[], only = 0): string {
  return `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
${CS}
'@
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
$h = [ArcWin]::Front(${pids(skip)}, ${Math.trunc(only) || 0})
if ($h -eq [IntPtr]::Zero) { [Console]::Out.Write('{"none":true}'); exit }
$AE = [System.Windows.Automation.AutomationElement]
$walk = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$out = New-Object System.Collections.ArrayList
$clock = [Diagnostics.Stopwatch]::StartNew()
$script:seen = 0
$script:more = $false
function Read-One($e, $d) {
  if ($out.Count -ge ${MAX_CONTROLS} -or $script:seen -ge 1500 -or $clock.ElapsedMilliseconds -gt 8000) { $script:more = $true; return }
  $script:seen++
  try {
    $c = $e.Current
    if ($c.IsOffscreen -and $d -gt 0) { return }
    $type = $c.ControlType.ProgrammaticName -replace '^ControlType\\.', ''
    $hidden = $c.IsPassword -or [ArcWin]::HidesText([IntPtr]$c.NativeWindowHandle)
    # A password box's name can be its contents, so neither is read.
    $item = @{ d = $d; t = $type; n = $(if ($hidden) { '' } else { [string]$c.Name }) }
    $states = @()
    $p = $null
    if ($type -eq 'Pane' -and $c.NativeWindowHandle) {
      $kind = [ArcWin]::Kind([IntPtr]$c.NativeWindowHandle)
      if ($kind) { $item.t = $kind }
      if ($kind -eq 'CheckBox' -or $kind -eq 'RadioButton') { $tick = [ArcWin]::Checked([IntPtr]$c.NativeWindowHandle); if ($tick) { $states += $tick } }
    }
    if ($hidden) { $item.p = $true }
    else {
      if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$p)) { $item.v = [string]$p.Current.Value }
      elseif ($e.TryGetCurrentPattern([System.Windows.Automation.RangeValuePattern]::Pattern, [ref]$p)) { $item.v = [string]$p.Current.Value }
      if ($e.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$p)) {
        $states += $(if ([string]$p.Current.ToggleState -eq 'On') { 'ticked' } elseif ([string]$p.Current.ToggleState -eq 'Off') { 'not ticked' } else { 'partly ticked' })
      }
      if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { if ($p.Current.IsSelected) { $states += 'selected' } }
    }
    if (-not $c.IsEnabled) { $states += 'greyed out' }
    if ($c.HasKeyboardFocus) { $states += 'has the cursor' }
    if ($states.Count) { $item.s = $states }
    if ($d -gt 0 -and ($item.n -or $item.v -or $item.p -or $states.Count)) { [void]$out.Add($item) }
    $kid = $(if ($hidden) { $null } else { $walk.GetFirstChild($e) })
    while ($kid -ne $null) { Read-One $kid ($d + 1); if ($script:more) { break }; $kid = $walk.GetNextSibling($kid) }
  } catch { }
}
Read-One ($AE::FromHandle($h)) 0
$app = ''
try { $app = (Get-Process -Id ([ArcWin]::Pid($h))).ProcessName } catch { }
$result = @{ title = [ArcWin]::Title($h); app = $app; controls = @($out.ToArray()); more = $script:more }
[Console]::Out.Write((ConvertTo-Json $result -Depth 4 -Compress))
`;
}

export type RunScript = (script: string) => Promise<string>;

const runPowerShell: RunScript = (script) =>
  new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        Buffer.from(script, 'utf16le').toString('base64'),
      ],
      { windowsHide: true, timeout: 25_000, maxBuffer: 2_000_000, encoding: 'utf8' },
      (err, stdout) =>
        err ? reject(new Error('Windows couldn’t read that app.')) : resolve(stdout),
    );
  });

/** The front app's controls, or null when there's no other window to read. */
export async function readFrontApp(
  ownPids: number[],
  run: RunScript = runPowerShell,
): Promise<AppReading | null> {
  const out = (await run(appReaderScript(ownPids))).trim();
  if (out.includes('"none":true')) return null;
  const reading = parseReading(out);
  if (!reading) throw new Error('Windows couldn’t read that app.');
  return reading;
}
