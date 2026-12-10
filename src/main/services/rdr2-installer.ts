/** Setting up RDR2 mods for the owner: get the archive (Nexus, a file, or the newest download),
 *  unpack it into Alton's own staging folder with Windows' tar, plan where everything goes
 *  (shared/rdr2-install.ts), show that plan, and only then copy, after the owner says yes.
 *
 *  Safety (same rules as every mod tool): downloads come only from Nexus's own servers and are
 *  checked against Nexus by MD5; nothing from a mod is ever run (programs aren't even copied);
 *  a file that would be replaced is first moved into "Alton disabled mods/replaced" (never
 *  overwritten); removing a mod moves its files out (never deletes); nothing happens while the
 *  game is running. Every step goes in the audit log. */
import { fileOwners } from '@shared/mod-install';
import { app, safeStorage } from 'electron';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  constants,
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { mainFiles } from '@shared/cpdeps';
import {
  DISABLED_DIR,
  NO_WRITE,
  type Rdr2Installed,
  type Rdr2Preview,
  type Rdr2Result,
  type Rdr2Status,
} from '@shared/rdr2';
import {
  SCRIPTHOOK_HOST,
  SCRIPTHOOK_PAGE,
  compareVersions,
  parseScriptHookPage,
  planInstall,
  setupHints,
  trimScriptHookPlan,
  type InstallPlan,
} from '@shared/rdr2-install';
import { SecretStore } from './secret-store';

const GAME = 'reddeadredemption2';
const API = 'https://api.nexusmods.com/v1';
const ARCHIVE = /\.(zip|7z|rar)$/i;
const MAX_FILES = 20_000;
const MAX_BYTES = 30 * 1024 ** 3;

/** Where a mod came from (kept with what's installed, for update checks). */
export interface Origin {
  modId?: number;
  repo?: string;
  version?: string;
}

interface Staged {
  preview: Rdr2Preview;
  staging: string;
  plan: InstallPlan;
  origin: Origin;
}

export interface InstallerDeps {
  status(): Promise<Rdr2Status>;
  log(line: string): void;
  openExternal(url: string): void;
  /** Where downloads, staging and the install record live (userData). */
  home?: string;
  tar?: string;
}

/** dev-c.com turns away requests that don't look like a browser. */
const BROWSER = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Alton',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
};

/** A DLL's file version (from Windows), or null. */
export const fileVersion = (path: string): Promise<string | null> =>
  existsSync(path)
    ? new Promise((ok) =>
        execFile(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            '[System.Diagnostics.FileVersionInfo]::GetVersionInfo($env:ALTON_FILE).FileVersion',
          ],
          { windowsHide: true, timeout: 15_000, env: { ...process.env, ALTON_FILE: path } },
          (_e, out) => {
            const v = /\d+(?:[.,]\s*\d+){1,3}/.exec(String(out ?? ''))?.[0];
            ok(v ? v.replace(/,\s*/g, '.') : null);
          },
        ),
      )
    : Promise.resolve(null);

/** A file's hash (hex). */
const hashFile = (path: string, algo: 'md5' | 'sha256'): Promise<string> =>
  new Promise((ok, bad) => {
    const h = createHash(algo);
    createReadStream(path)
      .on('data', (d) => h.update(d))
      .on('end', () => ok(h.digest('hex')))
      .on('error', bad);
  });

/** Are two files byte-for-byte the same (cheap size check first)? */
function sameFile(a: string, b: string): boolean {
  try {
    const sa = statSync(a);
    const sb = statSync(b);
    if (!sa.isFile() || !sb.isFile() || sa.size !== sb.size) return false;
    if (sa.size > 512 * 1024 ** 2) return false; // too big to compare quickly: treat as different
    return readFileSync(a).equals(readFileSync(b));
  } catch {
    return false;
  }
}

const inside = (root: string, p: string): boolean => {
  const r = resolve(root) + sep;
  return resolve(p).startsWith(r);
};

