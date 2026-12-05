/** Sons of the Forest: a mod list, updates, and installing (see shared/sotf.ts for the layout).
 *  Alton finds each mod, skips what's already there, gets the archives, unpacks them into its
 *  own staging folder with Windows' tar, plans where every file goes (only ever under Mods/),
 *  and installs them all after the owner's one yes on screen.
 *  Sources (owner's rules): Nexus (Premium downloads here; free opens the Files page and Alton
 *  picks the file up from Downloads; both MD5-checked against Nexus when there's a key) and
 *  GitHub release assets (sha256-checked). Anything else, like sotf-mods.com where most of
 *  these mods live, is by hand: Alton opens the page, the owner downloads it, and Alton picks it
 *  up from Downloads and shows what it would install before anything happens.
 *  Safety: nothing from an archive is ever run; RedLoader itself is never installed this way;
 *  the game must be closed; a mod being replaced is copied to a backup first (its settings
 *  files stay where they are). */
import { app, safeStorage } from 'electron';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  cpSync,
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
import type { BatchItem, BatchView, Rdr2Preview, Rdr2Result } from '@shared/rdr2';
import {
  alreadyHave,
  cleanVersion,
  fromNexusMod,
  githubRepo,
  installOrder,
  isNewer,
  parseModList,
  pickMatch,
  type ModHit,
} from '@shared/rdr2-install';
import {
  SOTF_DOMAIN,
  SOTF_GAME_ID,
  parseManifest,
  planSotfInstall,
  type SotfPlan,
  type SotfStatus,
} from '@shared/sotf';
import { nexusSearch } from './nexus-graphql';
import { SecretStore } from './secret-store';

const API = 'https://api.nexusmods.com/v1';
const ARCHIVE = /\.(zip|7z|rar)$/i;
const MAX_FILES = 20_000;
const MAX_BYTES = 8 * 1024 ** 3;
const NEXUS_HOST = /(^|\.)nexus[\w.-]*\.(com|net)$/i;
const GITHUB_HOST = /(^|\.)(github\.com|githubusercontent\.com)$/i;

interface Origin {
  modId?: number;
  repo?: string;
  version?: string;
}
interface Staged {
  preview: Rdr2Preview;
  staging: string;
  plan: SotfPlan;
  origin: Origin;
}

export interface SotfInstallerDeps {
  status(): Promise<SotfStatus>;
  log(line: string): void;
  openExternal(url: string): void;
  /** Overrides for tests. */
  home?: string;
  downloads?: string;
  tar?: string;
  pollMs?: number;
  search?(q: { name?: string; id?: number }): Promise<ModHit[]>;
  premium?(): Promise<boolean>;
  /** md5 → which Nexus mod it is (tests answer straight away). */
  md5Lookup?(md5: string): Promise<{ modId: number; version: string; name: string } | null>;
}

const hashFile = (path: string, algo: 'md5' | 'sha256'): Promise<string> =>
  new Promise((ok, bad) => {
    const h = createHash(algo);
    createReadStream(path)
      .on('data', (d) => h.update(d))
      .on('end', () => ok(h.digest('hex')))
      .on('error', bad);
  });
const sameFile = (a: string, b: string): boolean => {
  try {
    const sa = statSync(a);
    const sb = statSync(b);
    return (
      sa.isFile() && sb.isFile() && sa.size === sb.size && readFileSync(a).equals(readFileSync(b))
    );
  } catch {
    return false;
  }
};
const inside = (root: string, p: string): boolean => resolve(p).startsWith(resolve(root) + sep);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** A Nexus Sons of the Forest link's mod number. */
const sotfNexusId = (url: string): number | null => {
  const m = /nexusmods\.com\/sonsoftheforest\/mods\/(\d{1,7})/i.exec(url);
  return m ? Number(m[1]) : null;
};

export class SotfInstaller {
  private items: BatchItem[] = [];
  private running = false;
  private stop = false;
  private mode: BatchView['mode'] = 'list';
  private premium: boolean | null = null;
  private staged = new Map<string, Staged>();
  private readonly home: string;
  private readonly key: SecretStore;

  constructor(private readonly deps: SotfInstallerDeps) {
    this.home = deps.home ?? app.getPath('userData');
    this.key = new SecretStore(join(this.home, 'nexus-key.bin'), safeStorage);
  }

