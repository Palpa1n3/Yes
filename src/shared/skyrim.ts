/** Skyrim Special Edition modding (owner: "I don't know how to mod it, I'd love Alton to").
 *  How Skyrim is modded, in short:
 *  - Mods are files in the game's Data folder: plugins (.esp/.esm/.esl, switched on in
 *    plugins.txt), archives (.bsa) and loose files. Vortex keeps each mod in its own folder and
 *    "deploys" them into Data (links), so nothing works until it has deployed.
 *  - SKSE (the Script Extender) is needed by most bigger mods. Its plugins are DLLs in
 *    Data/SKSE/Plugins, and the game must be started with skse64_loader.exe.
 *  - Address Library must match the game's exact version, or SKSE plugins fail.
 *  - Crash loggers write a log after a crash naming the mods involved.
 *  Alton works WITH Vortex (it handles installers with choices, load order and deployment):
 *  it reads what's installed, explains problems, gets mods for Vortex to install, and starts
 *  the game through SKSE. Pure; tested in tests/skyrim.test.ts. */

export const SKYRIM_SE_STEAM_ID = '489830';
export const SKYRIM_DOMAIN = 'skyrimspecialedition';
/** Nexus's number for Skyrim Special Edition (GraphQL look-ups by mod number need it). */
export const SKYRIM_GAME_ID = 1704;
/** Skyrim Script Extender (SKSE64) on Nexus. */
export const SKSE_NEXUS_ID = 30379;

/** The game's own plugins (not mods). */
const VANILLA =
  /^(skyrim|update|dawnguard|hearthfires|dragonborn)\.esm$|^cc[a-z]{3}sse\d{3}-.*\.es[lmp]$|^_resourcepack\.esl$/i;
export const isVanillaPlugin = (name: string): boolean => VANILLA.test(name);

export interface StagedMod {
  /** Vortex's folder name. */
  folder: string;
  name: string;
  modId: number | null;
  version: string;
  /** From a Nexus Collection (Vortex's "collection_…" folders). */
  collection: boolean;
  /** Has SKSE plugins (needs SKSE). */
  skse: boolean;
}

export interface CrashSummary {
  file: string;
  at: number;
  /** "EXCEPTION_ACCESS_VIOLATION" and the like. */
  error: string;
  /** Mod files the log points at, most likely first. */
  suspects: string[];
}

export interface SkyrimStatus {
  found: boolean;
  dir: string;
  store: 'steam' | 'gog' | 'chosen' | null;
  /** SkyrimSE.exe's version ("1.7.104.0"). */
  version: string;
  running: boolean;
  vortex: {
    installed: boolean;
    running: boolean;
    /** Mods Vortex has stored for Skyrim. */
    staged: StagedMod[];
  };
  /** Mod plugins actually in the game's Data folder. */
  dataPlugins: string[];
  /** Plugins switched on in plugins.txt. */
  activePlugins: string[];
  /** Switched on but not in Data (not deployed, or removed). */
  missingPlugins: string[];
  /** Vortex has put mods into the game. */
  deployed: boolean;
  skse: { installed: boolean; version: string };
  /** Address Library's game version, from Vortex's folder name ("1.7.104.0"), or ''. */
  addressLibrary: string;
  crashes: CrashSummary[];
  /** SKSE plugins that refused to load last time (from skse64.log), with their Vortex mod. */
  pluginProblems: PluginProblem[];
}

export interface SkyrimIssue {
  level: 'problem' | 'warning' | 'ok';
  text: string;
  /** What Alton can do about it, if anything. */
  fix?: 'get-skse' | 'open-vortex' | 'play' | 'fix-plugins';
}

/** Vortex's mod folder names: "Engine Fixes 7.0.21 beta for Skyrim AE 1.7.99 17230 7.0.21
 *  2026-08-24T16-52Z vlGiB9OkV" (newer) or "MfgFix-11669-1-6-1-1664520342" (archive name). */
export function parseVortexFolder(folder: string): StagedMod {
  const base = { folder, collection: /^collection_/i.test(folder), skse: false };
  const newer = /^(.*?) (\d{1,7}) (\S+) \d{4}-\d{2}-\d{2}T\d{2}-\d{2}Z \w+$/.exec(folder);
  if (newer?.[1] && newer[2])
    return { ...base, name: newer[1], modId: Number(newer[2]), version: newer[3] ?? '' };
  // "Name-modId-version-timestamp" (versions may have letters: "4-1-5f")…
  const older = /^(.*?)-(\d{1,7})-((?:[\da-z]+-)*[\da-z]+)-(\d{9,})$/i.exec(folder);
  // …or "Name-modId-version" with no timestamp ("UIExtensions v1-2-0-17561-1-2-0").
  const bare = older ? null : /^(.*)-(\d{3,7})-((?:\d+-)*\d+)$/.exec(folder);
  const m = older ?? bare;
  if (m?.[1] && m[2])
    return {
      ...base,
      name: m[1],
      modId: Number(m[2]),
      // "1-6-1" → "1.6.1"
      version: (m[3] ?? '').replace(/-/g, '.'),
    };
  return {
    ...base,
    name: folder.replace(/^collection_/i, 'Collection '),
    modId: null,
    version: '',
  };
}