export class Rdr2Installer {
  private staged = new Map<string, Staged>();
  private readonly home: string;
  private readonly key: SecretStore;
  progress: { name: string; pct: number } | null = null;

  constructor(private readonly deps: InstallerDeps) {
    this.home = deps.home ?? app.getPath('userData');
    this.key = new SecretStore(join(this.home, 'nexus-key.bin'), safeStorage);
  }

  /* ── Getting the archive ── */

  /** A Nexus mod (link or id): Premium downloads it here; otherwise its Files page opens and
   *  "From my Downloads" picks it up afterwards. */
  async fromNexus(modId: number): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const ready = await this.gameReady();
    if (ready) return { result: ready };
    const k = await this.key.get().catch(() => '');
    const page = `https://www.nexusmods.com/${GAME}/mods/${modId}?tab=files`;
    if (!k) {
      this.deps.openExternal(page);
      return {
        result: {
          ok: true,
          message:
            'Opened it on Nexus. Download the main file (“Manual download”), then press “From my Downloads”. (Add your Nexus key in Games › Cyberpunk mods to let Premium downloads happen by themselves.)',
        },
      };
    }
    const me = await this.nexus('/users/validate.json', k);
    if (!(me.json as { is_premium?: boolean } | null)?.is_premium) {
      this.deps.openExternal(page);
      return {
        result: {
          ok: true,
          message:
            'Opened it on Nexus. Free accounts download by hand: press “Manual download” on the main file, then “From my Downloads” here.',
        },
      };
    }
    const r = await this.nexus(`/games/${GAME}/mods/${modId}/files.json`, k);
    const files = ((r.json as { files?: unknown[] } | null)?.files ?? []) as Array<{
      file_id?: number;
      file_name?: string;
      category_name?: string | null;
      is_primary?: boolean;
      uploaded_timestamp?: number;
      md5?: string;
      version?: string;
    }>;
    const main = mainFiles(
      files.map((f) => ({
        id: f.file_id ?? 0,
        name: f.file_name ?? '',
        category: f.category_name ?? '',
        primary: f.is_primary === true,
        at: f.uploaded_timestamp ?? 0,
      })),
    )[0];
    const file = files.find((f) => f.file_id === main?.id);
    if (!file?.file_id || !ARCHIVE.test(file.file_name ?? '')) {
      this.deps.openExternal(page);
      return {
        result: { ok: true, message: 'It has no single main archive, so I opened its Files page.' },
      };
    }
    const links = await this.nexus(
      `/games/${GAME}/mods/${modId}/files/${file.file_id}/download_link.json`,
      k,
    );
    const url = ((Array.isArray(links.json) ? links.json : []) as Array<{ URI?: string }>).find(
      (l) => typeof l.URI === 'string',
    )?.URI;
    if (!url || !/^https:\/\/[\w.-]*nexus[\w.-]*\.(com|net)\//i.test(url))
      return { result: { ok: false, message: 'Nexus didn’t give a download link.' } };
    const dest = join(
      this.home,
      'rdr2-downloads',
      (file.file_name ?? `${modId}.zip`).replace(/[<>:"/\\|?*]+/g, '_'),
    );
    await this.download(url, dest, file.file_name ?? 'mod');
    return this.prepare(dest, { origin: { modId, version: file.version ?? '' } });
  }

  /** Does the owner have Nexus Premium (downloads without pressing anything)? */
  async isPremium(): Promise<boolean> {
    const k = await this.key.get().catch(() => '');
    if (!k) return false;
    const me = await this.nexus('/users/validate.json', k);
    return (me.json as { is_premium?: boolean } | null)?.is_premium === true;
  }

  /** Open a mod's Files page on Nexus (to download by hand). */
  openNexusFiles(modId: number): void {
    if (Number.isInteger(modId) && modId > 0)
      this.deps.openExternal(`https://www.nexusmods.com/${GAME}/mods/${modId}?tab=files`);
  }

  /* ── GitHub (allowed by the owner, 30 Nov 2026): a project's latest release ── */

  /** The latest release of a GitHub project: its tag and the archive to use. */
  async githubLatest(repo: string): Promise<{
    tag: string;
    asset: { name: string; url: string; size: number; digest?: string } | null;
  } | null> {
    if (!/^[\w.-]{1,39}\/[\w.-]{1,100}$/.test(repo)) return null;
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'Alton' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const j = (await res.json().catch(() => null)) as {
      tag_name?: string;
      assets?: Array<{
        name?: string;
        browser_download_url?: string;
        size?: number;
        digest?: string;
      }>;
    } | null;
    const assets = (j?.assets ?? []).filter(
      (a) =>
        ARCHIVE.test(a.name ?? '') && /^https:\/\/github\.com\//.test(a.browser_download_url ?? ''),
    );
    // Prefer the plain release over source/debug/symbols builds.
    const pick =
      assets.find((a) => !/source|src|debug|pdb|symbols/i.test(a.name ?? '')) ?? assets[0] ?? null;
    return {
      tag: String(j?.tag_name ?? ''),
      asset: pick
        ? {
            name: String(pick.name),
            url: String(pick.browser_download_url),
            size: Number(pick.size) || 0,
            ...(pick.digest ? { digest: pick.digest } : {}),
          }
        : null,
    };
  }

  /** Download a GitHub project's latest release and plan it. */
  async fromGitHub(repo: string): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const ready = await this.gameReady();
    if (ready) return { result: ready };
    const rel = await this.githubLatest(repo);
    if (!rel)
      return { result: { ok: false, message: `Couldn’t find releases for ${repo} on GitHub.` } };
    if (!rel.asset)
      return {
        result: {
          ok: false,
          message: `${repo}’s latest release (${rel.tag}) has no .zip/.7z/.rar to install. Its page says how to set it up.`,
        },
      };
    if (rel.asset.size > 4 * 1024 ** 3)
      return { result: { ok: false, message: 'That release is too big to set up automatically.' } };
    const dest = join(this.home, 'rdr2-downloads', rel.asset.name.replace(/[<>:"/\\|?*]+/g, '_'));
    await this.download(
      rel.asset.url,
      dest,
      rel.asset.name,
      /(^|\.)(github\.com|githubusercontent\.com)$/i,
    );
    if (rel.asset.digest?.startsWith('sha256:')) {
      const got = await hashFile(dest, 'sha256');
      if (got !== rel.asset.digest.slice(7).toLowerCase()) {
        rmSync(dest, { force: true });
        return {
          result: {
            ok: false,
            message: 'The download didn’t match GitHub’s checksum, so I threw it away.',
          },
        };
      }
    }
    return this.prepare(dest, {
      origin: { repo, version: rel.tag },
      source: `From GitHub: ${repo}, release ${rel.tag}${rel.asset.digest ? ' (checksum matched)' : ''}. GitHub isn’t moderated like Nexus: only install projects you trust.`,
    });
  }

  /** The newest .zip/.7z/.rar in the owner's Downloads folder (from the last 3 hours). */
  async fromDownloads(): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const dir = join(homedir(), 'Downloads');
    const newest = readdirSync(dir)
      .filter((f) => ARCHIVE.test(f))
      .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
      .filter((x) => Date.now() - x.t < 3 * 3600_000)
      .sort((a, b) => b.t - a.t)[0];
    if (!newest)
      return { result: { ok: false, message: 'No mod archive downloaded in the last 3 hours.' } };
    return this.prepare(join(dir, newest.f));
  }

  /* ── Script Hook RDR2 (from dev-c.com, allowed by the owner for this one download) ── */

  /** The installed Script Hook's version and the newest on its site. */
  async scriptHookInfo(): Promise<{
    installed: string | null;
    latest: string | null;
    released: string;
    newer: boolean;
  }> {
    const s = await this.deps.status();
    const installed = s.found ? await fileVersion(join(s.dir, 'ScriptHookRDR2.dll')) : null;
    const page = await this.scriptHookPage().catch(() => null);
    return {
      installed,
      latest: page?.version ?? null,
      released: page?.released ?? '',
      newer: !!page && (!installed || compareVersions(installed, page.version) < 0),
    };
  }

  /** Download the newest Script Hook RDR2 and plan it (the owner still presses Install). */
  async getScriptHook(): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const ready = await this.gameReady();
    if (ready) return { result: ready };
    const page = await this.scriptHookPage();
    if (!page)
      return {
        result: {
          ok: false,
          message:
            'Script Hook’s download page has changed, so I stopped. Get it by hand from dev-c.com.',
        },
      };
    const url = `https://${SCRIPTHOOK_HOST}${page.file}`;
    const dest = join(this.home, 'rdr2-downloads', `ScriptHookRDR2_${page.version}.zip`);
    mkdirSync(dirname(dest), { recursive: true });
    const res = await fetch(url, {
      headers: { ...BROWSER, Referer: SCRIPTHOOK_PAGE },
      signal: AbortSignal.timeout(120_000),
    });
    if (new URL(res.url).host !== SCRIPTHOOK_HOST || !res.ok)
      return { result: { ok: false, message: `Couldn’t download Script Hook (${res.status}).` } };
    const buf = Buffer.from(await res.arrayBuffer());
    // A real zip, and small (Script Hook is under 1 MB).
    if (buf.length > 10 * 1024 ** 2 || buf.length < 1000 || buf.readUInt32LE(0) !== 0x04034b50)
      return {
        result: {
          ok: false,
          message: 'What dev-c.com sent isn’t the Script Hook zip, so I stopped.',
        },
      };
    writeFileSync(dest, buf);
    this.deps.log(`RDR2: downloaded Script Hook RDR2 ${page.version} from dev-c.com`);
    const r = await this.prepare(dest, { scriptHook: page, origin: { version: page.version } });
    if (r.preview && !r.preview.files.some((f) => /^scripthookrdr2\.dll$/i.test(f))) {
      this.cancel(r.preview.id);
      return {
        result: { ok: false, message: 'That zip had no ScriptHookRDR2.dll in it, so I stopped.' },
      };
    }
    return r;
  }

  private async scriptHookPage(): Promise<{
    file: string;
    version: string;
    released: string;
  } | null> {
    const res = await fetch(SCRIPTHOOK_PAGE, {
      headers: BROWSER,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok || new URL(res.url).host !== SCRIPTHOOK_HOST) return null;
    return parseScriptHookPage((await res.text()).slice(0, 200_000));
  }

  /* ── Planning ── */

  /** Unpack into staging and plan it. Nothing in the game folder changes yet. */
  async prepare(
    archive: string,
    opts: {
      scriptHook?: { version: string; released: string };
      origin?: Origin;
      /** Where it came from, in words (instead of the Nexus check). */
      source?: string;
    } = {},
  ): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const ready = await this.gameReady();
    if (ready) return { result: ready };
    if (!ARCHIVE.test(archive) || !existsSync(archive))
      return { result: { ok: false, message: 'That isn’t a .zip, .7z or .rar file I can find.' } };
    const id = randomUUID();
    const staging = join(this.home, 'rdr2-staging', id);
    mkdirSync(staging, { recursive: true });
    const name = archive.split(/[\\/]/).pop() ?? 'mod.zip';
    this.deps.log(`RDR2: unpacking ${name} to look at it`);
    const ok = await this.unpack(archive, staging);
    const files = ok ? this.walk(staging) : null;
    if (!files) {
      rmSync(staging, { recursive: true, force: true });
      return {
        result: {
          ok: false,
          message: `I couldn’t unpack ${name} (damaged, password-protected, or too big).`,
        },
      };
    }
    const s = await this.deps.status();
    const plan = opts.scriptHook
      ? trimScriptHookPlan(planInstall(files, name), s.asiLoader)
      : planInstall(files, name);
    const missing: string[] = [];
    if (plan.needs.scriptHook && !s.scriptHook)
      missing.push(
        'Script Hook RDR2 (script mods need it): get it from dev-c.com, then install it here with “Install a file”.',
      );
    if (plan.needs.lml && !s.lml)
      missing.push(
        'Lenny’s Mod Loader (lml mods need it): find it on Nexus and set it up here first.',
      );
    const hints = plan.readmes
      .slice(0, 3)
      .flatMap((r) => {
        try {
          return setupHints(readFileSync(join(staging, r), 'utf8').slice(0, 64_000));
        } catch {
          return [];
        }
      })
      .slice(0, 8);
    let id2: { text: string; modId?: number; version?: string } | null = null;
    const preview: Rdr2Preview = {
      id,
      name: plan.name,
      kind: plan.kind,
      files: plan.placements.map((p) => p.to),
      replaces: plan.placements.filter((p) => existsSync(join(s.dir, p.to))).map((p) => p.to),
      owners: fileOwners(
        plan.placements.map((p) => p.to),
        this.installed(),
      ),
      skipped: plan.skipped,
      hints,
      missing,
      source: opts.scriptHook
        ? `From Script Hook RDR2’s own site (dev-c.com): version ${opts.scriptHook.version}${opts.scriptHook.released ? `, released ${opts.scriptHook.released}` : ''}.`
        : (opts.source ?? (id2 = await this.identify(archive)).text),
      same: plan.placements
        .filter((p) => sameFile(join(staging, p.from), join(s.dir, p.to)))
        .map((p) => p.to),
      ...(plan.problem ? { problem: plan.problem } : {}),
    };
    const origin: Origin = {
      ...(id2?.modId ? { modId: id2.modId, version: id2.version ?? '' } : {}),
      ...(opts.scriptHook ? { version: opts.scriptHook.version } : {}),
      ...opts.origin,
    };
    this.staged.set(id, { preview, staging, plan, origin });
    return {
      result: plan.problem
        ? { ok: false, message: plan.problem }
        : {
            ok: true,
            message: `Ready to set up ${plan.name}: check the list, then press Install.`,
          },
      preview,
    };
  }

  cancel(id: string): void {
    const s = this.staged.get(id);
    if (s) rmSync(s.staging, { recursive: true, force: true });
    this.staged.delete(id);
  }

  /* ── Installing ── */

  async install(id: string): Promise<Rdr2Result> {
    const st = this.staged.get(id);
    if (!st || st.plan.kind === 'unknown')
      return { ok: false, message: 'Nothing ready to install.' };
    const ready = await this.gameReady(true);
    if (ready) return ready;
    const s = await this.deps.status();
    const game = s.dir;
    const stamp = Date.now();
    const backupRoot = join(game, DISABLED_DIR, 'replaced', String(stamp));
    const done: string[] = [];
    const replaced: Rdr2Installed['replaced'] = [];
    try {
      for (const p of st.plan.placements) {
        const from = join(st.staging, p.from);
        const to = join(game, p.to);
        if (!inside(st.staging, from) || !inside(game, to) || inside(join(game, DISABLED_DIR), to))
          throw new Error(`unsafe path ${p.to}`);
        if (existsSync(to)) {
          const backup = join(backupRoot, p.to);
          mkdirSync(dirname(backup), { recursive: true });
          renameSync(to, backup);
          replaced.push({ to: p.to, backup });
        }
        mkdirSync(dirname(to), { recursive: true });
        copyFileSync(from, to, constants.COPYFILE_EXCL);
        done.push(p.to);
      }
    } catch (e) {
      // Undo: what was copied moves aside (not deleted), what was replaced goes back.
      const aside = join(game, DISABLED_DIR, 'failed-install', String(stamp));
      for (const f of done) {
        try {
          mkdirSync(dirname(join(aside, f)), { recursive: true });
          renameSync(join(game, f), join(aside, f));
        } catch {
          /* left in place; listed in the log */
        }
      }
      for (const r of replaced) {
        try {
          renameSync(r.backup, join(game, r.to));
        } catch {
          /* the backup stays in "replaced" */
        }
      }
      this.deps.log(
        `RDR2 install of ${st.plan.name} failed and was undone: ${e instanceof Error ? e.message : e}`,
      );
      return {
        ok: false,
        message:
          (e as NodeJS.ErrnoException)?.code === 'EPERM' ||
          (e as NodeJS.ErrnoException)?.code === 'EACCES'
            ? `Windows wouldn’t let me change files there, so I undid ${st.plan.name}. ${NO_WRITE}`
            : `Couldn’t finish setting up ${st.plan.name}, so I undid it. Is a file in use?`,
      };
    }
    const rec: Rdr2Installed = {
      name: st.plan.name,
      at: stamp,
      source: st.preview.source,
      files: done,
      replaced,
      ...st.origin,
    };
    this.saveInstalled([rec, ...this.installed().filter((x) => x.name !== rec.name)]);
    this.cancel(id);
    this.deps.log(
      `RDR2: set up ${rec.name} (${done.length} files, ${replaced.length} replaced and kept)`,
    );
    return {
      ok: true,
      message: `${rec.name} is set up (${done.length} file${done.length === 1 ? '' : 's'}${replaced.length ? `, ${replaced.length} older file${replaced.length === 1 ? '' : 's'} kept in “Alton disabled mods/replaced”` : ''}).`,
    };
  }

  installed(): Rdr2Installed[] {
    try {
      const j = JSON.parse(readFileSync(join(this.home, 'rdr2-installed.json'), 'utf8')) as unknown;
      return Array.isArray(j) ? (j as Rdr2Installed[]) : [];
    } catch {
      return [];
    }
  }

  /** Take a mod Alton set up back out: its files move into "Alton disabled mods/removed", and
   *  anything it replaced goes back. */
  async remove(name: string): Promise<Rdr2Result> {
    const ready = await this.gameReady(true);
    if (ready) return ready;
    const rec = this.installed().find((x) => x.name === name);
    if (!rec) return { ok: false, message: 'I didn’t set that one up.' };
    const game = (await this.deps.status()).dir;
    const aside = join(
      game,
      DISABLED_DIR,
      'removed',
      `${rec.name.replace(/[<>:"/\\|?*]+/g, '_')}-${Date.now()}`,
    );
    let moved = 0;
    for (const f of rec.files) {
      const from = join(game, f);
      if (!inside(game, from) || !existsSync(from)) continue;
      mkdirSync(dirname(join(aside, f)), { recursive: true });
      renameSync(from, join(aside, f));
      moved++;
    }
    for (const r of rec.replaced)
      if (existsSync(r.backup) && !existsSync(join(game, r.to)))
        renameSync(r.backup, join(game, r.to));
    this.saveInstalled(this.installed().filter((x) => x.name !== name));
    this.deps.log(
      `RDR2: took out ${rec.name} (${moved} files moved to Alton disabled mods/removed)`,
    );
    return {
      ok: true,
      message: `${rec.name} is out (${moved} files moved to “Alton disabled mods”).`,
    };
  }

  /* ── Helpers ── */

  /** Can we go ahead? Getting and planning a mod never touches the game folder, so only
   *  installing and taking out need permission to change files there. */
  private async gameReady(needWrite = false): Promise<Rdr2Result | null> {
    const s = await this.deps.status();
    if (!s.found) return { ok: false, message: 'I can’t find Red Dead Redemption 2.' };
    if (s.running) return { ok: false, message: 'Close Red Dead Redemption 2 first.' };
    if (s.onlineReady)
      return { ok: false, message: 'Mods are off for Online. Use “Mods back on” first.' };
    if (needWrite && !s.writable) return { ok: false, message: NO_WRITE };
    return null;
  }

  private unpack(archive: string, dest: string): Promise<boolean> {
    const tar =
      this.deps.tar ?? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    return new Promise((ok) =>
      execFile(
        tar,
        ['-xf', archive, '-C', dest],
        { windowsHide: true, timeout: 10 * 60_000 },
        (e) => ok(!e),
      ),
    );
  }

  /** Every regular file under the staging folder (no links), or null if it's too big. */
  private walk(root: string): string[] | null {
    const out: string[] = [];
    let bytes = 0;
    const go = (dir: string, rel: string): boolean => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        const st = lstatSync(p);
        if (st.isSymbolicLink()) continue;
        const r = rel ? `${rel}/${n}` : n;
        if (st.isDirectory()) {
          if (!go(p, r)) return false;
        } else if (st.isFile()) {
          out.push(r);
          bytes += st.size;
          if (out.length > MAX_FILES || bytes > MAX_BYTES) return false;
        }
      }
      return true;
    };
    return go(root, '') ? out : null;
  }

