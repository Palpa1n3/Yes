/* Will this mod work with my game? (Stage I). A pure check of one mod against the game's version
 * and loader and the mods Alton can see, where every answer says how sure it is and where it
 * came from. Nothing here downloads or changes anything. Mod pages are untrusted text: only the
 * names of mods you already have are ever pulled out of a description. */
import type { ModDetails, ModFileInfo } from './mod-sources';

/** How sure a finding is, strongest first. */
export type Sure = 'verified' | 'evidence' | 'likely' | 'unknown';
export const SURE_LABEL: Record<Sure, string> = {
  verified: 'Sure',
  evidence: 'Good evidence',
  likely: 'Likely',
  unknown: 'Can’t tell',
};
const RANK: Record<Sure, number> = { verified: 0, evidence: 1, likely: 2, unknown: 3 };

export type CompatKind = 'version' | 'needs' | 'clash' | 'same' | 'coverage';

export interface CompatFinding {
  kind: CompatKind;
  /** true = fine, false = a problem, null = couldn't check. */
  ok: boolean | null;
  sure: Sure;
  text: string;
  /** Where the answer came from ("Modrinth's version list", "its description"…). */
  source: string;
}

export type CompatVerdict =
  'incompatible' | 'conflict' | 'needs' | 'installed' | 'works' | 'probably';

export interface CompatReport {
  verdict: CompatVerdict;
  headline: string;
  /** How sure the headline is. */
  sure: Sure;
  findings: CompatFinding[];
  /** The file that suits your game, when the source says (Modrinth). */
  file?: { id: string; name: string };
}

/** A mod Alton can see for this game. */
export interface KnownMod {
  name: string;
  /** Other names or ids it goes by (Minecraft mod ids, Modrinth slugs). */
  aliases?: string[];
  /** Mods bundled inside it (Minecraft "provides"): they count for what another mod needs,
   *  never as "you already have it". */
  provides?: string[];
  source?: string;
  modId?: string;
  version?: string;
  off?: boolean;
}

export interface CompatInput {
  mod: ModDetails;
  game: { name: string; version?: string; loader?: string; profile?: string };
  installed: KnownMod[];
  /** Does the installed list cover everything (false: mods added by hand can't be seen)? */
  complete: boolean;
  /** Where the installed list came from, in words ("Vortex's list", "Alton's records"). */
  seen: string;
}

const NOISE = new Set([
  'the',
  'a',
  'mod',
  'mods',
  'for',
  'and',
  'se',
  'ae',
  'le',
  'ce',
  'sse',
  'fabric',
  'forge',
  'neoforge',
  'quilt',
  'edition',
  'version',
  'deleted',
  'removed',
  'hidden',
]);

/** "SkyUI SE 5.2" and "skyui" both become "skyui". */
export function normName(s: string): string {
  const words = s
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !/^v?\d+([._-]\d+)*[a-z]?$/.test(w));
  const core = words.filter((w) => !NOISE.has(w)).join('');
  // "Fabric API" → "api" says too little: keep the whole name then.
  return core.length >= 4 ? core : words.join('');
}

