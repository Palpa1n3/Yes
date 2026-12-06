import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  hostAllowed,
  nexusFilePage,
  retryAfter,
  retryable,
  safeFileName,
  steamItemPage,
  type ModDownload,
} from '@shared/mod-downloads';
import { isAnySourcePage, type GameSource } from '@shared/mod-sources';
import { ModDownloads, type DownloadFs } from '../../src/main/services/mod-downloads';

const BODY = new TextEncoder().encode('pretend mod file contents');
const SHA512 = createHash('sha512').update(BODY).digest('hex');
const MD5 = createHash('md5').update(BODY).digest('hex');

interface Fake {
  status?: number;
  json?: unknown;
  body?: Uint8Array;
  url?: string;
  headers?: Record<string, string>;
}
const reply = (f: Fake): Response =>
  ({
    ok: (f.status ?? 200) < 300,
    status: f.status ?? 200,
    url: f.url ?? '',
    headers: new Headers(f.headers ?? {}),
    json: async () => f.json,
    body: f.body
      ? new ReadableStream({
          start(c) {
            c.enqueue(f.body);
            c.close();
          },
        })
      : null,
  }) as unknown as Response;

function memFs() {
  const files = new Map<string, string>();
  const fs: DownloadFs = {
    exists: (p) => files.has(p),
    mkdir: () => undefined,
    create: (p) => {
      let data = '';
      files.set(p, '');
      return {
        write: async (b) => {
          data += new TextDecoder().decode(b);
          files.set(p, data);
        },
        close: async () => undefined,
        abort: () => undefined,
      };
    },
    rename: (a, b) => {
      files.set(b, files.get(a) ?? '');
      files.delete(a);
    },
    remove: (p) => void files.delete(p),
    read: (p) => files.get(p) ?? null,
    writeText: (p, t) => void files.set(p, t),
  };
  return { fs, files };
}

const MODRINTH: GameSource = { source: 'modrinth', ref: 'minecraft', searchable: true };
const NEXUS: GameSource = { source: 'nexus', ref: 'raft:3240', searchable: true };
const ver = (o: Record<string, unknown> = {}) => ({
  project_id: 'AA',
  version_number: '1.0',
  files: [
    {
      url: 'https://cdn.modrinth.com/data/AA/versions/v1/mod.jar',
      filename: 'mod.jar',
      primary: true,
      size: BODY.length,
      hashes: { sha512: SHA512 },
    },
  ],
  ...o,
});

function setup(
  route: (url: string, n: number) => Fake,
  o: { key?: string; files?: Map<string, string> } = {},
) {
  const { fs, files } = memFs();
  if (o.files) for (const [k, v] of o.files) files.set(k, v);
  const counts = new Map<string, number>();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed so the calls can be read
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    const k = url.replace(/\?.*$/, '');
    const n = (counts.get(k) ?? 0) + 1;
    counts.set(k, n);
    return reply(route(url, n));
  });
  const opened: string[] = [];
  const changes: ModDownload[][] = [];
  const sleep = vi.fn(async () => undefined);
  const d = new ModDownloads({
    fetch: fetch as unknown as typeof globalThis.fetch,
    fs,
    dir: 'X:/dl',
    version: '1.0.0',
    nexusKey: async () => o.key ?? '',
    openExternal: (u) => opened.push(u),
    log: () => undefined,
    onChange: (l) => changes.push(l),
    sleep,
  });
  const settle = async () => {
    for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
  };
  return { d, fetch, files, opened, changes, sleep, settle };
}

const start = (d: ModDownloads, src: GameSource, fileId = 'v1', modId = 'AA') =>
  d.start({ gameKey: 'xbox:mc', gameName: 'Minecraft', src, modId, fileId, modName: 'Sodium' });

describe('download helpers', () => {
  it('only trusts each site’s own download servers', () => {
    expect(hostAllowed('modrinth', 'https://cdn.modrinth.com/data/x.jar')).toBe(true);
    expect(hostAllowed('modrinth', 'http://cdn.modrinth.com/data/x.jar')).toBe(false);
    expect(hostAllowed('modrinth', 'https://cdn.modrinth.com.evil.example/x')).toBe(false);
    expect(hostAllowed('nexus', 'https://supporter-files.nexus-cdn.com/1/2/x.zip')).toBe(true);
    expect(hostAllowed('nexus', 'https://cf-files.nexusmods.com/x.zip')).toBe(true);
    expect(hostAllowed('nexus', 'https://evilnexusmods.com/x.zip')).toBe(false);
    expect(hostAllowed('workshop', 'https://steamcommunity.com/x')).toBe(false);
    expect(hostAllowed('nexus', 'not a url')).toBe(false);
  });

  it('makes safe file names and reads Retry-After', () => {
    expect(safeFileName('..\\..\\Windows\\evil.dll')).toBe('evil.dll');
    expect(safeFileName('a<b>:c?.zip')).toBe('a_b_c_.zip');
    expect(safeFileName('CON.zip')).toBe('mod');
    expect(safeFileName('...')).toBe('mod');
    expect(retryAfter('10', 5)).toBe(10_000);
    expect(retryAfter('9999', 5)).toBe(120_000);
    expect(retryAfter(null, 5)).toBe(5);
    expect([0, 408, 429, 500, 503].every(retryable)).toBe(true);
    expect([400, 403, 404].some(retryable)).toBe(false);
    expect(isAnySourcePage(nexusFilePage('raft', '1', '2'))).toBe(true);
    expect(isAnySourcePage(steamItemPage('123'))).toBe(true);
    expect(steamItemPage('12; rm')).toBe('steam://url/CommunityFilePage/12');
  });
});

