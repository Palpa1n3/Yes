/** Sons of the Forest mods, the way RedLoader (the game's mod loader) lays them out:
 *  - The loader itself is `_RedLoader/` plus `version.dll` and `doorstop_config.ini` next to the
 *    game. Alton only reports on these; it never moves them.
 *  - Each mod is `Mods/<id>.dll` with a `Mods/<id>/` folder holding `manifest.json` (id, name,
 *    author, version, description, type "Mod" or "Library", dependencies, url) and its files.
 *  - `_RedLoader/Latest.log` is the last start's log; "Could not load file or assembly 'X'" means
 *    a mod needs X and X isn't there.
 *  Pure; tested in tests/sotf.test.ts. */

export const SOTF_STEAM_ID = '1326470';
export const SOTF_DOMAIN = 'sonsoftheforest';
export const SOTF_EXE = 'SonsOfTheForest.exe';
/** Where switched-off mods go (inside the game folder, so moving them is instant). */
export const SOTF_OFF_DIR = 'Alton switched-off mods';

export interface SotfMod {
  id: string;
  name: string;
  author: string;
  version: string;
  description: string;
  /** "Mod", or "Library" (something other mods need). */
  type: string;
  dependencies: string[];
  /** A web page for the mod (only https Nexus, GitHub or sotf-mods.com links are kept). */
  url: string;
  on: boolean;
  hasDll: boolean;
  /** The .dll's name without .dll (usually the same as id). */
  file: string;
}

export interface SotfStatus {
  found: boolean;
  dir: string;
  store: 'steam' | 'chosen' | null;
  running: boolean;
  /** RedLoader is in place (its folder and version.dll). */
  loader: boolean;
  mods: SotfMod[];
  /** Mods each missing thing is needed by (from the manifests and the last log). */
  missing: Array<{ id: string; by: string[] }>;
  /** Mod folders whose .dll is gone (left behind; harmless). */
  leftovers: string[];
  /** When the game last started with RedLoader (the log's time), or 0. */
  lastStart: number;
  /** Alton can move files in the Mods folder. */
  canWrite: boolean;
}

const SAFE_URL = /^https:\/\/(www\.)?(nexusmods\.com|github\.com|sotf-mods\.com)\//i;

/** Read a manifest.json (untrusted text from a mod) into the parts Alton shows. */
export function parseManifest(
  text: string,
  fallbackId: string,
): Omit<SotfMod, 'on' | 'hasDll' | 'file'> {
  let j: Record<string, unknown> = {};
  try {
    const v: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (v && typeof v === 'object' && !Array.isArray(v)) j = v as Record<string, unknown>;
  } catch {
    /* not JSON: fall back to the file name */
  }
  const s = (k: string, max = 300): string =>
    typeof j[k] === 'string' ? (j[k] as string).trim().slice(0, max) : '';
  const id = s('id', 80) || fallbackId;
  const url = s('url', 300);
  return {
    id,
    name: s('name', 80) || id,
    author: s('author', 80),
    version: s('version', 30),
    description: s('description', 400),
    type: s('type', 20) || 'Mod',
    dependencies: Array.isArray(j['dependencies'])
      ? (j['dependencies'] as unknown[])
          .filter((d): d is string => typeof d === 'string' && !!d.trim())
          .map((d) => d.trim().slice(0, 80))
          .slice(0, 30)
      : [],
    url: SAFE_URL.test(url) ? url : '',
  };
}

/** The assemblies RedLoader couldn't find on the last start (each listed once). */
export function parseRedLoaderLog(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/Could not load file or assembly '([^',]+)/g))
    if (m[1]) out.add(m[1].trim());
  return [...out];
}

/** What switched-on mods need that no switched-on mod provides, and who needs it. */
export function missingDependencies(
  mods: SotfMod[],
  fromLog: string[] = [],
): Array<{ id: string; by: string[] }> {
  const on = mods.filter((m) => m.on && m.hasDll);
  const have = new Set(on.map((m) => m.id.toLowerCase()));
  const need = new Map<string, Set<string>>();
  const add = (id: string, by?: string): void => {
    if (have.has(id.toLowerCase())) return;
    const key = [...need.keys()].find((k) => k.toLowerCase() === id.toLowerCase()) ?? id;
    const set = need.get(key) ?? new Set<string>();
    if (by) set.add(by);
    need.set(key, set);
  };
  for (const m of on) for (const d of m.dependencies) add(d, m.name);
  // The log can name things no manifest declared; only count ones that look like a mod (the
  // game's own and .NET's assemblies show up in other errors).
  for (const a of fromLog)
    if (!/^(System|Microsoft|Unity|Il2Cpp|Assembly-CSharp|Sons|mscorlib|netstandard)/i.test(a))
      add(a);
  return [...need].map(([id, by]) => ({ id, by: [...by].sort() }));
}

/** Switched-on mods that need this one (to warn before switching it off). */
export function dependentsOf(mods: SotfMod[], id: string): string[] {
  const low = id.toLowerCase();
  return mods
    .filter((m) => m.on && m.dependencies.some((d) => d.toLowerCase() === low))
    .map((m) => m.name)
    .sort();
}