/** The slug at the end of a Modrinth or Nexus link ("modrinth.com/mod/sodium" → "sodium"). */
const slugOf = (url?: string): string => {
  const m = url?.match(/\/(?:mod|mods|plugin|datapack|resourcepack|shader)\/([^/?#]+)\/?$/i);
  return m?.[1] ?? '';
};

const keys = (m: KnownMod, bundled = false): string[] =>
  [m.name, ...(m.aliases ?? []), ...(bundled ? (m.provides ?? []) : [])]
    .map(normName)
    .filter((k) => k.length >= 3);

/** The installed mod a reference points at: by id (sure), else by name (likely). loose: for
 *  what a mod needs, bundled copies count and a longer name may contain yours ("Alexander
 *  Blade's ScriptHookRDR2"); never for "you already have it" ("ArchiveXL clothes pack"). */
function find(
  installed: KnownMod[],
  ref: { name: string; id?: string; url?: string },
  source: string,
  loose = true,
): { mod: KnownMod; byId: boolean } | null {
  if (ref.id) {
    const hit = installed.find((m) => m.modId === ref.id && (!m.source || m.source === source));
    if (hit) return { mod: hit, byId: true };
  }
  const want = [ref.name, slugOf(ref.url)].map(normName).filter((k) => k.length >= 3);
  const hit =
    installed.find((m) => keys(m).some((k) => want.includes(k))) ??
    (loose
      ? (installed.find((m) => keys(m, true).some((k) => want.includes(k))) ??
        installed.find((m) =>
          keys(m).some((k) => k.length >= 8 && want.some((w) => w.includes(k))),
        ))
      : undefined);
  return hit ? { mod: hit, byId: false } : null;
}

const LOADER_OK: Record<string, string[]> = {
  quilt: ['quilt', 'fabric'],
  fabric: ['fabric'],
  forge: ['forge'],
  neoforge: ['neoforge'],
};
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Files made for this game version (and loader, if there is one). */
export function filesFor(files: ModFileInfo[], version: string, loader?: string): ModFileInfo[] {
  const l = loader?.toLowerCase();
  const okLoaders = l ? (LOADER_OK[l] ?? [l]) : null;
  return files.filter(
    (f) =>
      f.kind !== 'old' &&
      (f.gameVersions ?? []).includes(version) &&
      (!okLoaders || (f.loaders ?? []).some((x) => okLoaders.includes(x.toLowerCase()))),
  );
}

/** Sentences like "not compatible with X" / "incompatible with X" / "doesn't work with X",
 *  but not "doesn't conflict with X" or "no longer incompatible with X". The name stops at
 *  the first comma, "but" or "except": "not compatible with OptiFine, works with Sodium". */
const CLASH =
  /(?<!(?:n[’']t|\bnot|\bno|\bno\s+longer|\bnever)\s+)\b(?:not\s+compatible|incompatible|doesn[’']?t\s+work|does\s+not\s+work|won[’']?t\s+work|conflicts?)\s+with\s+([^.\n,;:!?()]{2,120}?)(?=\s+(?:but|except|unless|though)\b|[.\n,;:!?()]|$)/gi;
/** "incompatible with older versions of X" is about X's version, not X. */
const ABOUT_VERSIONS =
  /^(?:any\s+|some\s+)?(?:older|old|earlier|previous|outdated|newer)\b|\bversions?\s+of\b/i;

/** Requirements that are Windows programs, not mods (Visual C++, .NET, DirectX). */
const WINDOWS_PART = /visual\s*c\+\+|redistributable|\.net\s*(framework|runtime|desktop)|directx/i;

export function checkCompat(input: CompatInput): CompatReport {
  const { mod, game, installed } = input;
  const on = installed.filter((m) => !m.off);
  const out: CompatFinding[] = [];
  let file: CompatReport['file'];
  const site = mod.source === 'nexus' ? 'Nexus' : mod.source === 'modrinth' ? 'Modrinth' : 'Steam';

  // 1. Already installed?
  const self = find(installed, { name: mod.name, id: mod.id }, mod.source, false);
  if (self) {
    out.push({
      kind: 'same',
      ok: true,
      sure: self.byId ? 'verified' : 'likely',
      text: self.byId
        ? `You already have it${self.mod.version ? ` (version ${self.mod.version})` : ''}${self.mod.off ? ', switched off' : ''}.`
        : `You have “${self.mod.name}”, which looks like the same mod.`,
      source: self.byId
        ? `the same ${site} mod in ${input.seen}`
        : `matching names in ${input.seen}`,
    });
  }

  // 2. Game version and loader.
  const versioned = mod.files.filter((f) => f.gameVersions?.length);
  if (!versioned.length) {
    out.push({
      kind: 'version',
      ok: null,
      sure: 'unknown',
      text: `${site} doesn’t say which game versions it’s made for. Check the description and file notes.`,
      source: `${site}'s mod page`,
    });
  } else if (!game.version) {
    out.push({
      kind: 'version',
      ok: null,
      sure: 'unknown',
      text: `Alton doesn’t know which version of ${game.name} you have, so it can’t check this.`,
      source: 'your game',
    });
  } else {
    const fits = filesFor(mod.files, game.version, game.loader);
    const what = `${game.name} ${game.version}${game.loader ? ` with ${cap(game.loader)}` : ''}${game.profile ? ` (your “${game.profile}” profile)` : ''}`;
    const best = fits[0];
    if (best) {
      file = { id: best.id, name: best.name };
      out.push({
        kind: 'version',
        ok: true,
        sure: 'verified',
        text: `“${best.name}” is made for ${what}.`,
        source: `${site}'s version list`,
      });
    } else {
      const sameGame = filesFor(mod.files, game.version);
      out.push({
        kind: 'version',
        ok: false,
        sure: 'verified',
        text: sameGame.length
          ? `It has files for ${game.name} ${game.version}, but not for ${cap(game.loader ?? '')}.`
          : `No file is made for ${what}. The newest is for ${versioned[0]?.gameVersions?.slice(-1)[0] ?? 'another version'}.`,
        source: `${site}'s version list`,
      });
    }
  }

  // 3. What it needs.
  for (const r of mod.requires) {
    if (WINDOWS_PART.test(r.name)) {
      out.push({
        kind: 'needs',
        ok: null,
        sure: 'unknown',
        text: `Needs ${r.name}: a Windows program, not a mod. Alton doesn’t check those; most PCs already have it.`,
        source: `${site}'s requirements list`,
      });
      continue;
    }
    const hit = find(on, r, mod.source);
    const off = hit ? null : find(installed, r, mod.source);
    out.push(
      hit
        ? {
            kind: 'needs',
            ok: true,
            sure: hit.byId ? 'verified' : 'likely',
            text: `Needs ${r.name}: you have it${hit.byId ? '' : ` (“${hit.mod.name}”)`}.`,
            source: `${site}'s requirements list`,
          }
        : {
            kind: 'needs',
            ok: false,
            sure: input.complete ? 'evidence' : 'likely',
            text: off
              ? `Needs ${r.name}: you have it, but it’s switched off.`
              : `Needs ${r.name}, which ${input.complete ? 'isn’t installed' : 'Alton can’t see'}.`,
            source: `${site}'s requirements list`,
          },
    );
  }

  // 4. Mods the source says it doesn't work with.
  const flagged = new Set<KnownMod>();
  for (const r of mod.incompatible ?? []) {
    const hit = find(on, r, mod.source);
    if (hit) flagged.add(hit.mod);
    if (hit)
      out.push({
        kind: 'clash',
        ok: false,
        sure: hit.byId ? 'verified' : 'evidence',
        text: `${site} lists ${r.name} as not working with it, and you have ${hit.byId ? 'it' : `“${hit.mod.name}”`}.`,
        source: `${site}'s incompatible list`,
      });
  }
  const listed = (mod.incompatible ?? []).length;
  if (listed && !out.some((f) => f.kind === 'clash'))
    out.push({
      kind: 'clash',
      ok: true,
      sure: input.complete ? 'verified' : 'evidence',
      text: `None of the ${listed} ${listed === 1 ? 'mod' : 'mods'} ${site} lists as not working with it ${input.complete ? 'are installed' : 'are among the ones Alton can see'}.`,
      source: `${site}'s incompatible list`,
    });

  // 5. The description says it clashes with a mod you have.
  const said = [...(mod.description ?? '').matchAll(CLASH)]
    .map((m) => m[1] ?? '')
    .filter((x) => !ABOUT_VERSIONS.test(x.trim()))
    .map(normName);
  const blamed = new Set<string>();
  for (const m of on) {
    if (self?.mod === m || flagged.has(m)) continue;
    const k = keys(m).filter((x) => x.length >= 4);
    if (!k.length || blamed.has(m.name)) continue;
    if (said.some((s) => k.some((x) => s.includes(x)))) {
      blamed.add(m.name);
      out.push({
        kind: 'clash',
        ok: false,
        sure: 'likely',
        text: `Its description says it may not work with “${m.name}”, which you have.`,
        source: 'its description',
      });
    }
  }

  // 6. What Alton can't see.
  if (!input.complete)
    out.push({
      kind: 'coverage',
      ok: null,
      sure: 'unknown',
      text: `Alton checked against ${input.seen}. Mods added another way aren’t included.`,
      source: input.seen,
    });

  return { ...verdictOf(out, mod.requires.length), findings: out, ...(file ? { file } : {}) };
}

function verdictOf(
  f: CompatFinding[],
  needs: number,
): Pick<CompatReport, 'verdict' | 'headline' | 'sure'> {
  const bad = f.filter((x) => x.ok === false);
  const surest = (xs: CompatFinding[]): Sure =>
    xs.reduce<Sure>((a, x) => (RANK[x.sure] < RANK[a] ? x.sure : a), 'unknown');
  const hard = bad.filter(
    (x) => (x.kind === 'version' || x.kind === 'clash') && RANK[x.sure] <= RANK.evidence,
  );
  if (hard.length)
    return { verdict: 'incompatible', headline: 'Won’t work with your setup', sure: surest(hard) };
  const clash = bad.filter((x) => x.kind === 'clash');
  if (clash.length)
    return {
      verdict: 'conflict',
      headline: 'Might clash with a mod you have',
      sure: surest(clash),
    };
  const missing = bad.filter((x) => x.kind === 'needs');
  if (missing.length)
    return {
      verdict: 'needs',
      headline: `Needs ${missing.length} other ${missing.length === 1 ? 'mod' : 'mods'} first`,
      sure: surest(missing),
    };
  const same = f.find((x) => x.kind === 'same');
  if (same) return { verdict: 'installed', headline: 'Already installed', sure: same.sure };
  const version = f.find((x) => x.kind === 'version');
  const unknowns = f.some((x) => x.ok === null);
  if (version?.ok && !unknowns)
    return {
      verdict: 'works',
      headline: needs
        ? 'Should work: made for your version, and you have what it needs'
        : 'Should work: made for your version',
      // Only as sure as its weakest step (a requirement matched by name is "likely").
      sure: f.reduce<Sure>((a, x) => (RANK[x.sure] > RANK[a] ? x.sure : a), 'verified'),
    };
  return {
    verdict: 'probably',
    headline: version?.ok
      ? 'Made for your version; Alton can’t check everything else'
      : 'No problems found, but Alton can’t be sure',
    sure: version?.ok ? 'evidence' : 'unknown',
  };
}