/** Plugins switched on in plugins.txt ("*Name.esp"; comments and off ones skipped). */
export function activeFromPluginsTxt(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('*') && /\.es[lmp]$/i.test(l))
    .map((l) => l.slice(1).trim());
}

/** The game version Address Library was made for, from its Vortex folder name. */
export function addressLibraryFor(staged: StagedMod[]): string {
  const al = staged.find((m) => /address library/i.test(m.name));
  return /\((\d+\.\d+\.\d+(?:\.\d+)?)\)/.exec(al?.name ?? '')?.[1] ?? '';
}

const sameVersion = (a: string, b: string): boolean => {
  const n = (v: string): string => v.split('.').slice(0, 3).join('.');
  return !!a && !!b && n(a) === n(b);
};

/** A crash log (Crash Logger / NetScriptFramework style): the error and the mods it names. */
export function parseCrashLog(text: string, file: string, at: number): CrashSummary {
  const error =
    /Unhandled (?:native )?exception "?([A-Z_]+)"?/i.exec(text)?.[1] ??
    /(EXCEPTION_[A-Z_]+)/.exec(text)?.[1] ??
    'Crash';
  const count = new Map<string, number>();
  const bump = (k: string, w: number): void => {
    count.set(k, (count.get(k) ?? 0) + w);
  };
  // The call stack's DLLs (not Windows' or the game's own), weighted by how high they appear.
  const stack =
    /PROBABLE CALL STACK:([\s\S]{0,6000}?)(?:\n\s*\n|REGISTERS:)/i.exec(text)?.[1] ?? '';
  stack
    .split(/\r?\n/)
    .slice(0, 20)
    .forEach((line, i) => {
      const dll = /([\w.-]+\.dll)\+/i.exec(line)?.[1]?.trim();
      if (
        dll &&
        !/^(kernel(base|32)|ntdll|ucrtbase|msvcp|vcruntime|d3d|dxgi|nvwgf|amdxx|user32|win32u|skyrimse|steam_api|skse64_\d)/i.test(
          dll,
        )
      )
        bump(dll, 20 - i);
    });
  // Plugins named among the objects involved.
  for (const m of text.matchAll(/File:\s*"([^"]+\.es[lmp])"/gi)) {
    const f = m[1] ?? '';
    if (f && !isVanillaPlugin(f)) bump(f, 3);
  }
  const suspects = [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .slice(0, 5);
  return { file, at, error, suspects };
}

/** What's wrong (or right), in plain words, most important first. */
export function skyrimIssues(s: SkyrimStatus): SkyrimIssue[] {
  if (!s.found) return [{ level: 'problem', text: 'I can’t find Skyrim Special Edition.' }];
  const out: SkyrimIssue[] = [];
  const mods = s.vortex.staged.filter((m) => !m.collection);
  const needSkse =
    mods.some((m) => m.skse) ||
    mods.some((m) => /skse|address library|engine fixes|skyui/i.test(m.name));
  if (!s.vortex.installed && !mods.length)
    out.push({
      level: 'warning',
      text: 'No mod manager yet. Alton sets mods up through Vortex (free, from Nexus): install it first, then come back.',
    });
  if (mods.length && !s.deployed)
    out.push({
      level: 'problem',
      text: `Vortex has ${mods.length} mods stored, but they aren’t in the game yet. In Vortex, let it finish installing, then press “Deploy” (Mods page), and they’ll load.`,
      fix: 'open-vortex',
    });
  if (needSkse && !s.skse.installed)
    out.push({
      level: 'problem',
      text: 'SKSE (the Script Extender) isn’t installed, and your mods need it. Alton can get it from Nexus.',
      fix: 'get-skse',
    });
  if (s.addressLibrary && s.version && !sameVersion(s.addressLibrary, s.version))
    out.push({
      level: 'problem',
      text: `Address Library is for game version ${s.addressLibrary}, but your Skyrim is ${s.version}. SKSE mods will fail until it matches: update Address Library.`,
    });
  if (s.deployed && s.missingPlugins.length)
    out.push({
      level: 'warning',
      text: `${s.missingPlugins.length} plugin${s.missingPlugins.length === 1 ? ' is' : 's are'} switched on but missing (${s.missingPlugins.slice(0, 3).join(', ')}${s.missingPlugins.length > 3 ? '…' : ''}). Deploy again in Vortex.`,
      fix: 'open-vortex',
    });
  if (s.pluginProblems.length)
    out.push({
      level: 'problem',
      text: `${s.pluginProblems.length} SKSE plugin${s.pluginProblems.length === 1 ? '' : 's'} didn’t load last time (made for another game version): ${s.pluginProblems
        .map((p) => p.mod?.name ?? p.title)
        .slice(0, 4)
        .join(', ')}${s.pluginProblems.length > 4 ? '…' : ''}. What to do for each is below.`,
    });
  const last = s.crashes[0];
  if (last)
    out.push({
      level: 'warning',
      text: `Last crash (${new Date(last.at).toLocaleString('en-GB')}): ${last.error}${last.suspects.length ? `. Most likely involved: ${last.suspects.slice(0, 3).join(', ')}` : ''}.`,
    });
  if (s.skse.installed)
    out.push({
      level: 'ok',
      text: 'Start Skyrim with “Play with mods” (through SKSE). Starting it from Steam skips SKSE and its mods.',
      fix: 'play',
    });
  if (!out.some((i) => i.level !== 'ok'))
    out.unshift({
      level: 'ok',
      text: mods.length ? 'Everything looks set up.' : 'Skyrim is ready for mods.',
    });
  return out;
}