  /** Is this file really from Nexus? Looks its MD5 up there. */
  /** Is this file really from Nexus? Looks its MD5 up there (and learns which mod/version). */
  private async identify(
    archive: string,
  ): Promise<{ text: string; modId?: number; version?: string }> {
    const k = await this.key.get().catch(() => '');
    if (!k)
      return {
        text: 'Not checked against Nexus (no Nexus key). Only install it if you trust where it came from.',
      };
    const md5 = await hashFile(archive, 'md5').catch(() => '');
    if (!md5) return { text: 'Couldn’t read the file to check it.' };
    const r = await this.nexus(`/games/${GAME}/mods/md5_search/${md5}.json`, k).catch(() => null);
    const hit = (Array.isArray(r?.json) ? r.json : [])[0] as
      | {
          mod?: { name?: string; mod_id?: number };
          file_details?: { name?: string; version?: string };
        }
      | undefined;
    return hit?.mod?.name
      ? {
          text: `Checked: this is exactly “${hit.file_details?.name ?? 'a file'}” from ${hit.mod.name} on Nexus.`,
          ...(hit.mod.mod_id ? { modId: hit.mod.mod_id } : {}),
          ...(hit.file_details?.version ? { version: hit.file_details.version } : {}),
        }
      : { text: 'Not found on Nexus. Only install it if you trust where it came from.' };
  }

