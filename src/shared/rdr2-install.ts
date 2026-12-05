/** Setting RDR2 mods up from a downloaded archive (owner's request): work out where every file
 *  goes, from the archive's layout alone. Nothing here runs anything from a mod:
 *  - .asi scripts, loader DLLs and their files/folders go next to RDR2.exe;
 *  - Lenny's Mod Loader mods (install.xml, or stream/replace folders) go in lml/<mod>;
 *  - an archive with its own lml folder is copied into lml as it is;
 *  - programs and scripts (.exe, .bat, .ps1 …) are never copied, readmes are kept for hints;
 *  - anything else (.rpf archives needing OpenIV, FOMOD installers) is "do it by hand".
 *  Pure; tested in tests/rdr2-install.test.ts. */

export type InstallKind = 'asi' | 'lml' | 'mixed' | 'unknown';

export interface Placement {
  /** Path inside the unpacked archive ("/" separated). */
  from: string;
  /** Path inside the game folder ("/" separated). */
  to: string;
}

export interface InstallPlan {
  kind: InstallKind;
  name: string;
  placements: Placement[];
  skipped: Array<{ path: string; why: string }>;
  /** Readme-ish files worth reading for in-game setup. */
  readmes: string[];
  /** What the mod needs that it doesn't bring itself. */
  needs: { scriptHook: boolean; lml: boolean };
  /** Why it can't be set up automatically (kind 'unknown'). */
  problem?: string;
}

const RUNNABLE = /\.(exe|bat|cmd|ps1|psm1|msi|vbs|vbe|js|jse|wsf|jar|com|scr|reg|lnk|hta|cpl)$/i;
const DOC = /\.(txt|md|pdf|url|html?|rtf|docx?|nfo)$/i;
const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;
const LOADERS = /^(scripthookrdr2\.dll|dinput8\.dll|version\.dll|vfs\.asi)$/i;

const segs = (p: string): string[] => p.split('/').filter(Boolean);
const base = (p: string): string => segs(p).at(-1) ?? '';
const dirOf = (p: string): string => segs(p).slice(0, -1).join('/');
const under = (p: string, dir: string): boolean =>
  !dir || p.toLowerCase().startsWith(`${dir.toLowerCase()}/`);
const rel = (p: string, dir: string): string => (dir ? p.slice(dir.length + 1) : p);
const join = (...p: string[]): string => p.filter(Boolean).join('/');

/** A tidy mod name from the archive's file name ("Better Horses-1133-2-1-1700000000.zip"). */
export function nameFromArchive(file: string): string {
  const n = base(file.replace(/\\/g, '/'))
    .replace(/\.(zip|7z|rar|tar|gz)$/i, '')
    .replace(/-\d+(-[\w.]+)*-\d{9,}$/, '') // Nexus's "-modid-version-timestamp"
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .trim();
  return n.slice(0, 80) || 'Mod';
}

/** Where the archive's real content starts: skip single wrapper folders ("ModName/", "bin/"). */
function contentRoot(files: string[]): string {
  let root = '';
  for (;;) {
    const inside = files.filter((f) => under(f, root));
    const tops = new Set(inside.map((f) => segs(rel(f, root))[0] ?? ''));
    const loose = inside.some((f) => segs(rel(f, root)).length === 1 && !DOC.test(f));
    const [only] = [...tops];
    if (tops.size !== 1 || loose || !only || /^(lml|stream|replace)$/i.test(only)) return root;
    // Don't descend past an LML mod's own folder (it carries the name).
    if (inside.some((f) => rel(f, root).toLowerCase() === `${only.toLowerCase()}/install.xml`))
      return root;
    root = join(root, only);
  }
}

