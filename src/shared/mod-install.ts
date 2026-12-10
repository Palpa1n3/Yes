/** Install plans (Stage H2b): before anything in a game changes, the owner sees where a
 *  downloaded mod would go and why, what it adds, what it would replace (kept, never
 *  overwritten), what's skipped (programs and scripts are never copied or run), what it needs,
 *  and how to undo it. Nothing happens until they press Install. */

/** How a game's mods are installed (EXPANSION-PLAN.md §3.3, decision 5). */
export type InstallRoute =
  /** Red Dead's own mod tool (Script Hook / LML layout, its own records). */
  | 'rdr2'
  /** Sons of the Forest's own mod tool (RedLoader Mods folder). */
  | 'sotf'
  /** A Minecraft profile's mods folder. */
  | 'minecraft'
  /** Vortex looks after this game: add the file in Vortex. */
  | 'vortex'
  /** Any other game: into a folder the owner picks inside the game's folder. */
  | 'folder';

export interface InstallChoice {
  id: string;
  label: string;
  /** A short note ("Fabric 1.21.1, matches"). */
  note?: string;
  /** Suggested (best match). */
  best?: boolean;
}

export interface ModInstallPlan {
  id: string;
  downloadId: string;
  gameName: string;
  route: InstallRoute;
  name: string;
  /** Where it goes, in words, and the folder. */
  where: string;
  /** Why there: "Red Dead's mod layout", "You chose this folder", "These folders are already in
   *  the game: archive, r6". */
  why: string;
  files: string[];
  /** Files already there that would be moved aside (kept) first. */
  replaces: string[];
  /** Which installed mod each replaced file came from (a file not listed isn't from a mod
   *  Alton installed). Left out when Alton doesn't keep that record for the game. */
  owners?: Record<string, string>;
  /** Files already there with exactly the same contents. */
  same: string[];
  /** An update: the older version's files the new one doesn't have (moved aside, kept). */
  older?: string[];
  skipped: Array<{ path: string; why: string }>;
  /** Other mods it needs that aren't installed. */
  missing: string[];
  hints: string[];
  /** Where the file came from and how it was checked. */
  source: string;
  /** How to undo it. */
  undo: string;
  /** Choices still to make (a Minecraft profile). */
  choices?: InstallChoice[];
  chosen?: string;
  /** The owner needs to pick a folder in the game first. */
  needsFolder?: boolean;
  /** Why it can't be installed (the Install button stays off). */
  problem?: string;
}

/** A mod Alton installed through a plan (not Red Dead or Sons of the Forest, which keep
 *  their own records), so it can be updated, switched off or taken out exactly (Stage H3). */
export interface ModInstallRecord {
  id: string;
  gameKey: string;
  gameName: string;
  route: 'minecraft' | 'folder';
  name: string;
  source: string;
  modSource: string;
  modId: string;
  fileId: string;
  version: string;
  at: number;
  /** The folder files went into. */
  root: string;
  files: Array<{ path: string; sha256: string }>;
  replaced: Array<{ to: string; backup: string }>;
  /** The site's own game id ("raft:3240", "minecraft"), for update checks. */
  ref?: string;
  /** Modrinth: the loaders and Minecraft versions the file is for. */
  meta?: { loaders: string[]; gameVersions: string[] };
  /** Switched off: where its files are kept meanwhile (Minecraft: renamed to .disabled). */
  off?: { at: number; dir: string };
}

/** A newer file for an installed mod. */
export interface ModUpdate {
  fileId: string;
  version: string;
  name: string;
}

/** Games › Installed mods. */
export interface InstalledView {
  /** Installed through Browse mods (Alton's own records). */
  alton: Array<ModInstallRecord & { update?: ModUpdate }>;
  /** Set up by the Red Dead mod tool (its own records). */
  rdr2: Array<{ name: string; at: number; files: number; version?: string }>;
  /** Cyberpunk 2077 mods in Vortex (Mods tab's list). off = moved aside by Alton. latest = a
   *  newer version Nexus listed at the last check. */
  cyberpunk?: Array<{
    folder: string;
    name: string;
    version: string;
    modId: number | null;
    off: boolean;
    latest?: string;
  }>;
}

/** Programs and scripts: never copied, never run. */
export const RUNNABLE =
  /\.(exe|bat|cmd|ps1|psm1|psd1|msi|msix|appx|vbs|vbe|js|jse|wsf|wsh|com|scr|reg|lnk|hta|cpl|sh|py|pyw|jar)$/i;
const DOC = /\.(txt|md|pdf|url|html?|rtf|docx?|nfo)$/i;
const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;
const segs = (p: string): string[] => p.split('/').filter(Boolean);