  private async nexus(path: string, k: string): Promise<{ status: number; json: unknown }> {
    const r = await fetch(`${API}${path}`, {
      headers: {
        apikey: k,
        accept: 'application/json',
        'Application-Name': 'Alton',
        'Application-Version': app.getVersion(),
      },
      signal: AbortSignal.timeout(20_000),
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  }

  private async download(url: string, dest: string, name: string, hosts?: RegExp): Promise<void> {
    mkdirSync(dirname(dest), { recursive: true });
    const res = await fetch(url, { signal: AbortSignal.timeout(30 * 60_000) });
    if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
    // Redirects may only end up on the expected servers.
    if (hosts && !hosts.test(new URL(res.url).host))
      throw new Error('the download went somewhere unexpected');
    const total = Number(res.headers.get('content-length')) || 0;
    const out = createWriteStream(`${dest}.part`);
    this.progress = { name, pct: 0 };
    let got = 0;
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        if (!out.write(value)) await new Promise<void>((ok) => out.once('drain', () => ok()));
        if (total) this.progress = { name, pct: Math.round((got / total) * 100) };
      }
      await new Promise<void>((ok, bad) => out.end((e?: Error | null) => (e ? bad(e) : ok())));
    } catch (e) {
      out.destroy();
      rmSync(`${dest}.part`, { force: true });
      throw e;
    } finally {
      this.progress = null;
    }
    renameSync(`${dest}.part`, dest);
  }

  private saveInstalled(list: Rdr2Installed[]): void {
    const f = join(this.home, 'rdr2-installed.json');
    writeFileSync(`${f}.tmp`, JSON.stringify(list.slice(0, 500)));
    renameSync(`${f}.tmp`, f);
  }
}
