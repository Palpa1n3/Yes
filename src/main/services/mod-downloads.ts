/** Mod downloads (Stage H2): downloads a file the owner chose in Browse mods, one at a time,
 *  with progress, retries for network trouble, and a hash check against the site:
 *  - Modrinth: the version's own file on cdn.modrinth.com, checked by SHA-512.
 *  - Nexus Mods: Premium only (Nexus's rules); checked by the MD5 Nexus lists for that file, or
 *    else Nexus's MD5 lookup must name that exact file. Free accounts get the file's page opened.
 *  - Steam Workshop: never downloaded by Alton (Steam does it).
 *  A file that fails its check is thrown away, never kept. Nothing is unpacked or run here. */
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  ACTIVE,
  hostAllowed,
  nexusFilePage,
  retryable,
  retryAfter,
  safeFileName,
  type ModDownload,
} from '@shared/mod-downloads';
import { oneLine, type GameSource } from '@shared/mod-sources';

const MODRINTH = 'https://api.modrinth.com/v2';
const NEXUS_V1 = 'https://api.nexusmods.com/v1';
const MAX_BYTES = 8 * 1024 ** 3;
const TRIES = 3;
const KEEP = 100;

export interface DownloadFs {
  exists(p: string): boolean;
  mkdir(p: string): void;
  /** A stream to write a new file. */
  create(p: string): { write(b: Uint8Array): Promise<void>; close(): Promise<void>; abort(): void };
  rename(a: string, b: string): void;
  remove(p: string): void;
  read(p: string): string | null;
  writeText(p: string, t: string): void;
}

export interface ModDownloadsDeps {
  fetch: typeof fetch;
  fs: DownloadFs;
  /** userData/mod-downloads */
  dir: string;
  version: string;
  /** The owner's Nexus key (stays in main), or ''. */
  nexusKey(): Promise<string>;
  openExternal(url: string): void;
  log(line: string): void;
  onChange(list: ModDownload[]): void;
  now?(): number;
  sleep?(ms: number): Promise<void>;
}

export interface StartRequest {
  gameKey: string;
  gameName: string;
  src: GameSource;
  modId: string;
  fileId: string;
  modName: string;
}

/** What to fetch, and how to check it. */
interface Target {
  url: string;
  fileName: string;
  version: string;
  size: number;
  hash: { algo: 'sha512' | 'md5'; hex: string; label: string } | null;
  meta?: { loaders: string[]; gameVersions: string[] };
}

class Stop extends Error {}
class Again extends Error {
  constructor(
    message: string,
    readonly waitMs = 0,
  ) {
    super(message);
  }
}

