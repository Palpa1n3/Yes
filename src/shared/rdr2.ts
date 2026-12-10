/** Red Dead Redemption 2 modding (owner's request). RDR2 isn't modded like other games:
 *  - Script Hook RDR2 (ScriptHookRDR2.dll) plus an ASI loader (dinput8.dll, or version.dll)
 *    load *.asi script mods from the game folder.
 *  - Lenny's Mod Loader (vfs.asi plus the `lml` folder) loads file-replacement mods, one folder
 *    each under `lml`, often with an install.xml.
 *  - Mods must be off for Red Dead Online (ban risk), and a game update breaks Script Hook until
 *    it's updated.
 * Alton never deletes anything here: turning a mod off moves it into "Alton disabled mods"
 * in the game folder, and back again. Pure; tested in tests/rdr2.test.ts. */

export const RDR2_EXE = 'RDR2.exe';
export const RDR2_STEAM_ID = '1174180';
/** Where switched-off mods wait (inside the game folder, so moves are instant and safe). */
export const DISABLED_DIR = 'Alton disabled mods';
/** What "Ready for Online" moved, so "Mods back on" puts back exactly that. */
export const ONLINE_DIR = 'online';
export const ONLINE_MANIFEST = 'moved-for-online.json';

export type Rdr2Kind = 'core' | 'asi' | 'lml';

export interface Rdr2Mod {
  /** "asi:NativeTrainer.asi", "lml:Better Horses", "core:dinput8.dll". */
  id: string;
  kind: Rdr2Kind;
  name: string;
  /** The file or folder name. */
  file: string;
  enabled: boolean;
  /** What it does (core pieces) or what its install.xml says. */
  about?: string;
  version?: string;
  author?: string;
}

export interface Rdr2Status {
  found: boolean;
  dir: string;
  store: 'steam' | 'epic' | 'rockstar' | 'chosen' | null;
  running: boolean;
  /** Pieces present and switched on. */
  scriptHook: boolean;
  asiLoader: boolean;
  lml: boolean;
  /** RDR2.exe changed after Script Hook did: probably a game update Script Hook doesn't
   *  support yet. */
  scriptHookOutdated: boolean;
  /** Can Alton change files in the game folder? (Rockstar's installer often lets only
   *  administrators write there.) */
  writable: boolean;
  /** Mods are off because of "Ready for Online". */
  onlineReady: boolean;
  mods: Rdr2Mod[];
}

export interface Rdr2Result {
  ok: boolean;
  message: string;
}

/** The loader pieces in the game folder, and what each does. */
export const CORE_FILES: Record<string, string> = {
  'scripthookrdr2.dll': 'Script Hook RDR2: lets script mods (.asi) run',
  'dinput8.dll': 'ASI loader: loads the .asi files',
  // Newer Lenny's Mod Loader releases install as version.dll (no vfs.asi); it's also a common
  // name for ASI loaders, so it counts as both.
  'version.dll': 'Lenny’s Mod Loader (newer versions) or an ASI loader',
  'vfs.asi': 'Lenny’s Mod Loader: loads the mods in the lml folder',
};
const LOADER_NAMES = ['dinput8.dll', 'version.dll'];

/** Turn the game folder's top-level file names into its core pieces and .asi scripts. */
export function classifyRoot(files: string[], enabled = true): Rdr2Mod[] {
  const out: Rdr2Mod[] = [];
  for (const f of files) {
    const low = f.toLowerCase();
    if (low in CORE_FILES) {
      out.push({
        id: `core:${low}`,
        kind: 'core',
        name: f,
        file: f,
        enabled,
        about: CORE_FILES[low],
      });
    } else if (low.endsWith('.asi')) {
      out.push({ id: `asi:${f}`, kind: 'asi', name: f.replace(/\.asi$/i, ''), file: f, enabled });
    }
  }
  return out;
}

/** Name, author and version from an LML install.xml (missing ones left out). */
export function parseInstallXml(xml: string): { name?: string; author?: string; version?: string } {
  const tag = (t: string): string | undefined => {
    const m = new RegExp(`<${t}>\\s*([^<]{1,120}?)\\s*</${t}>`, 'i').exec(xml);
    return m?.[1]?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  };
  const out: { name?: string; author?: string; version?: string } = {};
  const name = tag('Name');
  const author = tag('Author');
  const version = tag('Version');
  if (name) out.name = name;
  if (author) out.author = author;
  if (version) out.version = version;
  return out;
}

/** The summary flags from the mod list. Lenny's Mod Loader is vfs.asi (older) or version.dll
 *  next to an lml folder (newer). */
