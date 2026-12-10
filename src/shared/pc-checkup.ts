/** The PC check-up: what starts with Windows and whether it's worth it. Read-only; nothing here
 *  changes anything. Pure; tested in tests/pcCheckup.test.ts. */

export interface StartupEntry {
  name: string;
  /** The program's file name only (the full command line can hold private things). */
  file: string;
  /** False when it's switched off in Task Manager › Startup apps. */
  enabled: boolean;
  everyone: boolean;
  /** Where Windows keeps its on/off state, and under what name. */
  kind: StartupKind;
  key: string;
}

export type StartupKind = 'Run' | 'Run32' | 'StartupFolder';
const KINDS: readonly string[] = ['Run', 'Run32', 'StartupFolder'];

/** keep: leave it on. optional: fine to switch off. unknown: Alton doesn't recognise it. */
export type StartupAdvice = 'keep' | 'optional' | 'unknown';

export interface ExplainedStartup extends StartupEntry {
  about: string;
  advice: StartupAdvice;
}

const KNOWN: Array<[RegExp, StartupAdvice, string]> = [
  [/securityhealth|windows ?defender/i, 'keep', 'Windows Security’s tray icon.'],
  [/rtkaud|realtek/i, 'keep', 'Your sound card’s helper: jacks and sound settings.'],
  [/tailscale/i, 'keep', 'Tailscale: your phone reaches this PC through it.'],
  [/^(arc|alton)\b|\\arc\.exe/i, 'keep', 'Alton itself.'],
  [/onedrive/i, 'optional', 'Syncs files to OneDrive. Keep it if you rely on that backup.'],
  [/steam/i, 'optional', 'Steam. It opens by itself when you start a game from it.'],
  [/epicgames/i, 'optional', 'Epic Games Launcher. Only needed when you play its games.'],
  [/eadm|eadesktop|ea ?desktop/i, 'optional', 'EA app. Only needed when you play its games.'],
  [/ubisoft|upc\.exe/i, 'optional', 'Ubisoft Connect. Only needed when you play its games.'],
  [/riot/i, 'optional', 'Riot’s launcher. Only needed when you play its games.'],
  [/galaxy/i, 'optional', 'GOG Galaxy. Only needed when you play its games.'],
  [/bluestacks/i, 'optional', 'BlueStacks (Android emulator). Open it when you need it.'],
  [/crosshair|mousex/i, 'optional', 'An on-screen crosshair or cursor app. Open it when you play.'],
  [/overwolf/i, 'optional', 'Overwolf (game overlays). Only needed for its apps.'],
  [
    /medal/i,
    'optional',
    'Medal records game clips. Keep it if you want clips saved without opening it.',
  ],
  [/grammarly/i, 'optional', 'Grammarly. Keep it if you want writing suggestions everywhere.'],
  [/sunjavaupdate|jusched/i, 'optional', 'Java’s update checker.'],
  [/norton|avast|avg|mcafee|bitdefender|kaspersky/i, 'keep', 'Your antivirus.'],
  [/lunar/i, 'optional', 'Lunar Client. Open it when you want to play.'],
  [/discord/i, 'optional', 'Discord. Keep it if you want messages as soon as you sign in.'],
  [/whatsapp/i, 'optional', 'WhatsApp. Keep it if you want messages straight away.'],
  [/spotify/i, 'optional', 'Spotify. Quick to open when you want it.'],
  [/teams/i, 'optional', 'Microsoft Teams. Not needed unless you use it for work.'],
  [/skype/i, 'optional', 'Skype. Rarely needed at start-up.'],
  [/edgeautolaunch|msedge/i, 'optional', 'Starts Edge in the background so it opens faster.'],
  [/opera/i, 'optional', 'Opera starting by itself.'],
  [/chrome/i, 'optional', 'Chrome starting in the background.'],
  [/adobe|acrobat|ccxprocess/i, 'optional', 'Adobe’s helper. Its apps start it when needed.'],
  [/razer|synapse/i, 'optional', 'Razer Synapse. Keep it for custom buttons or lighting.'],
  [/icue|corsair/i, 'optional', 'Corsair iCUE. Keep it for fan control or lighting.'],
  [/lghub|logitech/i, 'optional', 'Logitech G HUB. Keep it for custom buttons or lighting.'],
  [/openrgb/i, 'optional', 'OpenRGB. Alton needs it running to control your PC’s lights.'],
  [/armoury|asus/i, 'optional', 'ASUS software. Keep it for fan profiles or lighting.'],
  [/nvidia|nvbackend/i, 'keep', 'NVIDIA’s driver helper.'],
];