export class ModDownloads {
  private list: ModDownload[] = [];
  private readonly controllers = new Map<string, AbortController>();
  private readonly reqs = new Map<string, StartRequest>();
  private running = false;
  private premium: { key: string; yes: boolean } | null = null;
  private lastEmit = 0;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly d: ModDownloadsDeps) {
    this.now = d.now ?? Date.now;
    this.sleep = d.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    try {
      const saved = JSON.parse(d.fs.read(this.file) ?? '[]') as ModDownload[];
      // Anything unfinished when Alton closed has stopped.
      this.list = (Array.isArray(saved) ? saved : []).map((x) =>
        ACTIVE.includes(x.state)
          ? { ...x, state: 'failed', message: 'Stopped when Alton closed. Try again.' }
          : x,
      );
    } catch {
      this.list = [];
    }
  }

  private get file(): string {
    return join(this.d.dir, 'downloads.json');
  }

  all(): ModDownload[] {
    return this.list.map((x) => ({ ...x }));
  }

  get(id: string): ModDownload | undefined {
    return this.list.find((x) => x.id === id);
  }

  private save(force = true): void {
    const t = this.now();
    if (!force && t - this.lastEmit < 250) return;
    this.lastEmit = t;
    this.list = this.list.slice(0, KEEP);
    try {
      this.d.fs.mkdir(this.d.dir);
      this.d.fs.writeText(this.file, JSON.stringify(this.list));
    } catch {
      /* the list still works this session */
    }
    this.d.onChange(this.all());
  }

  private set(id: string, patch: Partial<ModDownload>, force = true): void {
    const x = this.get(id);
    if (!x) return;
    Object.assign(x, patch);
    this.save(force);
  }

  /** Add a download to the list (it starts when it's its turn). */
  async start(r: StartRequest): Promise<{ ok: boolean; message: string; id?: string }> {
    if (r.src.source === 'workshop')
      return { ok: false, message: 'Steam downloads Workshop items: subscribe in Steam.' };
    const modId = r.modId.replace(/[^\w.-]/g, '').slice(0, 40);
    const fileId = r.fileId.replace(/[^\w.-]/g, '').slice(0, 40);
    if (!modId || !fileId) return { ok: false, message: 'No file chosen.' };
    const same = this.list.find(
      (x) => x.source === r.src.source && x.fileId === fileId && ACTIVE.includes(x.state),
    );
    if (same) return { ok: true, message: 'That file is already downloading.', id: same.id };

    if (r.src.source === 'nexus') {
      const key = await this.d.nexusKey().catch(() => '');
      const [domain = ''] = r.src.ref.split(':');
      if (!key || !(await this.isPremium(key))) {
        this.d.openExternal(nexusFilePage(domain, modId, fileId));
        const id = randomUUID();
        this.list.unshift({
          id,
          gameKey: r.gameKey,
          gameName: r.gameName,
          source: 'nexus',
          modId,
          fileId,
          ref: r.src.ref,
          modName: oneLine(r.modName, 120),
          fileName: '',
          version: '',
          got: 0,
          total: 0,
          state: 'manual',
          tries: 0,
          message: key
            ? 'Nexus only lets Premium members download from other apps, so I opened the file on Nexus. Press “Manual download” there.'
            : 'Opened the file on Nexus to download by hand. (Add your Nexus key in Games › Cyberpunk mods to let Premium downloads happen here.)',
          startedAt: this.now(),
          finishedAt: this.now(),
        });
        this.save();
        return { ok: true, message: this.list[0]?.message ?? '', id };
      }
    }

    const id = randomUUID();
    this.reqs.set(id, { ...r, modId, fileId });
    this.list.unshift({
      id,
      gameKey: r.gameKey,
      gameName: r.gameName,
      source: r.src.source,
      modId,
      fileId,
      ref: r.src.ref,
      modName: oneLine(r.modName, 120),
      fileName: '',
      version: '',
      got: 0,
      total: 0,
      state: 'queued',
      tries: 0,
      message: 'Waiting…',
      startedAt: this.now(),
    });
    this.save();
    this.d.log(
      `Mod download queued: ${r.modName} (${r.src.source} file ${fileId}) for ${r.gameName}`,
    );
    void this.pump();
    return { ok: true, message: 'Downloading. Progress shows in the list.', id };
  }

  cancel(id: string): { ok: boolean; message: string } {
    const x = this.get(id);
    if (!x || !ACTIVE.includes(x.state)) return { ok: false, message: 'That isn’t downloading.' };
    this.controllers.get(id)?.abort();
    this.set(id, { state: 'cancelled', message: 'Cancelled.', finishedAt: this.now() });
    return { ok: true, message: 'Cancelled.' };
  }

  /** Try a failed or cancelled download again. */
  retry(id: string): { ok: boolean; message: string } {
    const x = this.get(id);
    if (!x || !this.reqs.has(id) || !['failed', 'cancelled'].includes(x.state))
      return {
        ok: false,
        message: 'Start it again from the mod’s details (Alton was restarted since).',
      };
    this.set(id, { state: 'queued', tries: 0, got: 0, message: 'Waiting…' });
    void this.pump();
    return { ok: true, message: 'Trying again.' };
  }

  /** Take it off the list (a downloaded file stays where it is). */
  forget(id: string): { ok: boolean; message: string } {
    const x = this.get(id);
    if (!x) return { ok: false, message: 'Not on the list.' };
    if (ACTIVE.includes(x.state)) this.cancel(id);
    this.list = this.list.filter((y) => y.id !== id);
    this.reqs.delete(id);
    this.save();
    return { ok: true, message: 'Taken off the list.' };
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const next = [...this.list].reverse().find((x) => x.state === 'queued');
        if (!next) break;
        await this.run(next.id);
      }
    } finally {
      this.running = false;
    }
  }

  private async run(id: string): Promise<void> {
    const req = this.reqs.get(id);
    if (!req) return this.set(id, { state: 'failed', message: 'Start it again.' });
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      if (this.get(id)?.state !== 'queued' && this.get(id)?.state !== 'downloading') return;
      this.set(id, { state: 'downloading', tries: attempt, got: 0, message: 'Starting…' });
      const ac = new AbortController();
      this.controllers.set(id, ac);
      try {
        // A fresh link every attempt (Nexus links run out).
        const t = await this.target(req, ac.signal);
        if (ac.signal.aborted) return;
        this.set(id, {
          fileName: t.fileName,
          version: t.version,
          total: t.size,
          ...(t.meta ? { meta: t.meta } : {}),
        });
        const path = await this.fetchTo(id, req, t, ac.signal);
        this.set(id, {
          state: 'done',
          path,
          checked: t.hash?.label,
          message: `Downloaded and checked (${t.hash?.label}).`,
          finishedAt: this.now(),
        });
        this.d.log(`Mod downloaded: ${t.fileName} for ${req.gameName} (${t.hash?.label})`);
        return;
      } catch (e) {
        if (this.get(id)?.state === 'cancelled') return;
        const msg = e instanceof Error ? e.message : String(e);
        if (e instanceof Again && attempt < TRIES) {
          const wait = e.waitMs || attempt * 3000;
          this.set(id, {
            state: 'downloading',
            message: `${msg} Trying again in ${Math.round(wait / 1000)} s…`,
          });
          await this.sleep(wait);
          continue;
        }
        this.set(id, {
          state: 'failed',
          message: e instanceof Again ? `${msg} Gave up after ${TRIES} tries.` : msg,
          finishedAt: this.now(),
        });
        this.d.log(`Mod download failed: ${req.modName}: ${msg}`);
        return;
      } finally {
        this.controllers.delete(id);
      }
    }
  }

  private async api(url: string, headers: Record<string, string>, signal: AbortSignal) {
    let r: Response;
    try {
      r = await this.d.fetch(url, {
        headers: { 'User-Agent': `Alton-desktop-assistant/${this.d.version}`, ...headers },
        signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
      });
    } catch (e) {
      if (signal.aborted) throw new Stop('Cancelled.');
      throw new Again(`Couldn’t reach the site (${e instanceof Error ? e.name : 'network'}).`);
    }
    if (retryable(r.status))
      throw new Again(
        `The site was busy (${r.status}).`,
        r.status === 429 ? retryAfter(r.headers.get('retry-after'), 30_000) : 0,
      );
    return r;
  }

  private nexusHeaders(key: string): Record<string, string> {
    return {
      apikey: key,
      accept: 'application/json',
      'Application-Name': 'Alton',
      'Application-Version': this.d.version,
    };
  }

  private async isPremium(key: string): Promise<boolean> {
    if (this.premium?.key === key) return this.premium.yes;
    const r = await this.api(
      `${NEXUS_V1}/users/validate.json`,
      this.nexusHeaders(key),
      new AbortController().signal,
    ).catch(() => null);
    const j = r?.ok
      ? ((await r.json().catch(() => null)) as { is_premium?: boolean } | null)
      : null;
    const yes = j?.is_premium === true;
    if (r?.ok) this.premium = { key, yes };
    return yes;
  }

  private async target(r: StartRequest, signal: AbortSignal): Promise<Target> {
    if (r.src.source === 'modrinth') {
      const res = await this.api(`${MODRINTH}/version/${encodeURIComponent(r.fileId)}`, {}, signal);
      if (!res.ok) throw new Error(`Modrinth doesn’t have that file (${res.status}).`);
      const v = (await res.json()) as {
        project_id?: string;
        version_number?: string;
        loaders?: unknown[];
        game_versions?: unknown[];
        files?: Array<{
          url?: string;
          filename?: string;
          primary?: boolean;
          size?: number;
          hashes?: { sha512?: string };
        }>;
      };
      if (v.project_id && v.project_id !== r.modId)
        throw new Error('That file belongs to a different mod.');
      const f = v.files?.find((x) => x.primary) ?? v.files?.[0];
      const sha = String(f?.hashes?.sha512 ?? '').toLowerCase();
      if (!f?.url || !hostAllowed('modrinth', f.url))
        throw new Error('Modrinth gave a link Alton doesn’t trust.');
      if (!/^[0-9a-f]{128}$/.test(sha))
        throw new Error('Modrinth gave no SHA-512 to check it with.');
      return {
        url: f.url,
        fileName: safeFileName(String(f.filename ?? ''), `${r.modId}.jar`),
        version: oneLine(v.version_number, 40),
        size: Number(f.size) || 0,
        hash: { algo: 'sha512', hex: sha, label: 'SHA-512 matched Modrinth' },
        meta: {
          loaders: (v.loaders ?? []).slice(0, 10).map((x) => oneLine(x, 30)),
          gameVersions: (v.game_versions ?? []).slice(-40).map((x) => oneLine(x, 30)),
        },
      };
    }
    // Nexus (Premium was checked before it was queued).
    const key = await this.d.nexusKey().catch(() => '');
    if (!key) throw new Error('Your Nexus key is missing now.');
    const [domain = ''] = r.src.ref.split(':');
    const base = `${NEXUS_V1}/games/${encodeURIComponent(domain)}/mods/${encodeURIComponent(r.modId)}`;
    const files = await this.api(`${base}/files.json`, this.nexusHeaders(key), signal);
    if (!files.ok) throw new Error(`Nexus said ${files.status} when asked for the file list.`);
    const list = ((await files.json()) as { files?: Array<Record<string, unknown>> }).files ?? [];
    const f = list.find((x) => String(x.file_id) === r.fileId);
    if (!f) throw new Error('Nexus doesn’t list that file any more.');
    const links = await this.api(
      `${base}/files/${encodeURIComponent(r.fileId)}/download_link.json`,
      this.nexusHeaders(key),
      signal,
    );
    if (links.status === 403)
      throw new Error('Nexus wouldn’t give a download link (Premium needed).');
    if (!links.ok) throw new Error(`Nexus said ${links.status} when asked for the download.`);
    const url =
      ((await links.json()) as Array<{ URI?: string }>).find((l) => typeof l.URI === 'string')
        ?.URI ?? '';
    if (!hostAllowed('nexus', url)) throw new Error('Nexus gave a link Alton doesn’t trust.');
    const md5 = String(f.md5 ?? '').toLowerCase();
    return {
      url,
      fileName: safeFileName(String(f.file_name ?? ''), `${r.modId}-${r.fileId}.zip`),
      version: oneLine(f.version, 40),
      size: Number(f.size_in_bytes) || Number(f.size_kb) * 1024 || 0,
      hash: /^[0-9a-f]{32}$/.test(md5)
        ? { algo: 'md5', hex: md5, label: 'MD5 matched Nexus' }
        : null,
    };
  }

  /** Download to a .part file, hash as it comes, check, then give it its real name. */
  private async fetchTo(
    id: string,
    r: StartRequest,
    t: Target,
    signal: AbortSignal,
  ): Promise<string> {
    if (t.size > MAX_BYTES) throw new Error('That file is too big (over 8 GB).');
    let res: Response;
    try {
      res = await this.d.fetch(t.url, {
        headers: { 'User-Agent': `Alton-desktop-assistant/${this.d.version}` },
        signal,
      });
    } catch (e) {
      if (signal.aborted) throw new Stop('Cancelled.');
      throw new Again(`The download was cut off (${e instanceof Error ? e.name : 'network'}).`);
    }
    // After redirects, the file must still come from the site's own servers.
    if (res.url && !hostAllowed(r.src.source, res.url))
      throw new Error('The download went to a server Alton doesn’t trust, so I stopped.');
    if (retryable(res.status))
      throw new Again(
        `The server was busy (${res.status}).`,
        res.status === 429 ? retryAfter(res.headers.get('retry-after'), 30_000) : 0,
      );
    if (!res.ok || !res.body) throw new Error(`The download failed (${res.status}).`);
    const total = Number(res.headers.get('content-length')) || t.size;
    if (total > MAX_BYTES) throw new Error('That file is too big (over 8 GB).');

    const folder = join(this.d.dir, safeFileName(r.gameKey.replace(/:/g, '-'), 'game'));
    this.d.fs.mkdir(folder);
    let dest = join(folder, t.fileName);
    for (let n = 2; this.d.fs.exists(dest) && n < 100; n++)
      dest = join(folder, t.fileName.replace(/(\.[^.]+)?$/, ` (${n})$1`));
    const part = `${dest}.part`;
    const out = this.d.fs.create(part);
    const sha512 = createHash('sha512');
    const md5 = createHash('md5');
    let got = 0;
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        if (got > MAX_BYTES) throw new Error('That file is too big (over 8 GB).');
        sha512.update(value);
        md5.update(value);
        if (signal.aborted) throw new Stop('Cancelled.');
        await out.write(value);
        this.set(id, { got, total, message: 'Downloading…' }, false);
      }
      await out.close();
    } catch (e) {
      out.abort();
      this.d.fs.remove(part);
      if (signal.aborted) throw new Stop('Cancelled.');
      if (e instanceof Error && /too big/.test(e.message)) throw e;
      throw new Again('The download was cut off.');
    }
    if (total && got !== total) {
      this.d.fs.remove(part);
      throw new Again('The download stopped early.');
    }

    this.set(id, { state: 'checking', got, message: 'Checking the file…' });
    let ok = false;
    if (t.hash) ok = (t.hash.algo === 'sha512' ? sha512 : md5).digest('hex') === t.hash.hex;
    else if (r.src.source === 'nexus') {
      // No MD5 in the file list: Nexus's own lookup must name this exact file.
      const hex = md5.digest('hex');
      ok = await this.nexusMd5Is(r, hex, signal).catch(() => false);
      t.hash = { algo: 'md5', hex, label: 'MD5 looked up on Nexus' };
    }
    if (!ok) {
      this.d.fs.remove(part);
      throw new Error('The file didn’t match what the site says it should be, so I threw it away.');
    }
    if (signal.aborted) {
      this.d.fs.remove(part);
      throw new Stop('Cancelled.');
    }
    this.d.fs.rename(part, dest);
    return dest;
  }

  private async nexusMd5Is(r: StartRequest, hex: string, signal: AbortSignal): Promise<boolean> {
    const key = await this.d.nexusKey();
    const [domain = ''] = r.src.ref.split(':');
    const res = await this.api(
      `${NEXUS_V1}/games/${encodeURIComponent(domain)}/mods/md5_search/${hex}.json`,
      this.nexusHeaders(key),
      signal,
    );
    if (!res.ok) return false;
    const hits = (await res.json()) as Array<{
      mod?: { mod_id?: number };
      file_details?: { file_id?: number };
    }>;
    return (
      Array.isArray(hits) &&
      hits.some(
        (h) => String(h.mod?.mod_id) === r.modId && String(h.file_details?.file_id) === r.fileId,
      )
    );
  }
}