export function summarise(
  mods: Rdr2Mod[],
  hasLmlFolder = false,
): Pick<Rdr2Status, 'scriptHook' | 'asiLoader' | 'lml'> {
  const on = (f: string): boolean =>
    mods.some((m) => m.kind === 'core' && m.enabled && m.file.toLowerCase() === f);
  return {
    scriptHook: on('scripthookrdr2.dll'),
    asiLoader: LOADER_NAMES.some(on),
    lml: on('vfs.asi') || (hasLmlFolder && on('version.dll')),
  };
}

/** LML's own folders inside lml (not mods): loose files it streams in or replaces. */
export const LML_SPECIAL: Record<string, string> = {
  stream: 'Loose files LML streams into the game',
  replace: 'Loose files LML swaps in',
};

/** What "Ready for Online" moves: every loader piece and script that's switched on (LML mods
 *  stop loading once vfs.asi is out, so their folders stay put). */
export function onlineMoves(mods: Rdr2Mod[]): Rdr2Mod[] {
  return mods.filter((m) => m.enabled && (m.kind === 'core' || m.kind === 'asi'));
}

/** A file or folder name that is safe to move (no paths, no tricks). */
export function safeName(name: string): boolean {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 200 &&
    !/[\\/:*?"<>|]/.test(name) &&
    name !== '.' &&
    name !== '..' &&
    name.toLowerCase() !== DISABLED_DIR.toLowerCase()
  );
}

export const NO_WRITE =
  'Windows only lets administrators change files in your RDR2 folder, so Alton can’t install or switch mods yet. Press “Let Alton manage mods here” (once).';

/** Plain-words warnings for the screen (and for Alton when asked). */
export function rdr2Warnings(s: Rdr2Status): string[] {
  const w: string[] = [];
  if (!s.found) return w;
  if (!s.writable) w.push(NO_WRITE);
  if (s.running) w.push('The game is running. Close it before changing mods.');
  if (s.scriptHookOutdated)
    w.push(
      'RDR2 was updated after your Script Hook RDR2. If script mods stop loading, Script Hook needs updating for this game version: “Set up a mod” below shows whether a newer one is out.',
    );
  const asi = s.mods.some((m) => m.kind === 'asi' && m.enabled);
  if (asi && !s.scriptHook)
    w.push('There are script mods but no Script Hook RDR2, so they won’t load.');
  if ((asi || s.lml) && !s.asiLoader)
    w.push('No ASI loader (dinput8.dll), so .asi mods won’t load.');
  const lmlMods = s.mods.some((m) => m.kind === 'lml' && m.enabled);
  if (lmlMods && !s.lml) w.push('There are LML mods but Lenny’s Mod Loader (vfs.asi) isn’t on.');
  if (!s.onlineReady && (s.scriptHook || s.lml || asi))
    w.push(
      'Mods are on. Use “Ready for Online” before playing Red Dead Online: mods there risk a ban.',
    );
  return w;
}

/** A mod unpacked and planned, waiting for the owner's yes (see main/services/rdr2-installer). */
export interface Rdr2Preview {
  id: string;
  name: string;
  kind: 'asi' | 'lml' | 'mixed' | 'unknown';
  files: string[];
  replaces: string[];
  /** Which mod Alton set up each replaced file came from. */
  owners?: Record<string, string>;
  skipped: Array<{ path: string; why: string }>;
  hints: string[];
  missing: string[];
  source: string;
  problem?: string;
  /** Files already there with exactly the same contents. */
  same: string[];
}
export interface Rdr2Prepared {
  result: Rdr2Result;
  preview?: Rdr2Preview;
}
export interface Rdr2Installed {
  name: string;
  at: number;
  source: string;
  /** Where it came from, for update checks. */
  modId?: number;
  repo?: string;
  version?: string;
  files: string[];
  replaced: Array<{ to: string; backup: string }>;
}

export interface ScriptHookInfo {
  installed: string | null;
  latest: string | null;
  released: string;
  newer: boolean;
}

/* ── A list of mods / updates being set up (main/services/rdr2-batch.ts) ── */

export type BatchState =
  | 'looking'
  | 'found'
  | 'unsure'
  | 'not-found'
  | 'have'
  | 'update'
  | 'choice'
  | 'by-hand'
  | 'getting'
  | 'waiting-download'
  | 'ready'
  | 'installed'
  | 'failed'
  | 'skipped';

export interface BatchItem {
  key: string;
  text: string;
  scriptHook: boolean;
  /** Items from "A or B" lines share a group; only one of them is set up. */
  group: number;
  state: BatchState;
  match: import('./rdr2-install').ModHit | null;
  others: import('./rdr2-install').ModHit[];
  /** Link to get it by hand (sites Alton doesn't download from). */
  link?: string;
  /** What's installed now, and the newest version out. */
  have?: string;
  latest?: string;
  preview?: Rdr2Preview;
  message?: string;
}

export interface BatchView {
  items: BatchItem[];
  running: boolean;
  premium: boolean | null;
  /** What this batch is: a list to set up, or updates for what's installed. */
  mode: 'list' | 'updates';
}