describe('ModDownloads', () => {
  it('downloads a Modrinth file from its CDN and checks its SHA-512', async () => {
    const t = setup((url) =>
      url.includes('/version/v1')
        ? { json: ver() }
        : { body: BODY, url, headers: { 'content-length': String(BODY.length) } },
    );
    const r = await start(t.d, MODRINTH);
    expect(r.ok).toBe(true);
    await t.settle();
    const x = t.d.all()[0];
    expect(x).toMatchObject({
      state: 'done',
      fileName: 'mod.jar',
      version: '1.0',
      got: BODY.length,
      checked: 'SHA-512 matched Modrinth',
      tries: 1,
    });
    expect(x?.path?.replace(/\\/g, '/')).toBe('X:/dl/xbox-mc/mod.jar');
    expect(t.files.get(x?.path ?? '')).toBe('pretend mod file contents');
    expect([...t.files.keys()].some((k) => k.endsWith('.part'))).toBe(false);
    // The list is kept for next time.
    expect([...t.files.keys()].some((k) => k.endsWith('downloads.json'))).toBe(true);
  });

  it('throws a file away when its hash doesn’t match, and doesn’t retry', async () => {
    const t = setup(
      (url) =>
        url.includes('/version/')
          ? { json: ver() }
          : { body: new TextEncoder().encode('pretend mod file contentz'), url }, // same size
    );
    await start(t.d, MODRINTH);
    await t.settle();
    expect(t.d.all()[0]).toMatchObject({ state: 'failed', tries: 1 });
    expect(t.d.all()[0]?.message).toMatch(/threw it away/);
    expect([...t.files.keys()].filter((k) => k.includes('mod.jar'))).toEqual([]);
  });

  it('tries again by itself when a server is busy, waiting as asked', async () => {
    const t = setup((url, n) =>
      url.includes('/version/')
        ? { json: ver() }
        : n === 1
          ? { status: 429, headers: { 'retry-after': '7' } }
          : n === 2
            ? { status: 503 }
            : { body: BODY, url },
    );
    await start(t.d, MODRINTH);
    await t.settle();
    expect(t.d.all()[0]).toMatchObject({ state: 'done', tries: 3 });
    expect(t.sleep).toHaveBeenNthCalledWith(1, 7000);
    expect(t.sleep).toHaveBeenNthCalledWith(2, 6000);
  });

  it('gives up after three tries, and Try again starts over', async () => {
    let fail = true;
    const t = setup((url) =>
      url.includes('/version/') ? { json: ver() } : fail ? { status: 502 } : { body: BODY, url },
    );
    await start(t.d, MODRINTH);
    await t.settle();
    const x = t.d.all()[0];
    expect(x).toMatchObject({ state: 'failed', tries: 3 });
    expect(x?.message).toMatch(/Gave up after 3 tries/);
    fail = false;
    expect(t.d.retry(x?.id ?? '').ok).toBe(true);
    await t.settle();
    expect(t.d.all()[0]).toMatchObject({ state: 'done' });
  });

  it('stops if a redirect leaves the site’s servers, or the link isn’t theirs', async () => {
    const t = setup((url) =>
      url.includes('/version/')
        ? { json: ver() }
        : { body: BODY, url: 'https://evil.example/mod.jar' },
    );
    await start(t.d, MODRINTH);
    await t.settle();
    expect(t.d.all()[0]?.message).toMatch(/doesn’t trust/);
    expect(t.d.all()[0]?.tries).toBe(1);

    const u = setup(() => ({
      json: ver({
        files: [{ url: 'https://evil.example/x.jar', primary: true, hashes: { sha512: SHA512 } }],
      }),
    }));
    await start(u.d, MODRINTH);
    await u.settle();
    expect(u.d.all()[0]?.message).toMatch(/link Alton doesn’t trust/);
    expect(u.fetch).toHaveBeenCalledTimes(1); // never fetched the file
  });

  it('refuses a file from a different mod', async () => {
    const t = setup(() => ({ json: ver({ project_id: 'ZZ' }) }));
    await start(t.d, MODRINTH);
    await t.settle();
    expect(t.d.all()[0]?.message).toMatch(/different mod/);
  });

  it('opens Nexus’s page without Premium (and never downloads)', async () => {
    const free = setup(() => ({ json: { is_premium: false } }), { key: 'k' });
    const r = await start(free.d, NEXUS, '296', '136');
    expect(r.ok).toBe(true);
    expect(free.d.all()[0]?.state).toBe('manual');
    expect(free.opened).toEqual(['https://www.nexusmods.com/raft/mods/136?tab=files&file_id=296']);
    expect(free.fetch).toHaveBeenCalledTimes(1); // just the Premium check

    const noKey = setup(() => ({}));
    await start(noKey.d, NEXUS, '296', '136');
    expect(noKey.d.all()[0]?.message).toMatch(/Add your Nexus key/);
    expect(noKey.fetch).not.toHaveBeenCalled();
  });

  it('downloads from Nexus with Premium, checking the MD5 Nexus lists', async () => {
    const links: number[] = [];
    const t = setup(
      (url, n) => {
        if (url.includes('validate')) return { json: { is_premium: true } };
        if (url.endsWith('/files.json'))
          return {
            json: {
              files: [
                {
                  file_id: 296,
                  file_name: 'AutoFish.zip',
                  version: '1.0.0',
                  md5: MD5,
                  size_in_bytes: BODY.length,
                },
              ],
            },
          };
        if (url.includes('download_link')) {
          links.push(n);
          return {
            json: [{ URI: `https://supporter-files.nexus-cdn.com/3240/136/AutoFish.zip?try=${n}` }],
          };
        }
        return n === 1 ? { status: 500 } : { body: BODY, url };
      },
      { key: 'k' },
    );
    await start(t.d, NEXUS, '296', '136');
    await t.settle();
    expect(t.d.all()[0]).toMatchObject({
      state: 'done',
      fileName: 'AutoFish.zip',
      checked: 'MD5 matched Nexus',
      tries: 2,
    });
    expect(links).toEqual([1, 2]); // a fresh link each try
    const call = t.fetch.mock.calls.find((c) => String(c[0]).endsWith('/files.json'));
    expect(call?.[1]?.headers).toMatchObject({ apikey: 'k', 'Application-Name': 'Alton' });
  });

  it('with no MD5 listed, Nexus’s lookup must name this exact file', async () => {
    const route = (hitFile: number) => (url: string) => {
      if (url.includes('validate')) return { json: { is_premium: true } };
      if (url.endsWith('/files.json'))
        return { json: { files: [{ file_id: 296, file_name: 'A.zip' }] } };
      if (url.includes('download_link'))
        return { json: [{ URI: 'https://cf-files.nexusmods.com/A.zip' }] };
      if (url.includes('md5_search'))
        return { json: [{ mod: { mod_id: 136 }, file_details: { file_id: hitFile } }] };
      return { body: BODY, url };
    };
    const good = setup(route(296), { key: 'k' });
    await start(good.d, NEXUS, '296', '136');
    await good.settle();
    expect(good.d.all()[0]).toMatchObject({ state: 'done', checked: 'MD5 looked up on Nexus' });
    expect(good.fetch.mock.calls.some((c) => String(c[0]).includes(`md5_search/${MD5}`))).toBe(
      true,
    );

    const other = setup(route(999), { key: 'k' });
    await start(other.d, NEXUS, '296', '136');
    await other.settle();
    expect(other.d.all()[0]?.state).toBe('failed');
  });

  it('never downloads Workshop items, cancels, forgets, and remembers', async () => {
    const t = setup((url) => (url.includes('/version/') ? { json: ver() } : { body: BODY, url }));
    expect((await start(t.d, { source: 'workshop', ref: '1', searchable: false })).ok).toBe(false);
    expect(t.d.cancel('nope').ok).toBe(false);
    await start(t.d, MODRINTH);
    const id = t.d.all()[0]?.id ?? '';
    expect(t.d.cancel(id).ok).toBe(true);
    await t.settle();
    expect(t.d.get(id)?.state).toBe('cancelled');
    expect(t.d.forget(id).ok).toBe(true);
    expect(t.d.all()).toEqual([]);

    // Restarted mid-download: it shows as stopped, and can't be retried blind.
    const saved = new Map([
      ['X:/dl/downloads.json', JSON.stringify([{ id: 'z', state: 'downloading', message: '' }])],
    ]);
    const again = setup(() => ({}), {
      files: new Map([...saved].map(([k, v]) => [k.replace(/\//g, '/'), v])),
    });
    // join() on Windows uses backslashes; seed both spellings.
    const again2 = setup(() => ({}), {
      files: new Map([['X:\\dl\\downloads.json', saved.get('X:/dl/downloads.json') ?? '']]),
    });
    const restored = [...again.d.all(), ...again2.d.all()][0];
    expect(restored).toMatchObject({
      state: 'failed',
      message: expect.stringMatching(/Alton closed/),
    });
    expect(again2.d.retry('z').ok || again.d.retry('z').ok).toBe(false);
  });

  it('doesn’t start the same file twice', async () => {
    const t = setup((url) => (url.includes('/version/') ? { json: ver() } : { body: BODY, url }));
    await start(t.d, MODRINTH);
    const r = await start(t.d, MODRINTH);
    expect(r.message).toMatch(/already downloading/);
    expect(t.d.all()).toHaveLength(1);
  });
});