/* ── SKSE plugins that don't work with this game version (owner: "allow Alton to edit my mods,
 *    disabling and fixing things") ── */

export interface PluginProblem {
  dll: string;
  /** The plugin's own name, as SKSE reports it. */
  title: string;
  /** "game": made for another game version; "address-library": needs rebuilding by its author. */
  reason: 'game' | 'address-library' | 'other';
  /** The Vortex mod it came from (folder name, name, Nexus number, version). */
  mod?: { folder: string; name: string; modId: number | null; version: string };
  /** A newer version on Nexus that might fix it ('' if none or unknown). */
  newer?: string;
}

/** One mod whose SKSE plugins won't load, and what fixing it would mean. */
export interface PluginFix {
  folder: string;
  name: string;
  modId: number | null;
  version: string;
  /** Newest on Nexus ('' if unknown). */
  latest: string;
  /** A newer version exists: updating may fix it. */
  canUpdate: boolean;
  dlls: string[];
  reason: PluginProblem['reason'];
  /** The mod has its own game plugins (.esp/.esm/.esl): switching it off mid-playthrough can
   *  damage saves. */
  hasGamePlugins: boolean;
  /** Plain words about what to do. */
  advice: string;
}

/** What to tell the owner about one mod (pure, so it's tested). */
export function pluginAdvice(f: Omit<PluginFix, 'advice'>): string {
  if (f.canUpdate) return `Version ${f.latest} is out on Nexus and may fix it: update it.`;
  const why =
    f.reason === 'address-library'
      ? 'Its author needs to rebuild it for the new Address Library, and there’s no newer version yet.'
      : 'It was made for an older Skyrim, and there’s no newer version on Nexus yet.';
  return f.hasGamePlugins
    ? `${why} The rest of the mod still works without these DLLs; only the warning is a nuisance. Switching the whole mod off mid-playthrough can damage saves, so only do that on a new game.`
    : `${why} It has no game plugins of its own, so switching it off is safe (unless another mod needs it).`;
}

/** SKSE's own log (skse64.log): every plugin it refused to load, and why. */
export function parseSksePluginLog(text: string): PluginProblem[] {
  const out: PluginProblem[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const m =
      /^plugin\s+(\S+\.dll)\s+\((.*?)\)\s+(disabled, incompatible with current version of the game|must be recompiled for new address library|disabled[^0-9]*|couldn't load[^0-9]*)/i.exec(
        line.trim(),
      );
    if (!m?.[1] || seen.has(m[1].toLowerCase())) continue;
    seen.add(m[1].toLowerCase());
    // "(00000001 DP_Extender - Dynamic Potions Extender (by egocarib) 00000002)" → the middle.
    const title = (m[2] ?? '')
      .replace(/^[0-9A-F]{8}\s+/i, '')
      .replace(/\s+[0-9A-F]{8}$/i, '')
      .trim();
    const why = (m[3] ?? '').toLowerCase();
    out.push({
      dll: m[1],
      title: title || m[1],
      reason: why.includes('address library')
        ? 'address-library'
        : why.includes('incompatible')
          ? 'game'
          : 'other',
    });
  }
  return out;
}

/** Which Vortex mod put each DLL into the game, from Vortex's deployment record. */
export function dllSources(deploymentJson: string): Map<string, string> {
  const out = new Map<string, string>();
  try {
    const j = JSON.parse(deploymentJson) as {
      files?: Array<{ relPath?: string; source?: string }>;
    };
    for (const f of j.files ?? []) {
      const rel = String(f.relPath ?? '').replace(/\//g, '\\');
      const m = /^skse\\plugins\\([^\\]+\.dll)$/i.exec(rel);
      if (m?.[1] && f.source) out.set(m[1].toLowerCase(), String(f.source));
    }
  } catch {
    /* not a deployment record */
  }
  return out;
}
