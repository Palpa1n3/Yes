/** What starts with Windows: the Run keys and Startup folders, with the on/off state Task
 *  Manager keeps (StartupApproved: an odd first byte means off). Reads only. Store apps'
 *  start-up tasks aren't listed. */
import { explainStartup, parseStartup, type ExplainedStartup } from '@shared/pc-checkup';
import { ps } from './system-actions';

export const STARTUP_SCRIPT = [
  // No progress bar: from an encoded command it lands in the output as XML.
  "$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $out=@()",
  "$v='Software\\Microsoft\\Windows\\CurrentVersion'",
  'function on($hive,$kind,$name){ $p="${hive}:\\$v\\Explorer\\StartupApproved\\$kind"; $b=(Get-ItemProperty -LiteralPath $p -ErrorAction SilentlyContinue).$name; if($b){ return ($b[0] % 2) -eq 0 }; return $true }',
  "foreach($s in @(@('HKCU',\"$v\\Run\",'Run'),@('HKLM',\"$v\\Run\",'Run'),@('HKLM','Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run','Run32'))){ $k=Get-Item -LiteralPath \"$($s[0]):\\$($s[1])\" -ErrorAction SilentlyContinue; if($k){ foreach($n in $k.GetValueNames()){ if($n){ $out+=[pscustomobject]@{n=$n;c=[string]$k.GetValue($n);e=(on $s[0] $s[2] $n);all=($s[0] -eq 'HKLM')} } } } }",
  "foreach($f in @(@('Startup','HKCU'),@('CommonStartup','HKLM'))){ Get-ChildItem -LiteralPath ([Environment]::GetFolderPath($f[0])) -File -ErrorAction SilentlyContinue | Where-Object Name -ne 'desktop.ini' | ForEach-Object { $out+=[pscustomobject]@{n=$_.BaseName;c=('\"'+$_.FullName+'\"');e=(on $f[1] 'StartupFolder' $_.Name);all=($f[1] -eq 'HKLM')} } }",
  'ConvertTo-Json -Compress -InputObject @($out)',
].join('; ');

export async function startupApps(): Promise<ExplainedStartup[]> {
  const r = await ps(STARTUP_SCRIPT, 20_000);
  return parseStartup(r.out.trim().split(/\r?\n/)[0] ?? '').map(explainStartup);
}