export function planInstall(rawFiles: string[], archiveName: string): InstallPlan {
  const name = nameFromArchive(archiveName);
  const skipped: InstallPlan['skipped'] = [];
  const files: string[] = [];
  for (const raw of rawFiles) {
    const f = raw.replace(/\\/g, '/').replace(/^\.?\//, '');
    if (!f || JUNK.test(f)) continue;
    if (segs(f).some((s) => s === '..')) {
      skipped.push({ path: f, why: 'unsafe path' });
      continue;
    }
    if (RUNNABLE.test(f)) {
      skipped.push({ path: f, why: 'a program or script: Alton never copies or runs these' });
      continue;
    }
    files.push(f);
  }
  const readmes = files.filter(
    (f) => DOC.test(f) && /readme|read me|install|instructions|controls|keys|\.txt$/i.test(base(f)),
  );
  const empty = (problem: string): InstallPlan => ({
    kind: 'unknown',
    name,
    placements: [],
    skipped,
    readmes,
    needs: { scriptHook: false, lml: false },
    problem,
  });

  if (files.some((f) => /\.rpf$/i.test(f)))
    return empty(
      'It contains .rpf archives, which need OpenIV and steps by hand. Its readme says how.',
    );
  if (files.some((f) => /(^|\/)fomod\/moduleconfig\.xml$/i.test(f)))
    return empty(
      'It has an installer with choices (FOMOD). Pick the options in Vortex, or by hand using its readme.',
    );

  const root = contentRoot(files);
  const content = files.filter((f) => under(f, root));
  const placements: Placement[] = [];
  const take = (from: string, to: string): void => {
    if (DOC.test(from) && segs(to).length === 1) return; // loose readmes stay out of the game folder
    placements.push({ from, to });
  };

  // 1. The archive brings its own lml folder: copy it in as it is; its siblings go to the root.
  const lmlDir = content
    .map((f) => segs(rel(f, root)))
    .find((s) => s.length > 1 && s[0]?.toLowerCase() === 'lml');
  if (lmlDir) {
    for (const f of content) {
      const r = rel(f, root);
      const [top, ...rest] = segs(r);
      if (top?.toLowerCase() === 'lml') take(f, join('lml', ...rest));
      else take(f, r);
    }
  } else {
    // 2. LML mods: each install.xml's folder (or a stream/replace folder's parent) is one mod.
    const modDirs = new Set<string>();
    for (const f of content) {
      if (base(f).toLowerCase() === 'install.xml') modDirs.add(dirOf(f));
      const s = segs(f);
      const i = s.findIndex((x) => /^(stream|replace)$/i.test(x));
      if (i >= 0) modDirs.add(s.slice(0, i).join('/'));
    }
    // A stream folder inside an install.xml mod belongs to that mod.
    const dirs = [...modDirs].filter(
      (d) => ![...modDirs].some((o) => o !== d && d.startsWith(`${o}/`) && o.length >= root.length),
    );
    if (dirs.length) {
      for (const d of dirs) {
        const modName = d && d !== root ? base(d) : name;
        for (const f of files.filter((x) => under(x, d))) take(f, join('lml', modName, rel(f, d)));
      }
      // Script parts shipped alongside (some mods have both).
      for (const f of content.filter((x) => !dirs.some((d) => under(x, d)))) {
        const r = rel(f, root);
        if (/\.(asi|dll|ini)$/i.test(r) && segs(r).length === 1) take(f, r);
      }
    } else if (content.some((f) => /\.asi$/i.test(f) || LOADERS.test(base(f)))) {
      // 3. Script mods: everything from the folder holding the .asi/loader goes next to RDR2.exe.
      const asiDirs = content
        .filter((f) => /\.asi$/i.test(f) || LOADERS.test(base(f)))
        .map(dirOf)
        .sort((a, b) => segs(a).length - segs(b).length);
      const from = asiDirs[0] ?? root;
      for (const f of files.filter((x) => under(x, from))) take(f, rel(f, from));
    } else {
      return empty(
        'I can’t tell where its files go (no .asi, lml or install.xml). Its readme says how.',
      );
    }
  }

  // Never two files to the same place.
  const seen = new Set<string>();
  const unique = placements.filter((p) => {
    const k = p.to.toLowerCase();
    if (seen.has(k)) {
      skipped.push({ path: p.from, why: 'two files want the same place' });
      return false;
    }
    seen.add(k);
    return true;
  });
  const hasAsi = unique.some((p) => /\.asi$/i.test(p.to) && base(p.to).toLowerCase() !== 'vfs.asi');
  const hasLml = unique.some((p) => p.to.toLowerCase().startsWith('lml/'));
  const brings = (f: string): boolean => unique.some((p) => p.to.toLowerCase() === f);
  return {
    kind: hasAsi && hasLml ? 'mixed' : hasLml ? 'lml' : 'asi',
    name,
    placements: unique,
    skipped,
    readmes,
    needs: {
      scriptHook: hasAsi && !brings('scripthookrdr2.dll'),
      lml: hasLml && !brings('vfs.asi') && !brings('version.dll'),
    },
  };
}

/** Lines from a readme that tell you how to use the mod in game (keys, menus, settings). */
export function setupHints(readme: string, max = 8): string[] {
  const out: string[] = [];
  for (const line of readme.split(/\r?\n/)) {
    const l = line.replace(/\s+/g, ' ').trim();
    if (l.length < 6 || l.length > 200) continue;
    if (
      /\b(F\d{1,2}|press|hotkey|key ?bind|keybind|toggle|open the menu|in game|in-game|\.ini|numpad|ctrl|alt\b|shift\b)/i.test(
        l,
      )
    )
      out.push(l);
    if (out.length >= max) break;
  }
  return out;
}

/** "https://www.nexusmods.com/reddeadredemption2/mods/1133?tab=files" → 1133. */
export function nexusModId(input: string): number | null {
  const t = input.trim();
  if (/^\d{1,7}$/.test(t)) return Number(t);
  const m = /nexusmods\.com\/reddeadredemption2\/mods\/(\d{1,7})/i.exec(t);
  return m ? Number(m[1]) : null;
}

/* ── Script Hook RDR2 from its own site (owner allowed dev-c.com for this, 30 Nov 2026) ── */

export const SCRIPTHOOK_PAGE = 'https://www.dev-c.com/rdr2/scripthookrdr2/';
export const SCRIPTHOOK_HOST = 'www.dev-c.com';

/** The newest Script Hook RDR2 zip and its version from the download page (the SDK is left
 *  out), or null if the page doesn't look as expected. */
export function parseScriptHookPage(
  html: string,
): { file: string; version: string; released: string } | null {
  const file = /href="(\/files\/ScriptHookRDR2_(\d+(?:\.\d+){1,4})\.zip)"/i.exec(html);
  if (!file?.[1] || !file[2]) return null;
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const released = /Released\s+(\d{1,2} \w{3} \d{4})/i.exec(text)?.[1] ?? '';
  return { file: file[1], version: file[2], released };
}

/** Compare dotted versions ("1.0.1491.17"): -1, 0 or 1 (missing parts count as 0). */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map((n) => Number(n) || 0);
  const y = b.split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** From Script Hook's own zip, only what's needed: the hook itself, plus its ASI loader if there
 *  isn't one already. Its sample trainer is left out. */
export function trimScriptHookPlan(plan: InstallPlan, haveAsiLoader: boolean): InstallPlan {
  const keep = (to: string): boolean =>
    /^scripthookrdr2\.dll$/i.test(to) || (!haveAsiLoader && /^dinput8\.dll$/i.test(to));
  return {
    ...plan,
    name: 'Script Hook RDR2',
    placements: plan.placements.filter((p) => keep(p.to)),
    skipped: [
      ...plan.skipped,
      ...plan.placements
        .filter((p) => !keep(p.to))
        .map((p) => ({
          path: p.from,
          why: /nativetrainer/i.test(p.to)
            ? 'the sample trainer (not needed)'
            : 'you already have an ASI loader',
        })),
    ],
    needs: { scriptHook: false, lml: false },
  };
}

/* ── A list of mods to find and set up (owner: "give it a list and it finds and installs") ── */

export interface ModQuery {
  /** The mod's name as the owner wrote it (or the link, if that's all there was). */
  text: string;
  /** The link they gave, if any. */
  url: string | null;
  /** A Nexus mod id if they gave a link or number. */
  modId: number | null;
  /** "owner/repo" if they gave a GitHub link. */
  repo: string | null;
  /** Script Hook RDR2 (comes from dev-c.com, not Nexus). */
  scriptHook: boolean;
  /** A link Alton can't download from (rdr2mods.com needs a login, Discord is an invite):
   *  the owner gets it by hand, then uses "Install a file". */
  byHand: string | null;
  /** Lines joined by "or" share a group: only one of them is set up. */
  group: number;
}

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;
const HEADING =
  /^(rdr ?2 )?mod ?list\b|^(must haves?|visuals?|graphics|gameplay|scripts?|misc|optional|extras?|fixes|textures|audio|sounds?)\s*:?$/i;

function queryFor(text: string, url: string | null, group: number): ModQuery {
  const u = url ?? '';
  const dev = /dev-c\.com\/rdr2\/scripthookrdr2/i.test(u);
  const modId = u ? nexusModId(u) : nexusModId(text);
  const repo = u ? githubRepo(u) : githubRepo(text);
  const allowed = !u || dev || modId !== null || repo !== null;
  return {
    text: text || u,
    url: url,
    modId,
    repo,
    scriptHook: dev || (!u && /^script ?hook( ?rdr ?2)?$/i.test(text)),
    byHand: allowed ? null : u,
    group,
  };
}

/** Read a mod list the way people write them: one per line, a name with its link on the same
 *  or the next line, headings ("VISUALS:"), bullets and numbers, "or" between alternatives,
 *  and duplicates. Up to 120 mods. */
export function parseModList(text: string): ModQuery[] {
  const out: ModQuery[] = [];
  let pending: string | null = null;
  let nextGroup = 0;
  let joinGroup: number | null = null;
  const push = (name: string, url: string | null): void => {
    const g = joinGroup ?? nextGroup++;
    joinGroup = null;
    out.push(queryFor(name, url, g));
  };
  const flushPending = (): void => {
    if (pending && !HEADING.test(pending) && !/:$/.test(pending)) {
      for (const part of pending.split(/,(?![^(]*\))/)) {
        const t = part.trim();
        if (t.length >= 2) push(t, null);
      }
    }
    pending = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    let line = raw
      .replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line) continue;
    const endsOr = /\bor$/i.test(line);
    if (endsOr) line = line.replace(/\s*\bor$/i, '').trim();
    const urls = line.match(URL_RE) ?? [];
    const name = line
      .replace(URL_RE, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[\s:–-]+$/, '')
      .trim()
      .slice(0, 120);
    if (!urls.length) {
      flushPending();
      pending = endsOr ? null : name;
      if (endsOr && name) {
        push(name, null);
        joinGroup = out.at(-1)?.group ?? null;
      }
      continue;
    }
    // A link: its name is on this line, or the line before (or it's another choice for the
    // mod just above, after an "or"). A name line before a link that has its own name is a mod
    // of its own.
    if (name && pending) flushPending();
    const label = name || pending || (joinGroup !== null ? (out.at(-1)?.text ?? '') : '');
    pending = null;
    urls.forEach((u, k) => {
      if (k > 0) joinGroup = out.at(-1)?.group ?? null; // "A-link or B-link" on one line
      push(label, u.replace(/[.,;]+$/, ''));
    });
    if (endsOr) joinGroup = out.at(-1)?.group ?? null;
  }
  flushPending();

  // Duplicates (same Nexus mod, GitHub project, link or name) count once.
  const seen = new Set<string>();
  return out
    .filter((q) => {
      const k = q.modId
        ? `n${q.modId}`
        : q.repo
          ? `g${q.repo.toLowerCase()}`
          : q.url
            ? `u${q.url.toLowerCase()}`
            : `t${q.text.toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 120);
}

export interface ModHit {
  /** Where it comes from: Nexus (moderated, hash-checked) or a GitHub project's releases. */
  source: 'nexus' | 'github';
  /** Nexus mod id (0 for GitHub). */
  modId: number;
  /** "owner/repo" for GitHub. */
  repo?: string;
  name: string;
  summary: string;
  author: string;
  endorsements: number;
  version: string;
}

const words = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(
      (w) =>
        w &&
        ![
          'rdr2',
          'rdr',
          'red',
          'dead',
          'redemption',
          '2',
          'mod',
          'mods',
          'the',
          'a',
          'for',
        ].includes(w),
    );
const OFFSHOOT =
  /translation|russian|chinese|french|german|spanish|polish|portuguese|italian|japanese|korean|turkish|ukrainian|patch for|addon for|add-on for|preset for/i;

/** How well a Nexus result matches what was asked (0 to 1). */
export function matchScore(query: string, name: string): number {
  const q = words(query);
  const n = words(name);
  if (!q.length || !n.length) return 0;
  const qs = new Set(q);
  const common = n.filter((w) => qs.has(w)).length;
  let s = common / Math.max(q.length, Math.min(n.length, q.length + 2));
  if (n.join(' ') === q.join(' ')) s = 1;
  else if (n.join(' ').startsWith(q.join(' '))) s = Math.max(s, 0.85);
  if (OFFSHOOT.test(name) && !OFFSHOOT.test(query)) s *= 0.4;
  return Math.min(1, s);
}

/** The best match for a query, the next few, and whether it's clear enough to go ahead. */
export function pickMatch(
  query: string,
  hits: ModHit[],
): { best: ModHit | null; others: ModHit[]; sure: boolean } {
  const ranked = hits
    .map((h) => ({
      h,
      s: matchScore(query, h.name) + Math.min(0.15, Math.log10(1 + h.endorsements) / 40),
    }))
    .sort((a, b) => b.s - a.s);
  const [first, second] = ranked;
  if (!first || first.s < 0.45)
    return { best: null, others: ranked.slice(0, 4).map((r) => r.h), sure: false };
  const sure =
    first.s >= 0.7 &&
    (!second || first.s - second.s >= 0.12 || first.h.endorsements > second.h.endorsements * 5);
  return { best: first.h, others: ranked.slice(1, 5).map((r) => r.h), sure };
}

/** Loaders first (Script Hook, then Lenny's Mod Loader), then the rest in list order. */
export function installOrder<T extends { name: string; scriptHook?: boolean }>(items: T[]): T[] {
  const rank = (i: T): number =>
    i.scriptHook || /script ?hook/i.test(i.name)
      ? 0
      : /lenny|mod loader|\blml\b/i.test(i.name)
        ? 1
        : 2;
  return items
    .map((i, n) => ({ i, n }))
    .sort((a, b) => rank(a.i) - rank(b.i) || a.n - b.n)
    .map((x) => x.i);
}

/** Does a downloaded file come from this Nexus mod? ("Rampage Trainer-233-1-6-9-1712345678.zip") */
export const fromNexusMod = (file: string, modId: number): boolean =>
  new RegExp(`-${modId}-[\\w.-]*\\d{9,}\\.(zip|7z|rar)$`, 'i').test(file);

/** "https://github.com/owner/repo/releases" → "owner/repo". */
export function githubRepo(input: string): string | null {
  const m = /github\.com\/([\w.-]{1,39})\/([\w.-]{1,100})/i.exec(input.trim());
  if (!m?.[1] || !m[2]) return null;
  return `${m[1]}/${m[2].replace(/\.git$/i, '')}`;
}

/** Is a GitHub project about RDR2 (so a name search doesn't pick something unrelated)? */
export const aboutRdr2 = (text: string): boolean => /\brdr ?2\b|red ?dead/i.test(text);

/** Version text for comparing ("v1.6.9" → "1.6.9"; "" if none). */
export const cleanVersion = (v: string | null | undefined): string =>
  /\d+(?:\.\d+){0,4}/.exec(String(v ?? ''))?.[0] ?? '';

/** Is `latest` newer than `have`? null when either is unknown. */
export function isNewer(
  have: string | null | undefined,
  latest: string | null | undefined,
): boolean | null {
  const a = cleanVersion(have);
  const b = cleanVersion(latest);
  if (!a || !b) return null;
  return compareVersions(a, b) < 0;
}

/** Which of the owner's mods (by name) a Nexus/GitHub result looks like, if any. */
export function alreadyHave(hitName: string, have: string[]): string | null {
  let best: { n: string; s: number } | null = null;
  for (const n of have) {
    const sc = Math.max(matchScore(n, hitName), matchScore(hitName, n));
    if (sc >= 0.75 && (!best || sc > best.s)) best = { n, s: sc };
  }
  return best?.n ?? null;
}