  view(): BatchView {
    return { items: this.items, running: this.running, premium: this.premium, mode: this.mode };
  }

  /* ── Finding ── */

  async find(text: string): Promise<BatchView> {
    this.clear();
    this.mode = 'list';
    // parseModList reads Nexus links for RDR2; the swap lets it read Sons of the Forest ones.
    const qs = parseModList(
      text.replace(/nexusmods\.com\/sonsoftheforest/gi, 'nexusmods.com/reddeadredemption2'),
    );
    const s = await this.deps.status();
    const mine = s.mods;
    const record = this.record();
    const haveName = (n: string): string | null =>
      alreadyHave(
        n,
        mine.flatMap((m) => [m.name, m.id]),
      );
    this.items = qs.map((q, i) => ({
      key: String(i),
      text: q.text,
      scriptHook: false,
      group: q.group,
      state: 'looking',
      match: null,
      others: [],
    }));
    const one = async (q: (typeof qs)[number], it: BatchItem): Promise<void> => {
      // A page Alton doesn't download from (sotf-mods.com, Discord…): by hand.
      if (q.byHand) {
        const slug = /sotf-mods\.com\/mods\/[\w.-]+\/([\w.-]+)/i.exec(q.byHand)?.[1] ?? '';
        const have = mine.find((m) => slug && m.id.toLowerCase() === slug.toLowerCase());
        if (have) {
          it.state = 'have';
          it.have = have.version;
          it.message = `Already installed (${have.name}${have.version ? ` v${have.version}` : ''}).`;
        } else this.byHandItem(it, q.byHand);
        return;
      }
      if (q.repo) {
        const rel = await this.githubLatest(q.repo).catch(() => null);
        if (!rel) {
          it.state = 'not-found';
          it.message = `Couldn’t find releases for ${q.repo} on GitHub.`;
          return;
        }
        it.match = {
          source: 'github',
          modId: 0,
          repo: q.repo,
          name: q.text && q.text !== q.url ? q.text : (q.repo.split('/')[1] ?? q.repo),
          summary: '',
          author: q.repo.split('/')[0] ?? '',
          endorsements: 0,
          version: cleanVersion(rel.tag),
        };
        const have = mine.find(
          (m) => m.url && githubRepo(m.url)?.toLowerCase() === q.repo?.toLowerCase(),
        );
        this.markHave(it, have?.version, have?.name);
        return;
      }
      if (q.modId) {
        it.match = (await this.search({ id: q.modId }))[0] ?? null;
      } else {
        const named = haveName(q.text);
        if (named) {
          const m = mine.find((x) => x.name === named || x.id === named);
          it.state = 'have';
          it.have = m?.version;
          it.message = `Already installed (${named}).`;
          return;
        }
        const p = pickMatch(q.text, await this.search({ name: q.text }));
        it.match = p.best;
        it.others = p.others;
        if (p.best && !p.sure) it.state = 'unsure';
      }
      if (!it.match) {
        // Most Sons of the Forest mods live on sotf-mods.com, not Nexus.
        this.byHandItem(
          it,
          `https://sotf-mods.com/search?q=${encodeURIComponent(q.text.slice(0, 60))}`,
          'Not on Nexus. It’s probably on sotf-mods.com: Alton opens the search, you download it, and Alton installs it.',
        );
        return;
      }
      const hit = it.match;
      const byRecord = Object.entries(record).find(([, o]) => o.modId === hit.modId)?.[0];
      const byUrl = mine.find((m) => sotfNexusId(m.url) === hit.modId);
      const have =
        mine.find((m) => m.id === byRecord) ??
        byUrl ??
        mine.find(
          (m) =>
            m.name ===
            alreadyHave(
              hit.name,
              mine.map((x) => x.name),
            ),
        );
      if (it.state === 'unsure' && !have) return;
      this.markHave(it, have?.version, have?.name);
    };
    for (let i = 0; i < qs.length; i += 6)
      await Promise.all(
        qs.slice(i, i + 6).map(async (q, k) => {
          const it = this.items[i + k];
          if (!it) return;
          try {
            await one(q, it);
          } catch {
            it.state = 'not-found';
          }
        }),
      );
    this.pickInGroups();
    return this.view();
  }

