/** Clean Mods (Stage J): sort a game folder's files into mod / likely mod / unknown / game file /
 *  your data, so mod leftovers can be moved into quarantine (never deleted). Only "mod" and
 *  "likely mod" files can ever be moved: unknown files, the game's own files and your data are
 *  protected, and the check is repeated in main before anything moves. Pure rules, no disk. */

export type FileKind = 'mod' | 'likely' | 'unknown' | 'game' | 'yours';

export const KIND_LABEL: Record<FileKind, string> = {
  mod: 'Mod',
  likely: 'Likely a mod',
  unknown: 'Unknown',
  game: 'Game file',
  yours: 'Your data',
};

/** Only these can be moved to quarantine. */
export const MOVABLE: FileKind[] = ['mod', 'likely'];
export const isMovable = (k: FileKind): boolean => MOVABLE.includes(k);

export interface CleanFile {
  /** Relative to the game folder, forward slashes. */
  path: string;
  size: number;
  kind: FileKind;
  why: string;
}

export interface CleanScan {
  ok: boolean;
  message: string;
  gameKey: string;
  gameName: string;
  dir: string;
  files: CleanFile[];
  counts: Record<FileKind, number>;
  /** The folder had more files than were looked at. */
  truncated: boolean;
  /** Files of the game that are mods are moved only when the game isn't running. */
  supported: boolean;
}

export interface CleanGame {
  key: string;
  name: string;
  dir: string;
  /** Clean Mods knows this game's folder layout. */
  supported: boolean;
}

export interface CleanResult {
  ok: boolean;
  message: string;
}

/** The first check: what would be moved. `token` is needed for the second. */
export interface CleanPrepared extends CleanResult {
  token?: string;
  gameName?: string;
  files: Array<{ path: string; size: number; kind: FileKind }>;
  totalMB?: number;
}

export interface QuarantineBatch {
  id: string;
  at: number;
  gameKey: string;
  gameName: string;
  dir: string;
  files: Array<{ path: string; size: number }>;
  restoredAt?: number;
  /** Files that couldn't go back (something new was there). */
  notRestored?: string[];
}

export const emptyCounts = (): Record<FileKind, number> => ({
  mod: 0,
  likely: 0,
  unknown: 0,
  game: 0,
  yours: 0,
});

interface Rule {
  test: RegExp;
  kind: FileKind;
  why: string;
}

const YOURS: Rule[] = [
  {
    test: /(^|\/)(saves?|savegames?|screenshots?|my games)(\/|$)/,
    kind: 'yours',
    why: 'Saves or screenshots',
  },
  { test: /\.(sav|save|ess|fos|bak)$/, kind: 'yours', why: 'A save file' },
];

