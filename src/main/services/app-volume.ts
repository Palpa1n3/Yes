/** One app's own volume in the Windows volume mixer (not the whole PC's volume), through the
 *  Core Audio session interfaces. Only apps that are making sound have a session. */
import { ps } from './system-actions';

const SESSIONS = String.raw`
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume {
  int SetMasterVolume(float level, ref Guid ctx);
  int GetMasterVolume(out float level);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid ctx);
  int GetMute(out bool m);
}
[Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl {
  int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i();
}
[Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i();
  int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
  int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
  int GetProcessId(out uint pid);
}
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
  int GetCount(out int n);
  int GetSession(int i, out IAudioSessionControl s);
}
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
  int a(); int b();
  int GetSessionEnumerator(out IAudioSessionEnumerator e);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom { }
public class ArcMixer {
  public static List<object[]> Sessions() {
    var res = new List<object[]>();
    var en = new MMDeviceEnumeratorCom() as IMMDeviceEnumerator;
    IMMDevice dev; Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));
    var iid = typeof(IAudioSessionManager2).GUID; object o;
    Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));
    IAudioSessionEnumerator se; Marshal.ThrowExceptionForHR(((IAudioSessionManager2)o).GetSessionEnumerator(out se));
    int n; se.GetCount(out n);
    for (int i = 0; i < n; i++) {
      IAudioSessionControl c; se.GetSession(i, out c);
      var c2 = c as IAudioSessionControl2; var v = c as ISimpleAudioVolume;
      if (c2 == null || v == null) continue;
      uint pid; c2.GetProcessId(out pid); if (pid == 0) continue;
      string name = ""; try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
      float lvl; v.GetMasterVolume(out lvl);
      res.Add(new object[] { name, lvl, v });
    }
    return res;
  }
  public static float Get(string name) {
    float best = -1;
    foreach (var s in Sessions()) if (string.Equals((string)s[0], name, StringComparison.OrdinalIgnoreCase)) best = Math.Max(best, (float)s[1]);
    return best;
  }
  public static int Set(string name, float level) {
    int k = 0; var g = Guid.Empty;
    foreach (var s in Sessions()) if (string.Equals((string)s[0], name, StringComparison.OrdinalIgnoreCase)) { ((ISimpleAudioVolume)s[2]).SetMasterVolume(level, ref g); k++; }
    return k;
  }
}
'@
`;

const safeName = (s: string): boolean => /^[\w .-]{1,40}$/.test(s);

/** The app's volume (0–1), or null if it has no sound session right now. */
export async function getAppVolume(app: string): Promise<number | null> {
  if (process.platform !== 'win32' || !safeName(app)) return null;
  const r = await ps(
    `${SESSIONS}
$v = [ArcMixer]::Get('${app.replace(/'/g, "''")}')
if ($v -ge 0) { Write-Output ('V:' + ([math]::Round($v, 3)).ToString([Globalization.CultureInfo]::InvariantCulture)) }`,
    20_000,
  );
  const m = r.out.match(/V:([\d.]+)/);
  return m ? Number(m[1]) : null;
}

/** Set the app's volume (0–1) in the mixer. */
export async function setAppVolume(app: string, volume: number): Promise<boolean> {
  if (process.platform !== 'win32' || !safeName(app) || !(volume >= 0 && volume <= 1)) return false;
  const r = await ps(
    `${SESSIONS}
Write-Output ('SET:' + [ArcMixer]::Set('${app.replace(/'/g, "''")}', [single]${volume.toFixed(3)}))`,
    20_000,
  );
  return /SET:[1-9]/.test(r.out);
}