export interface SotfIssue {
  level: 'problem' | 'warning' | 'ok';
  text: string;
  /** A Nexus search for a missing mod. */
  find?: string;
}

/** What's wrong, in plain words, most important first. */
export function sotfIssues(s: SotfStatus): SotfIssue[] {
  const out: SotfIssue[] = [];
  if (!s.loader)
    out.push({
      level: 'problem',
      text: 'RedLoader (the mod loader) isn’t installed, so none of these mods load. Get it from its Nexus page and unzip it into the game folder.',
      find: 'RedLoader',
    });
  for (const m of s.missing)
    out.push({
      level: 'problem',
      text: m.by.length
        ? `${m.by.join(' and ')} need${m.by.length === 1 ? 's' : ''} “${m.id}”, which isn’t installed, so ${m.by.length === 1 ? 'it doesn’t' : 'they don’t'} work. Install ${m.id}, or switch ${m.by.length === 1 ? 'it' : 'them'} off.`
        : `The last start couldn’t find “${m.id}”. A mod needs it; installing it should fix that.`,
      find: m.id,
    });
  if (s.leftovers.length)
    out.push({
      level: 'warning',
      text: `Leftover folder${s.leftovers.length === 1 ? '' : 's'} without a mod file: ${s.leftovers.join(', ')}. Harmless; the mod was probably removed.`,
    });
  if (!s.canWrite)
    out.push({
      level: 'warning',
      text: 'Alton can’t move files in the Mods folder, so switching mods on and off won’t work.',
    });
  if (!out.length)
    out.push({ level: 'ok', text: 'Everything your mods need is there. Nothing to fix.' });
  return out;
}

/* ── Installing (planned here, done by services/sotf-installer.ts) ── */

/** Nexus's number for the game (from its GraphQL `game(domainName:"sonsoftheforest")`). */
export const SOTF_GAME_ID = 5165;

/** RedLoader itself: an archive with these is the loader, not a mod, and is set up by hand. */
export const isLoaderFile = (path: string): boolean =>
  /(^|\/)(_redloader\/|version\.dll$|doorstop_config\.ini$|winhttp\.dll$)/i.test(path);

export interface SotfPlan {
  /** Mod .dll names (without .dll) the archive installs. */
  ids: string[];
  /** Archive path → path under the game folder (always inside Mods/). */
  placements: Array<{ from: string; to: string }>;
  skipped: Array<{ path: string; why: string }>;
  problem?: string;
}

/** Where an archive's files go. RedLoader mods ship as `Mods/<id>.dll` + `Mods/<id>/…`, or the
 *  same without the `Mods/` folder, sometimes inside one wrapper folder. Everything placed goes
 *  under Mods/; anything else is listed as skipped. Nothing outside Mods/ is ever written. */
export function planSotfInstall(files: string[], archive: string): SotfPlan {
  const clean = files
    .map((f) => f.replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter((f) => f && !f.endsWith('/'));
  const bad = clean.find(
    (f) => f.startsWith('/') || /^[a-z]:/i.test(f) || f.split('/').includes('..'),
  );
  if (bad)
    return {
      ids: [],
      placements: [],
      skipped: [],
      problem: `${archive} has an unsafe path in it (${bad}), so Alton won’t install it.`,
    };
  if (clean.some(isLoaderFile))
    return {
      ids: [],
      placements: [],
      skipped: [],
      problem: `${archive} is (or contains) RedLoader itself. Set the loader up by hand from its own instructions.`,
    };
  // The "mods root": a Mods/ folder if there is one, else the shallowest folder holding a .dll.
  const modsDir = clean
    .map((f) => /^(.*?(?:^|\/)mods\/)/i.exec(f)?.[1])
    .filter((x): x is string => !!x)
    .sort((a, b) => a.length - b.length)[0];
  let root = modsDir ?? '';
  if (!modsDir) {
    const dlls = clean.filter((f) => /\.dll$/i.test(f));
    const depth = (f: string): number => f.split('/').length;
    const top = dlls.sort((a, b) => depth(a) - depth(b))[0];
    if (!top)
      return {
        ids: [],
        placements: [],
        skipped: [],
        problem: `${archive} has no mod file (.dll) in it, so it isn’t a RedLoader mod. Check its page for how to install it.`,
      };
    root = top.includes('/') ? top.slice(0, top.lastIndexOf('/') + 1) : '';
  }
  const ids = clean
    .filter((f) => f.startsWith(root) && /\.dll$/i.test(f) && !f.slice(root.length).includes('/'))
    .map((f) => f.slice(root.length, -4));
  if (!ids.length)
    return {
      ids: [],
      placements: [],
      skipped: [],
      problem: `${archive} has no mod file (.dll) where RedLoader looks, so Alton can’t tell how to install it.`,
    };
  const placements: SotfPlan['placements'] = [];
  const skipped: SotfPlan['skipped'] = [];
  for (const f of clean) {
    if (f.startsWith(root)) placements.push({ from: f, to: `Mods/${f.slice(root.length)}` });
    else
      skipped.push({
        path: f,
        why: /readme|\.txt$|\.md$/i.test(f) ? 'a readme' : 'outside the mod’s folder',
      });
  }
  return { ids, placements, skipped };
}