const RULES: Array<{ game: RegExp; rules: Rule[] }> = [
  {
    game: /cyberpunk 2077/i,
    rules: [
      { test: /^archive\/pc\/(content|ep1)\//, kind: 'game', why: 'The game’s own archives' },
      {
        test: /^(engine|r6\/(cache|config|storages|audioconfig))\//,
        kind: 'game',
        why: 'The game’s own files',
      },
      { test: /^bin\/x64\/[^/]+\.exe$/, kind: 'game', why: 'The game’s program' },
      { test: /^archive\/pc\/mod\//, kind: 'mod', why: 'In the game’s mod archive folder' },
      { test: /^red4ext\//, kind: 'mod', why: 'RED4ext (a mod loader) and its plugins' },
      {
        test: /^bin\/x64\/plugins\//,
        kind: 'mod',
        why: 'In the plugins folder (Cyber Engine Tweaks and others)',
      },
      {
        test: /^bin\/x64\/(version|winmm|dinput8)\.dll$/,
        kind: 'likely',
        why: 'A mod loader’s stand-in DLL',
      },
      {
        test: /^r6\/(scripts|tweaks|inputs)\//,
        kind: 'likely',
        why: 'In a mod scripts or tweaks folder',
      },
      { test: /^mods\//, kind: 'likely', why: 'In the mods folder' },
    ],
  },
  {
    game: /skyrim/i,
    rules: [
      {
        test: /^data\/(skyrim|update|dawnguard|hearthfires|dragonborn)\.esm$/,
        kind: 'game',
        why: 'A base game master file',
      },
      {
        test: /^data\/cc[a-z]{2,}\d+[^/]*\.(esm|esl|bsa|cdx)$/,
        kind: 'game',
        why: 'Creation Club content',
      },
      {
        test: /^data\/(skyrim - [^/]*|update|dawnguard|dragonborn|hearthfires)\.bsa$/,
        kind: 'game',
        why: 'A base game archive',
      },
      { test: /^data\/(video|strings)\//, kind: 'game', why: 'The game’s own files' },
      { test: /^skse64_[^/]*$/, kind: 'mod', why: 'Skyrim Script Extender' },
      {
        test: /^[^/]+\.exe$/,
        kind: 'game',
        why: 'A program (the game, its launcher or a mod tool)',
      },
      { test: /^data\/skse\//, kind: 'mod', why: 'In the SKSE folder' },
      {
        test: /^(enbseries\/|enblocal\.ini$|enbseries\.ini$|d3d11\.dll$|d3dcompiler_46e\.dll$)/,
        kind: 'likely',
        why: 'ENB graphics mod files',
      },
      {
        test: /^data\/[^/]+\.(esp|esl|esm|bsa)$/,
        kind: 'likely',
        why: 'A plugin or archive that isn’t part of the base game',
      },
      {
        test: /^data\/(meshes|textures|sound|interface|music|seq|source|scripts|shadersfx|grass|lodsettings|netscriptframework|calientetools)\//,
        kind: 'likely',
        why: 'Loose files in a game data folder (the base game keeps these in archives)',
      },
    ],
  },
  {
    game: /red dead redemption 2/i,
    rules: [
      { test: /^[^/]+\.rpf$/, kind: 'game', why: 'The game’s own archives' },
      { test: /^x64\//, kind: 'game', why: 'The game’s own archives' },
      { test: /^[^/]+\.exe$/, kind: 'game', why: 'A program' },
      {
        test: /^(scripthookrdr2\.dll|dinput8\.dll|install\.xml)$/,
        kind: 'mod',
        why: 'Script Hook or Lenny’s Mod Loader',
      },
      { test: /^[^/]+\.asi$/, kind: 'mod', why: 'A script plugin' },
      { test: /^lml\//, kind: 'mod', why: 'In the mod loader’s folder' },
      { test: /^(mods?|scripts)\//, kind: 'likely', why: 'In a mods or scripts folder' },
    ],
  },
  {
    game: /sons of the forest/i,
    rules: [
      { test: /^sonsoftheforest\.exe$/, kind: 'game', why: 'The game’s program' },
      { test: /^mods\//, kind: 'mod', why: 'In the mods folder' },
      {
        test: /^(_?redloader|userdata|userlibs)(\/|$)/,
        kind: 'mod',
        why: 'RedLoader and its files',
      },
      { test: /^(version|winhttp)\.dll$/, kind: 'likely', why: 'A mod loader’s stand-in DLL' },
    ],
  },
];

/** Does Clean Mods know this game's layout? */
export const isCleanSupported = (gameName: string): boolean =>
  RULES.some((r) => r.game.test(gameName));

/** Sorts one file (path relative to the game folder). `recorded`: paths Alton itself installed. */
export function classify(
  gameName: string,
  rel: string,
  recorded: ReadonlySet<string> = new Set(),
): { kind: FileKind; why: string } {
  const p = rel.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  for (const r of YOURS) if (r.test.test(p)) return { kind: r.kind, why: r.why };
  if (recorded.has(p)) return { kind: 'mod', why: 'Installed by Alton' };
  const set = RULES.find((x) => x.game.test(gameName));
  if (set) for (const r of set.rules) if (r.test.test(p)) return { kind: r.kind, why: r.why };
  return { kind: 'unknown', why: 'Alton doesn’t know this file, so it’s left alone' };
}