export interface FolderPlan {
  /** File (as in the archive) → where it goes, relative to the install folder. */
  placements: Array<{ from: string; to: string }>;
  skipped: Array<{ path: string; why: string }>;
  /** The archive's top folder that was left out ("MyMod-1.2/"), if any. */
  stripped: string;
}

/** Clean up an archive's file list and work out each file's place under the install folder.
 *  A single wrapper folder (like "MyMod-1.2/") is left out unless the game already has a
 *  folder of that name. Programs, scripts and odd paths are skipped. */
export function planFolder(rawFiles: string[], existingTop: string[] = []): FolderPlan {
  const skipped: FolderPlan['skipped'] = [];
  const files: string[] = [];
  for (const raw of rawFiles) {
    const slashed = raw.replace(/\\/g, '/');
    const f = slashed.replace(/^\.\//, '');
    if (!f || JUNK.test(f)) continue;
    const parts = segs(f);
    if (
      parts.some((s) => s === '..' || s === '.' || /[:*?"<>|]/.test(s) || /[. ]$/.test(s)) ||
      /^[a-z]:/i.test(f) ||
      f.startsWith('/')
    ) {
      skipped.push({ path: f, why: 'an unsafe or odd file path' });
      continue;
    }
    if (RUNNABLE.test(f)) {
      skipped.push({ path: f, why: 'a program or script: Alton never copies or runs these' });
      continue;
    }
    files.push(parts.join('/'));
  }
  const has = new Set(existingTop.map((x) => x.toLowerCase()));
  const tops = [...new Set(files.map((f) => segs(f)[0] ?? ''))];
  const wrapper =
    tops.length === 1 &&
    files.every((f) => segs(f).length > 1) &&
    !has.has((tops[0] ?? '').toLowerCase())
      ? (tops[0] ?? '')
      : '';
  const placements: FolderPlan['placements'] = [];
  for (const f of files) {
    const to = wrapper ? f.slice(wrapper.length + 1) : f;
    // A loose readme or note would land in the game's folder: it's shown in the plan instead.
    if (segs(to).length === 1 && DOC.test(to) && files.length > 1)
      skipped.push({ path: f, why: 'a readme or note (shown in the plan, not copied)' });
    else placements.push({ from: f, to });
  }
  return { placements, skipped, stripped: wrapper };
}

/** Top-level folders of the plan that the game already has (evidence the root is right). */
export function matchingTops(plan: FolderPlan, existingTop: string[]): string[] {
  const has = new Map(existingTop.map((x) => [x.toLowerCase(), x]));
  const tops = new Set(
    plan.placements.filter((p) => segs(p.to).length > 1).map((p) => segs(p.to)[0] ?? ''),
  );
  return [...tops].filter((t) => has.has(t.toLowerCase()));
}

/** Does a Minecraft profile fit a Modrinth file? */
export function mcFit(
  profile: { loader: string; gameVersion: string },
  file: { loaders: string[]; gameVersions: string[] },
): { ok: boolean; note: string } {
  const loader = profile.loader.toLowerCase();
  const loaders = file.loaders.map((l) => l.toLowerCase());
  const what = `${profile.loader || 'no loader'} ${profile.gameVersion}`.trim();
  // Only a confirmed match counts: unknown is never treated as "fits".
  if (!loaders.length || !file.gameVersions.length)
    return {
      ok: false,
      note: `${what}: Alton doesn’t know which Minecraft this file is for (download it again)`,
    };
  if (!profile.gameVersion)
    return { ok: false, note: `${what}: Alton can’t tell this profile’s Minecraft version` };
  const loaderOk = loaders.includes(loader) || (loader === 'quilt' && loaders.includes('fabric'));
  const verOk = file.gameVersions.includes(profile.gameVersion);
  if (loaderOk && verOk) return { ok: true, note: `${what}: matches` };
  return {
    ok: false,
    note: `${what}: this file is for ${loaders.join('/') || 'any loader'} ${file.gameVersions.slice(-3).join(', ')}`,
  };
}

/** Who owns each file about to be replaced, going by what Alton recorded when it installed mods
 *  (newest first, so the mod that wrote a file last is named). */
export function fileOwners(
  replaces: string[],
  installed: Array<{ name: string; files: string[] }>,
): Record<string, string> {
  const plain = (p: string): string => p.replace(/\\/g, '/').toLowerCase();
  const by = new Map<string, string>();
  for (const mod of installed)
    for (const file of mod.files) if (!by.has(plain(file))) by.set(plain(file), mod.name);
  return Object.fromEntries(
    replaces.flatMap((f) => {
      const name = by.get(plain(f));
      return name ? [[f, name]] : [];
    }),
  );
}
