/** Reading and moving app windows (Windows' own user32). Moves only: nothing is opened, closed
 *  or typed into. A window run as administrator can't be moved by Alton; that's reported. */
import { readFileSync } from 'node:fs';
import {
  parseDesktop,
  planRestore,
  type Desktop,
  type Move,
  type SavedLayout,
} from '@shared/window-layout';
import { ps } from './system-actions';

const CSHARP = `
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public class AltonWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct PLACEMENT { public int length, flags, showCmd; public int minX, minY, maxX, maxY; public RECT normal; }
  public delegate bool Proc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Proc f, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool GetWindowPlacement(IntPtr h, ref PLACEMENT p);
  [DllImport("user32.dll")] public static extern bool SetWindowPlacement(IntPtr h, ref PLACEMENT p);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  public static List<IntPtr> Top() {
    var list = new List<IntPtr>();
    EnumWindows((h, p) => {
      int cloaked = 0; DwmGetWindowAttribute(h, 14, out cloaked, 4);
      if (IsWindowVisible(h) && cloaked == 0 && GetWindowTextLength(h) > 0 && (GetWindowLong(h, -20) & 0x80) == 0) list.Add(h);
      return true; }, IntPtr.Zero);
    return list;
  }
}`;

const SETUP = [
  "$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8",
  `Add-Type -TypeDefinition @'\n${CSHARP}\n'@`,
  '[void][AltonWin]::SetProcessDpiAwarenessContext([IntPtr]-4)',
].join('\n');

export const READ_SCRIPT = [
  SETUP,
  'Add-Type -AssemblyName System.Windows.Forms',
  '$screens=@([System.Windows.Forms.Screen]::AllScreens | Sort-Object @{e={-not $_.Primary}} | ForEach-Object { $a=$_.WorkingArea; [pscustomobject]@{x=$a.X;y=$a.Y;w=$a.Width;h=$a.Height} })',
  '$wins=@(foreach($h in [AltonWin]::Top()){',
  '  $id=0; [void][AltonWin]::GetWindowThreadProcessId($h,[ref]$id); $p=Get-Process -Id $id -ErrorAction SilentlyContinue',
  "  if(-not $p -or @('TextInputHost','SystemSettings','ShellExperienceHost','SearchHost','StartMenuExperienceHost') -contains $p.ProcessName -or ($p.ProcessName -eq 'explorer' -and $h -eq $p.MainWindowHandle -and -not $p.MainWindowTitle)){ continue }",
  '  $t=New-Object Text.StringBuilder 256; [void][AltonWin]::GetWindowText($h,$t,256)',
  "  if($t.ToString() -eq 'Program Manager'){ continue }",
  '  $pl=New-Object AltonWin+PLACEMENT; $pl.length=44; if(-not [AltonWin]::GetWindowPlacement($h,[ref]$pl)){ continue }',
  "  $s=if($pl.showCmd -eq 3){'maximized'}elseif($pl.showCmd -eq 2){'minimized'}else{'normal'}",
  '  $r=$pl.normal; [pscustomobject]@{id=[string]$h.ToInt64();app=$p.ProcessName;title=$t.ToString();state=$s;x=$r.L;y=$r.T;w=$r.R-$r.L;h=$r.B-$r.T}',
  '})',
  'ConvertTo-Json -Compress -Depth 4 -InputObject ([pscustomobject]@{screens=$screens;windows=$wins})',
].join('\n');

/** Only numbers go into the script, so a window title can never act as code. */
export function moveScript(moves: Move[]): string {
  const n = (v: number): number => Math.trunc(Number.isFinite(v) ? v : 0);
  return [
    SETUP,
    // Alton's PowerShell runs hidden, and Windows applies that to its first show call, which
    // would hide the window being moved. This uses that first call up on nothing.
    '[void][AltonWin]::ShowWindow([IntPtr]::Zero,0)',
    ...moves
      .filter((m) => /^-?\d+$/.test(m.id))
      .map((m) => {
        // Show codes that never take focus: 3 maximised, 7 minimised, 4 normal.
        const show = m.state === 'maximized' ? 3 : m.state === 'minimized' ? 7 : 4;
        return [
          `$h=[IntPtr][long]'${m.id}'; $pl=New-Object AltonWin+PLACEMENT; $pl.length=44`,
          'if([AltonWin]::GetWindowPlacement($h,[ref]$pl)){',
          `  $r=New-Object AltonWin+RECT; $r.L=${n(m.x)}; $r.T=${n(m.y)}; $r.R=${n(m.x + m.w)}; $r.B=${n(m.y + m.h)}; $pl.normal=$r`,
          // Placed first, then maximised, so it maximises on the right monitor.
          '  $pl.showCmd=4; [void][AltonWin]::SetWindowPlacement($h,[ref]$pl)',
          `  if(${show} -ne 4){ $pl.showCmd=${show}; [void][AltonWin]::SetWindowPlacement($h,[ref]$pl) }`,
          // Whatever happened, it must not be left hidden.
          '  [void][AltonWin]::ShowWindow($h,8)',
          '}',
        ].join('\n');
      }),
  ].join('\n');
}

export async function readDesktop(): Promise<Desktop> {
  const r = await ps(READ_SCRIPT, 25_000);
  return parseDesktop(r.out.trim().split(/\r?\n/)[0] ?? '');
}

/** Move them, then look again: which ones really ended up where asked. */
export async function applyMoves(moves: Move[]): Promise<{ moved: string[]; failed: string[] }> {
  if (!moves.length) return { moved: [], failed: [] };
  await ps(moveScript(moves), 25_000);
  const now = await readDesktop();
  const moved: string[] = [];
  const failed: string[] = [];
  for (const m of moves) {
    const w = now.windows.find((x) => x.id === m.id);
    const ok =
      !!w &&
      w.state === m.state &&
      (m.state !== 'normal' || (Math.abs(w.x - m.x) <= 16 && Math.abs(w.y - m.y) <= 16));
    (ok ? moved : failed).push(m.app);
  }
  return { moved, failed };
}

/** Arrange a saved layout by name, remembering where those windows were (for PC modes). */
export function layoutWindows(file: string): {
  arrange(name: string): Promise<{ moved: number; before: SavedLayout } | null>;
  restore(layout: SavedLayout): Promise<void>;
} {
  return {
    async arrange(name) {
      let saved: SavedLayout | undefined;
      try {
        const all = JSON.parse(readFileSync(file, 'utf8')) as SavedLayout[];
        saved = all.find((l) => l.name.toLowerCase() === name.toLowerCase());
      } catch {
        return null;
      }
      if (!saved) return null;
      const now = await readDesktop();
      const { moves } = planRestore(saved, now);
      const windows = now.windows
        .filter((w) => moves.some((m) => m.id === w.id))
        .map((w) => {
          const copy: Partial<typeof w> = { ...w };
          delete copy.id;
          return copy as Omit<typeof w, 'id'>;
        });
      const done = await applyMoves(moves);
      return { moved: done.moved.length, before: { name: 'before', savedAt: Date.now(), windows } };
    },
    async restore(layout) {
      await applyMoves(planRestore(layout, await readDesktop()).moves);
    },
  };
}