export function explainStartup(e: StartupEntry): ExplainedStartup {
  const hit = KNOWN.find(([re]) => re.test(e.name) || re.test(e.file));
  return hit
    ? { ...e, advice: hit[1], about: hit[2] }
    : {
        ...e,
        advice: 'unknown',
        about: `Not one Alton recognises (${e.file || 'no file name'}). Leave it unless you know it.`,
      };
}

/** "\"C:\\Apps\\Steam\\steam.exe\" -silent" → "steam.exe". */
export function programFile(command: string): string {
  const c = command.trim();
  const quoted = /^"([^"]+)"/.exec(c)?.[1];
  const path = quoted ?? /^(.*?\.(exe|lnk|bat|cmd|vbs))(\s|$)/i.exec(c)?.[1] ?? c.split(' ')[0];
  return (path ?? '').split(/[\\/]/).pop()?.slice(0, 80) ?? '';
}

export function parseStartup(json: string): StartupEntry[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json || '[]');
  } catch {
    return [];
  }
  return (Array.isArray(raw) ? raw : [raw])
    .filter(
      (x): x is { n: string; c?: string; e?: boolean; all?: boolean; k?: string; v?: string } =>
        !!x && typeof (x as { n?: unknown }).n === 'string',
    )
    .slice(0, 80)
    .map((x) => ({
      name: x.n.slice(0, 80),
      file: programFile(typeof x.c === 'string' ? x.c : ''),
      enabled: x.e !== false,
      everyone: x.all === true,
      kind: (KINDS.includes(x.k ?? '') ? x.k : 'Run') as StartupKind,
      key: typeof x.v === 'string' && x.v ? x.v : x.n,
    }));
}

/** The enabled entries Alton knows are fine to switch off. */
export const optionalStartup = (list: ExplainedStartup[]): ExplainedStartup[] =>
  list.filter((s) => s.enabled && s.advice === 'optional');

/** The one entry to switch, or why not. */
export function startupChange(
  list: ExplainedStartup[],
  name: string,
  on: boolean,
): { entry: ExplainedStartup } | { error: string } {
  const want = name.trim().toLowerCase();
  const exact = list.filter((s) => s.name.toLowerCase() === want);
  const hits = exact.length ? exact : list.filter((s) => s.name.toLowerCase().includes(want));
  if (!want || !hits.length)
    return { error: `Nothing that starts with Windows matches “${name}”.` };
  if (hits.length > 1) return { error: `Which one? ${hits.map((h) => h.name).join(', ')}.` };
  const entry = hits[0] as ExplainedStartup;
  if (entry.enabled === on) return { error: `${entry.name} is already ${on ? 'on' : 'off'}.` };
  if (!on && entry.advice === 'keep')
    return { error: `${entry.name} should stay on. ${entry.about}` };
  if (entry.everyone)
    return {
      error: `${entry.name} is set for every user of this PC, which needs administrator rights: switch it in Task Manager › Startup apps.`,
    };
  return { entry };
}

export interface Recyclable {
  path: string;
  size: number;
}

/** Only files the last check-up listed may be binned; anything else is refused by name. */
export function recycleChoice(
  listed: Recyclable[],
  asked: string[],
): { files: Recyclable[]; refused: string[] } {
  const files: Recyclable[] = [];
  const refused: string[] = [];
  for (const path of new Set(asked)) {
    const hit = listed.find((f) => f.path.toLowerCase() === path.toLowerCase());
    if (hit) files.push(hit);
    else refused.push(path);
  }
  return { files, refused };
}