  private byHandItem(it: BatchItem, link: string, message?: string): void {
    it.state = 'by-hand';
    it.link = link;
    it.message =
      message ??
      'Alton doesn’t download from this site: it opens the page, you download the file, and Alton installs it from your Downloads.';
  }

  private markHave(it: BatchItem, version: string | undefined, name: string | undefined): void {
    if (!it.match) return;
    if (name === undefined) {
      it.state = 'found';
      return;
    }
    it.have = version ?? '';
    it.latest = it.match.version;
    it.state = isNewer(version, it.match.version) ? 'update' : 'have';
    it.message =
      it.state === 'update'
        ? `Update: ${version} → ${it.match.version}.`
        : `Already installed (${name}).`;
  }

  private pickInGroups(): void {
    const groups = new Map<number, BatchItem[]>();
    for (const it of this.items) groups.set(it.group, [...(groups.get(it.group) ?? []), it]);
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      const first = g.find((i) => ['found', 'update', 'have', 'by-hand'].includes(i.state));
      for (const i of g)
        if (i !== first && ['found', 'unsure', 'update', 'by-hand'].includes(i.state))
          i.state = 'choice';
    }
  }

  choose(key: string, pick: { modId?: number; repo?: string } | 'install' | 'skip'): BatchView {
    const it = this.items.find((x) => x.key === key);
    if (!it || this.running) return this.view();
    if (pick === 'skip') it.state = 'skipped';
    else if (pick === 'install') {
      it.state = it.match ? 'found' : it.link ? 'by-hand' : it.state;
      for (const o of this.items)
        if (
          o !== it &&
          o.group === it.group &&
          ['found', 'update', 'unsure', 'by-hand'].includes(o.state)
        )
          o.state = 'choice';
    } else {
      const all = [it.match, ...it.others].filter((h): h is ModHit => !!h);
      const hit = all.find((h) => h.modId === pick.modId);
      if (hit) {
        it.others = all.filter((h) => h !== hit);
        it.match = hit;
        it.state = 'found';
      }
    }
    return this.view();
  }

  /** Updates for installed mods Alton can check: ones from Nexus or GitHub (by their own link,
   *  or because Alton installed them). sotf-mods.com has no version check Alton can use. */
  async checkUpdates(): Promise<BatchView> {
    this.clear();
    this.mode = 'updates';
    const s = await this.deps.status();
    const record = this.record();
    const items: BatchItem[] = [];
    for (const m of s.mods.filter((x) => x.on)) {
      const o = record[m.id] ?? {};
      const modId = o.modId ?? sotfNexusId(m.url);
      const repo = o.repo ?? (m.url ? githubRepo(m.url) : null);
      let hit: ModHit | null = null;
      try {
        if (modId) hit = (await this.search({ id: modId }))[0] ?? null;
        else if (repo) {
          const rel = await this.githubLatest(repo);
          if (rel)
            hit = {
              source: 'github',
              modId: 0,
              repo,
              name: m.name,
              summary: '',
              author: repo.split('/')[0] ?? '',
              endorsements: 0,
              version: cleanVersion(rel.tag),
            };
        }
      } catch {
        hit = null;
      }
      if (!hit) continue;
      const newer = isNewer(m.version, hit.version);
      items.push({
        key: m.id,
        text: m.name,
        scriptHook: false,
        group: items.length,
        state: newer ? 'update' : 'have',
        match: hit,
        others: [],
        have: m.version,
        latest: hit.version,
        ...(newer === null ? { message: 'Can’t compare versions.' } : {}),
      });
    }
    this.items = items.sort(
      (a, b) =>
        Number(b.state === 'update') - Number(a.state === 'update') || a.text.localeCompare(b.text),
    );
    return this.view();
  }

  /* ── Getting ── */

  start(): BatchView {
    if (this.running) return this.view();
    this.running = true;
    this.stop = false;
    void this.run().finally(() => {
      this.running = false;
    });
    return this.view();
  }

  cancel(): BatchView {
    this.stop = true;
    return this.view();
  }

  private async run(): Promise<void> {
    this.premium = await (this.deps.premium?.() ?? this.isPremium()).catch(() => false);
    // Libraries other mods need go first.
    const lib = (n: string): number => (/lib|core|api|events|sdk|framework/i.test(n) ? 0 : 1);
    const todo = installOrder(
      this.items
        .filter(
          (i) =>
            (['found', 'update', 'failed'].includes(i.state) && i.match) ||
            (i.state === 'by-hand' && i.link),
        )
        .map((i) => ({ key: i.key, name: i.match?.name ?? i.text })),
    )
      .sort((a, b) => lib(a.name) - lib(b.name))
      .map((x) => this.items.find((i) => i.key === x.key))
      .filter((i): i is BatchItem => !!i);
    for (const it of todo) {
      if (this.stop) break;
      const byHand = !it.match;
      it.state = 'getting';
      it.message = undefined;
      try {
        const r = byHand
          ? await this.fromPage(it)
          : it.match?.source === 'github'
            ? await this.fromGitHub(it.match.repo ?? '')
            : await this.fromNexus(it);
        it.preview = r.preview;
        if (r.preview && !r.preview.problem && r.preview.files.length === r.preview.same.length) {
          this.cancelStaged(r.preview.id);
          it.preview = undefined;
          it.state = 'have';
          it.message = 'Already installed (the same files are there).';
        } else {
          it.state = r.preview && !r.preview.problem ? 'ready' : 'failed';
          it.message = r.preview?.problem ?? (r.preview ? undefined : r.result.message);
        }
      } catch (e) {
        it.state = 'failed';
        it.message = e instanceof Error ? e.message : 'Something went wrong.';
      }
    }
  }

  /** The newest archive that turns up in Downloads after `since` and matches. */
  private async waitForDownload(
    it: BatchItem,
    match: (name: string) => boolean,
    since: number,
  ): Promise<string | null> {
    const dir = this.deps.downloads ?? join(homedir(), 'Downloads');
    const poll = this.deps.pollMs ?? 2000;
    const found = (): string | null => {
      try {
        const f = readdirSync(dir)
          .filter((n) => ARCHIVE.test(n) && match(n))
          .map((n) => ({ n, t: statSync(join(dir, n)).mtimeMs }))
          .filter((x) => x.t >= since)
          .sort((a, b) => b.t - a.t)[0];
        return f ? join(dir, f.n) : null;
      } catch {
        return null;
      }
    };
    let file = found();
    const until = Date.now() + 15 * 60_000;
    while (!file && Date.now() < until && !this.stop) {
      it.state = 'waiting-download';
      await sleep(poll);
      file = found();
    }
    if (!file) return null;
    // Wait until the browser has finished writing it.
    let size = -1;
    while (existsSync(file) && statSync(file).size !== size) {
      size = statSync(file).size;
      await sleep(Math.min(poll, 1500));
    }
    it.state = 'getting';
    return file;
  }

  /** A site Alton doesn't download from: open the page and pick up what the owner downloads. */
  private async fromPage(it: BatchItem): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const link = it.link ?? '';
    const since = Date.now() - 5_000;
    this.deps.openExternal(link);
    it.message = 'Download it on the page that opened; Alton picks it up from your Downloads.';
    const file = await this.waitForDownload(it, () => true, since);
    if (!file)
      return { result: { ok: false, message: 'Didn’t see a download arrive, so I moved on.' } };
    let host = 'its page';
    try {
      host = new URL(link).host;
    } catch {
      /* keep the words */
    }
    return this.prepare(file, {
      source: `You downloaded this yourself from ${host}. It isn’t checked like Nexus files are, so only install mods you trust.`,
    });
  }

  /** Nexus: Premium downloads it here; free opens the Files page and waits for the download. */
  private async fromNexus(it: BatchItem): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const modId = it.match?.modId ?? 0;
    const origin = { modId, version: it.match?.version ?? '' };
    if (!this.premium) {
      const since = Date.now() - 60_000;
      this.deps.openExternal(`https://www.nexusmods.com/${SOTF_DOMAIN}/mods/${modId}?tab=files`);
      it.message = 'Press “Manual download” (then “Slow download”) on its main file.';
      const file = await this.waitForDownload(it, (n) => fromNexusMod(n, modId), since);
      if (!file)
        return { result: { ok: false, message: 'Didn’t see its download arrive, so I moved on.' } };
      return this.prepare(file, { origin, expectModId: modId });
    }
    const k = (await this.key.get()) ?? '';
    const files = (await this.nexus(`/games/${SOTF_DOMAIN}/mods/${modId}/files.json`, k)) as {
      files?: Array<{
        file_id?: number;
        file_name?: string;
        category_name?: string | null;
        is_primary?: boolean;
        uploaded_timestamp?: number;
      }>;
    } | null;
    const main = mainFiles(
      (files?.files ?? []).map((f) => ({
        id: f.file_id ?? 0,
        name: f.file_name ?? '',
        category: f.category_name ?? '',
        primary: f.is_primary === true,
        at: f.uploaded_timestamp ?? 0,
      })),
    )[0];
    if (!main) return { result: { ok: false, message: 'It has no single main file to pick.' } };
    const links = (await this.nexus(
      `/games/${SOTF_DOMAIN}/mods/${modId}/files/${main.id}/download_link.json`,
      k,
    )) as Array<{ URI?: string }> | null;
    const url =
      (Array.isArray(links) ? links : []).find((l) => typeof l.URI === 'string')?.URI ?? '';
    if (!/^https:\/\//i.test(url) || !NEXUS_HOST.test(new URL(url).host))
      return { result: { ok: false, message: 'Nexus didn’t give a download link.' } };
    const dest = join(
      this.home,
      'sotf-downloads',
      (main.name || `${modId}.zip`).replace(/[<>:"/\\|?*]+/g, '_'),
    );
    await this.download(url, dest, NEXUS_HOST);
    return this.prepare(dest, { origin, expectModId: modId });
  }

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
    const pick =
      assets.find((a) => !/source|src|debug|pdb|symbols/i.test(a.name ?? '')) ?? assets[0];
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

  private async fromGitHub(repo: string): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const rel = await this.githubLatest(repo);
    if (!rel?.asset)
      return {
        result: {
          ok: false,
          message: `${repo}’s latest release has no .zip/.7z/.rar to install. Its page says how to set it up.`,
        },
      };
    if (rel.asset.size > 2 * 1024 ** 3)
      return { result: { ok: false, message: 'That release is too big to set up automatically.' } };
    const dest = join(this.home, 'sotf-downloads', rel.asset.name.replace(/[<>:"/\\|?*]+/g, '_'));
    await this.download(rel.asset.url, dest, GITHUB_HOST);
    if (rel.asset.digest?.startsWith('sha256:')) {
      if ((await hashFile(dest, 'sha256')) !== rel.asset.digest.slice(7).toLowerCase()) {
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
      origin: { repo, version: cleanVersion(rel.tag) },
      source: `From GitHub: ${repo}, release ${rel.tag}${rel.asset.digest ? ' (checksum matched)' : ''}. GitHub isn’t moderated like Nexus: only install projects you trust.`,
    });
  }

  /* ── Planning and installing ── */

  /** Unpack into Alton's staging folder and plan it. The game folder isn't touched. */
  async prepare(
    archive: string,
    opts: { origin?: Origin; source?: string; expectModId?: number } = {},
  ): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const name = archive.split(/[\\/]/).pop() ?? 'mod.zip';
    let source = opts.source ?? '';
    if (!opts.source) {
      const md5 = await hashFile(archive, 'md5').catch(() => '');
      const hit = md5 ? await this.md5Lookup(md5).catch(() => null) : null;
      if (opts.expectModId && hit && hit.modId !== opts.expectModId)
        return {
          result: {
            ok: false,
            message: `${name} isn’t the file from that Nexus mod (Nexus says it’s ${hit.name}), so I left it alone.`,
          },
        };
      source = hit
        ? `Checked: this is exactly ${hit.name}${hit.version ? ` ${hit.version}` : ''} from Nexus.`
        : 'Not checked against Nexus (no Nexus key, or Nexus doesn’t know this file). Only install it if you trust where it came from.';
    }
    const id = randomUUID();
    const staging = join(this.home, 'sotf-staging', id);
    mkdirSync(staging, { recursive: true });
    const files = (await this.unpack(archive, staging)) ? this.walk(staging) : null;
    if (!files) {
      rmSync(staging, { recursive: true, force: true });
      return {
        result: {
          ok: false,
          message: `I couldn’t unpack ${name} (damaged, password-protected, or too big).`,
        },
      };
    }
    const plan = planSotfInstall(files, name);
    const s = await this.deps.status();
    const manifests = plan.ids.map((mid) => {
      const p = plan.placements.find(
        (x) => x.to.toLowerCase() === `mods/${mid}/manifest.json`.toLowerCase(),
      );
      let text = '';
      try {
        text = p ? readFileSync(join(staging, p.from), 'utf8').slice(0, 200_000) : '';
      } catch {
        /* no manifest */
      }
      return parseManifest(text, mid);
    });
    const haveIds = new Set([
      ...s.mods.filter((m) => m.on).map((m) => m.id.toLowerCase()),
      ...plan.ids.map((x) => x.toLowerCase()),
      ...manifests.map((m) => m.id.toLowerCase()),
    ]);
    const needs = [...new Set(manifests.flatMap((m) => m.dependencies))].filter(
      (d) => !haveIds.has(d.toLowerCase()),
    );
    const off = plan.ids.filter((mid) =>
      s.mods.some((m) => !m.on && m.file.toLowerCase() === mid.toLowerCase()),
    );
    const problem =
      plan.problem ??
      (off.length
        ? `${off.join(', ')} is switched off. Switch it back on first, then install the new version.`
        : undefined);
    const preview: Rdr2Preview = {
      id,
      name: manifests[0]?.name || name.replace(ARCHIVE, ''),
      kind: 'unknown',
      files: plan.placements.map((p) => p.to),
      replaces: plan.placements
        .filter((p) => s.dir && existsSync(join(s.dir, p.to)))
        .map((p) => p.to),
      skipped: plan.skipped,
      hints: manifests
        .map((m) => m.description)
        .filter(Boolean)
        .slice(0, 3),
      missing: needs.map(
        (d) =>
          `Needs “${d}”, which isn’t installed. Add it to your list (it’s usually on sotf-mods.com).`,
      ),
      source,
      same: plan.placements
        .filter((p) => s.dir && sameFile(join(staging, p.from), join(s.dir, p.to)))
        .map((p) => p.to),
      ...(problem ? { problem } : {}),
    };
    const origin: Origin = {
      ...opts.origin,
      version: manifests[0]?.version || opts.origin?.version,
    };
    this.staged.set(id, { preview, staging, plan, origin });
    return {
      result: problem
        ? { ok: false, message: problem }
        : { ok: true, message: `Ready to install ${preview.name}.` },
      preview,
    };
  }

  /** Put a prepared mod into Mods/ (the game closed; anything it replaces is backed up first). */
  async install(id: string): Promise<Rdr2Result> {
    const st = this.staged.get(id);
    if (!st) return { ok: false, message: 'That’s no longer ready. Get it again.' };
    if (st.preview.problem) return { ok: false, message: st.preview.problem };
    const s = await this.deps.status();
    if (!s.found) return { ok: false, message: 'I can’t find Sons of the Forest.' };
    if (s.running) return { ok: false, message: 'Close Sons of the Forest first.' };
    if (!s.canWrite) return { ok: false, message: 'Alton can’t write to the Mods folder.' };
    const mods = join(s.dir, 'Mods');
    for (const p of st.plan.placements)
      if (!inside(mods, join(s.dir, p.to)))
        return { ok: false, message: 'Unsafe path; nothing installed.' };
    // Back up what's being replaced (copied, so settings files in its folder stay put).
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    for (const mid of st.plan.ids) {
      const old = [`${mid}.dll`, mid].filter((n) => existsSync(join(mods, n)));
      if (!old.length) continue;
      const to = join(this.home, 'sotf-backups', `${mid} ${stamp}`);
      mkdirSync(to, { recursive: true });
      for (const n of old) cpSync(join(mods, n), join(to, n), { recursive: true });
    }
    try {
      for (const p of st.plan.placements) {
        const dest = join(s.dir, p.to);
        mkdirSync(dirname(dest), { recursive: true });
        cpSync(join(st.staging, p.from), dest);
      }
    } catch {
      return {
        ok: false,
        message: `Windows stopped Alton part-way through installing ${st.preview.name}. The old version is backed up in Alton’s “sotf-backups” folder.`,
      };
    }
    const rec = this.record();
    for (const mid of st.plan.ids) rec[mid] = { ...st.origin, at: Date.now() };
    this.saveRecord(rec);
    this.cancelStaged(id);
    this.deps.log(
      `Sons of the Forest: installed ${st.preview.name} (${st.plan.placements.length} files)`,
    );
    return {
      ok: true,
      message: `${st.preview.name} is installed. It loads next time you start the game.`,
    };
  }

  /** Install everything that's ready (after the owner's one yes on screen). */
  async installAll(): Promise<{ result: Rdr2Result; view: BatchView }> {
    if (this.running)
      return {
        result: { ok: false, message: 'Still getting mods: wait for it to finish.' },
        view: this.view(),
      };
    let ok = 0;
    const failed: string[] = [];
    for (const it of this.items.filter((i) => i.state === 'ready' && i.preview)) {
      const r = await this.install(it.preview?.id ?? '');
      it.state = r.ok ? 'installed' : 'failed';
      it.message = r.message;
      if (r.ok) ok++;
      else failed.push(it.match?.name ?? it.text);
    }
    return {
      result: {
        ok: failed.length === 0,
        message: `${ok} mod${ok === 1 ? '' : 's'} installed${failed.length ? `; ${failed.join(', ')} didn’t (see each one)` : ''}.`,
      },
      view: this.view(),
    };
  }

  clear(): void {
    for (const it of this.items) if (it.preview) this.cancelStaged(it.preview.id);
    this.items = [];
  }

  private cancelStaged(id: string): void {
    const st = this.staged.get(id);
    if (st) rmSync(st.staging, { recursive: true, force: true });
    this.staged.delete(id);
  }

  /* ── Bits ── */

  private record(): Record<string, Origin & { at?: number }> {
    try {
      const j: unknown = JSON.parse(readFileSync(join(this.home, 'sotf-installed.json'), 'utf8'));
      return j && typeof j === 'object' ? (j as Record<string, Origin>) : {};
    } catch {
      return {};
    }
  }
  private saveRecord(r: Record<string, Origin & { at?: number }>): void {
    const f = join(this.home, 'sotf-installed.json');
    writeFileSync(`${f}.tmp`, JSON.stringify(r));
    renameSync(`${f}.tmp`, f);
  }

  private search(q: { name?: string; id?: number }): Promise<ModHit[]> {
    return this.deps.search
      ? this.deps.search(q)
      : nexusSearch({ domain: SOTF_DOMAIN, id: SOTF_GAME_ID }, q);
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

  private async isPremium(): Promise<boolean> {
    const k = await this.key.get().catch(() => '');
    if (!k) return false;
    const me = (await this.nexus('/users/validate.json', k)) as { is_premium?: boolean } | null;
    return me?.is_premium === true;
  }

  private async md5Lookup(
    md5: string,
  ): Promise<{ modId: number; version: string; name: string } | null> {
    if (this.deps.md5Lookup) return this.deps.md5Lookup(md5);
    const k = await this.key.get().catch(() => '');
    if (!k) return null;
    const r = await this.nexus(`/games/${SOTF_DOMAIN}/mods/md5_search/${md5}.json`, k);
    const hit = (Array.isArray(r) ? r : [])[0] as
      { mod?: { name?: string; mod_id?: number }; file_details?: { version?: string } } | undefined;
    return hit?.mod?.mod_id
      ? {
          modId: hit.mod.mod_id,
          name: hit.mod.name ?? '',
          version: hit.file_details?.version ?? '',
        }
      : null;
  }

  private async nexus(path: string, k: string): Promise<unknown> {
    const r = await fetch(`${API}${path}`, {
      headers: {
        apikey: k,
        accept: 'application/json',
        'Application-Name': 'Alton',
        'Application-Version': app.getVersion(),
      },
      signal: AbortSignal.timeout(20_000),
    });
    return r.json().catch(() => null);
  }

  private async download(url: string, dest: string, hosts: RegExp): Promise<void> {
    mkdirSync(dirname(dest), { recursive: true });
    const res = await fetch(url, { signal: AbortSignal.timeout(30 * 60_000) });
    if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
    if (!hosts.test(new URL(res.url).host))
      throw new Error('the download went somewhere unexpected');
    const out = createWriteStream(`${dest}.part`);
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!out.write(value)) await new Promise<void>((ok) => out.once('drain', () => ok()));
      }
      await new Promise<void>((ok, bad) => out.end((e?: Error | null) => (e ? bad(e) : ok())));
    } catch (e) {
      out.destroy();
      rmSync(`${dest}.part`, { force: true });
      throw e;
    }
    renameSync(`${dest}.part`, dest);
  }
}
