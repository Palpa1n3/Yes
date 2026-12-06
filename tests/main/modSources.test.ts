import { describe, expect, it, vi } from 'vitest';
import {
  isAnySourcePage,
  isMinecraft,
  nexusFileKind,
  oneLine,
  pageUrl,
  plainText,
  workshopInstalled,
} from '@shared/mod-sources';
import type { LibraryGame } from '@shared/game-library';
import { imageType, ModSources } from '../../src/main/services/mod-sources';

const game = (o: Partial<LibraryGame>): LibraryGame =>
  ({
    key: 'steam:1',
    store: 'steam',
    id: '1',
    name: 'Game',
    dir: 'D:/SteamLibrary/steamapps/common/Game',
    status: 'installed',
    firstSeen: 0,
    lastSeen: 0,
    ...o,
  }) as LibraryGame;

const res = (body: unknown, status = 200, type = 'application/json') =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': type }),
    json: async () => body,
    arrayBuffer: async () => new TextEncoder().encode(String(body)).buffer,
  }) as unknown as Response;

describe('untrusted text from mod sites', () => {
  it('turns HTML, BBCode and Markdown into plain text', () => {
    expect(plainText('<p>Hi <b>there</b></p><br/><script>alert(1)</script>x')).toBe(
      'Hi there\n\nx',
    );
    expect(plainText('[b]Bold[/b] [url=https://evil.example]click[/url] [img]a.png[/img]')).toBe(
      'Bold click',
    );
    expect(plainText('## Title\n**bold** ![pic](x.png) [link](https://x.y)')).toBe(
      'Title\nbold link',
    );
    // A badge: a picture inside a link leaves nothing behind.
    expect(plainText('Hi [![badge](https://x.y/b.svg)](https://x.y/donate) there')).toBe(
      'Hi there',
    );
    expect(plainText('a &amp; b &lt;c&gt; &#65; &#x42; &nbsp;')).toBe('a & b <c> A B');
    expect(plainText(42)).toBe('');
    expect(plainText('x'.repeat(50), 10)).toHaveLength(10);
    expect(oneLine('a\n\nb   c')).toBe('a b c');
  });

  it('only opens pages on the mod sites themselves', () => {
    expect(isAnySourcePage(pageUrl.nexus('raft', '12'))).toBe(true);
    expect(isAnySourcePage(pageUrl.modrinth('sodium'))).toBe(true);
    expect(isAnySourcePage(pageUrl.workshop('123'))).toBe(true);
    expect(isAnySourcePage(pageUrl.workshopSearch('431960', 'cats & dogs'))).toBe(true);
    expect(isAnySourcePage('https://nexusmods.com.evil.example/x')).toBe(false);
    expect(isAnySourcePage('http://www.nexusmods.com/raft')).toBe(false);
    expect(isAnySourcePage('file:///C:/Windows')).toBe(false);
    expect(pageUrl.nexus('a/b', '1?x')).toBe('https://www.nexusmods.com/a%2Fb/mods/1%3Fx');
  });

  it('reads file kinds, Minecraft and installed Workshop items', () => {
    expect(nexusFileKind('MAIN')).toBe('main');
    expect(nexusFileKind('OLD_VERSION')).toBe('old');
    expect(nexusFileKind(undefined)).toBe('other');
    expect(isMinecraft('Minecraft Launcher')).toBe(true);
    expect(isMinecraft('Minecraft Dungeons II')).toBe(false);
    const acf =
      '"AppWorkshop"\n{\n\t"appid"\t\t"431960"\n\t"WorkshopItemsInstalled"\n\t{\n\t\t"111"\n\t\t{\n\t\t\t"size"\t\t"2097152"\n\t\t\t"timeupdated"\t\t"1700000000"\n\t\t}\n\t\t"222"\n\t\t{\n\t\t\t"size"\t\t"0"\n\t\t}\n\t}\n\t"WorkshopItemDetails"\n\t{\n\t\t"999"\n\t\t{\n\t\t}\n\t}\n}';
    expect(workshopInstalled(acf)).toEqual([
      { id: '111', sizeMB: 2, updatedAt: 1_700_000_000_000 },
      { id: '222', sizeMB: 0, updatedAt: 0 },
    ]);
    expect(workshopInstalled('nothing')).toEqual([]);
  });
});

describe('ModSources', () => {
  const make = (
    fetch: (url: string, init?: RequestInit) => Promise<Response>,
    games: LibraryGame[] = [],
    files: Record<string, string> = {},
  ) =>
    new ModSources({
      fetch: vi.fn(fetch) as unknown as typeof globalThis.fetch,
      version: '1.0.0',
      games: () => games,
      readText: (p) => files[p.replace(/\\/g, '/')] ?? null,
      now: () => 1e12,
    });

  it('finds where each installed game can be browsed', async () => {
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      const v = JSON.parse(String(init?.body)).variables as { n: string };
      return res({
        data: {
          games: {
            nodes:
              v.n === 'Raft'
                ? [{ id: 3240, domainName: 'raft', name: 'Raft' }]
                : v.n === 'Skyrim Special Edition'
                  ? [{ id: 1704, domainName: 'skyrimspecialedition', name: v.n }]
                  : [],
          },
        },
      });
    });
    const s = make(
      f,
      [
        game({
          key: 'steam:648800',
          id: '648800',
          name: 'Raft',
          dir: 'D:/S/steamapps/common/Raft',
        }),
        game({
          key: 'steam:431960',
          id: '431960',
          name: 'Wallpaper Engine',
          dir: 'D:/S/steamapps/common/WE',
        }),
        game({ key: 'xbox:mc', store: 'xbox', name: 'Minecraft Launcher', dir: 'C:/XboxGames/MC' }),
        game({ key: 'steam:9', id: '9', name: 'Gone', status: 'uninstalled' }),
        // Nexus knows it by the part after the colon.
        game({
          key: 'steam:489830',
          id: '489830',
          name: 'The Elder Scrolls V: Skyrim Special Edition',
          dir: 'D:/S/steamapps/common/Skyrim',
        }),
      ],
      { 'D:/S/steamapps/workshop/appworkshop_431960.acf': '"AppWorkshop" {}' },
    );
    const g = await s.games();
    expect(g.map((x) => [x.name, x.sources.map((y) => `${y.source}=${y.ref}`)])).toEqual([
      ['Minecraft Launcher', ['modrinth=minecraft']],
      ['Raft', ['nexus=raft:3240']],
      ['The Elder Scrolls V: Skyrim Special Edition', ['nexus=skyrimspecialedition:1704']],
      ['Wallpaper Engine', ['workshop=431960']],
    ]);
    // Asked once per game; a second look is cached (including "not on Nexus").
    const asked = f.mock.calls.length;
    await s.games();
    expect(f.mock.calls.length).toBe(asked);
    expect(f.mock.calls[0]?.[1]?.headers).toMatchObject({ 'Application-Name': 'Alton' });
  });

  it('searches Nexus and cleans what comes back', async () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed so the calls can be read
    const f = vi.fn(async (_u: string, _i?: RequestInit) =>
      res({
        data: {
          mods: {
            totalCount: 41,
            nodes: [
              {
                modId: 7,
                name: '<b>Better</b> Raft',
                summary: '[i]Nice[/i]',
                author: 'Ann',
                downloads: 1200,
                endorsements: 30,
                thumbnailUrl: 'https://staticdelivery.nexusmods.com/x.jpg',
                updatedAt: '2026-01-02T00:00:00Z',
              },
              { modId: 8, name: 'Bad picture', thumbnailUrl: 'https://evil.example/x.jpg' },
              { name: 'no id' },
            ],
          },
        },
      }),
    );
    const s = make(f);
    const r = await s.search(
      { source: 'nexus', ref: 'raft:3240', searchable: true },
      'better',
      'popular',
      1,
    );
    expect(r.total).toBe(41);
    expect(r.cards).toHaveLength(2);
    expect(r.cards[0]).toMatchObject({
      id: '7',
      name: 'Better Raft',
      summary: 'Nice',
      likes: 30,
      image: 'https://staticdelivery.nexusmods.com/x.jpg',
      url: 'https://www.nexusmods.com/raft/mods/7',
    });
    expect(r.cards[1]?.image).toBeUndefined();
    const body = JSON.parse(String(f.mock.calls[0]?.[1]?.body)) as {
      query: string;
      variables: Record<string, unknown>;
    };
    expect(body.query).toContain('nameStemmed');
    expect(body.query).toContain('endorsements');
    expect(body.variables).toMatchObject({ d: 'raft', n: 'better', o: 20 });
    // No search words: no unused $n (Nexus refuses queries with unused variables).
    await s.search({ source: 'nexus', ref: 'raft:3240', searchable: true }, '', 'new', 0);
    const empty = JSON.parse(String(f.mock.calls[1]?.[1]?.body)) as {
      query: string;
      variables: Record<string, unknown>;
    };
    expect(empty.query).not.toContain('$n');
    expect(empty.query).toContain('createdAt');
    expect(empty.variables).toEqual({ d: 'raft', o: 0 });
  });

  it('searches Modrinth and reads a mod with its files and needs', async () => {
    const f = vi.fn(async (u: string) => {
      if (u.includes('/search?'))
        return res({
          total_hits: 1,
          hits: [
            {
              project_id: 'AA',
              slug: 'sodium',
              title: 'Sodium',
              description: 'Fast',
              author: 'jelly',
              downloads: 5,
              follows: 2,
              icon_url: 'https://cdn.modrinth.com/i.png',
            },
          ],
        });
      if (u.endsWith('/project/AA'))
        return res({
          id: 'AA',
          slug: 'sodium',
          title: 'Sodium',
          description: 'Fast',
          body: '# Sodium\nA **fast** renderer',
          downloads: 5,
          followers: 2,
          categories: ['optimization'],
          gallery: [
            { url: 'https://cdn.modrinth.com/g.png' },
            { url: 'https://evil.example/g.png' },
          ],
        });
      if (u.endsWith('/project/AA/version'))
        return res([
          {
            id: 'v1',
            name: 'Sodium 1',
            version_number: '0.6.0',
            version_type: 'release',
            loaders: ['fabric'],
            game_versions: ['1.21.4'],
            date_published: '2026-01-01T00:00:00Z',
            files: [{ filename: 'sodium.jar', size: 1048576, primary: true }],
            dependencies: [
              { dependency_type: 'required', project_id: 'BB' },
              { dependency_type: 'optional', project_id: 'CC' },
            ],
          },
        ]);
      if (u.includes('/projects?ids='))
        return res([{ id: 'BB', slug: 'fabric-api', title: 'Fabric API' }]);
      return res({}, 404);
    });
    const s = make(f);
    const r = await s.search(
      { source: 'modrinth', ref: 'minecraft', searchable: true },
      '',
      'popular',
      0,
    );
    expect(r.cards[0]).toMatchObject({
      id: 'AA',
      name: 'Sodium',
      url: 'https://modrinth.com/mod/sodium',
    });
    expect(String(f.mock.calls[0]?.[0])).toContain('index=downloads');
    const d = await s.details('modrinth', 'minecraft', 'AA');
    expect(d.description).toBe('Sodium\nA fast renderer');
    expect(d.files[0]).toMatchObject({
      name: 'sodium.jar',
      version: '0.6.0',
      sizeMB: 1,
      kind: 'main',
      for: 'fabric · 1.21.4',
    });
    expect(d.requires).toEqual([
      { name: 'Fabric API', url: 'https://modrinth.com/mod/fabric-api', id: 'BB' },
    ]);
    expect(d.images).toEqual(['https://cdn.modrinth.com/g.png']);
  });

  it('reads a Nexus mod with files sorted main first and old ones kept last', async () => {
    const s = make(async () =>
      res({
        data: {
          mod: {
            modId: 7,
            name: 'M',
            description: '[b]Hi[/b]<br>there',
            pictureUrl: 'https://staticdelivery.nexusmods.com/p.jpg',
            modCategory: { name: 'Gameplay' },
            modRequirements: {
              nexusRequirements: {
                nodes: [
                  { modId: 1, modName: 'Lib', url: 'https://www.nexusmods.com/raft/mods/1' },
                  { modId: 2, modName: 'Evil', url: 'https://evil.example', gameId: '999' },
                  { modId: '2380', modName: 'RED4ext', url: '', gameId: '3240' },
                ],
              },
            },
          },
          modFiles: [
            {
              fileId: 1,
              name: 'Old',
              version: '1',
              category: 'OLD_VERSION',
              date: 100,
              sizeInBytes: 0,
            },
            {
              fileId: 2,
              name: 'Opt',
              version: '2',
              category: 'OPTIONAL',
              date: 200,
              sizeInBytes: 2097152,
            },
            {
              fileId: 3,
              name: 'Main',
              version: '2',
              category: 'MAIN',
              date: 150,
              sizeInBytes: 1048576,
            },
          ],
        },
      }),
    );
    const d = await s.details('nexus', 'raft:3240', '7');
    expect(d.description).toBe('Hi\nthere');
    expect(d.files.map((x) => x.name)).toEqual(['Main', 'Opt', 'Old']);
    expect(d.files[0]?.sizeMB).toBe(1);
    expect(d.requires).toEqual([
      { name: 'Lib', id: '1', url: 'https://www.nexusmods.com/raft/mods/1' },
      { name: 'Evil' }, // another game's mod: no id, no link
      { name: 'RED4ext', id: '2380', url: 'https://www.nexusmods.com/raft/mods/2380' },
    ]);
    expect(d.tags).toEqual(['Gameplay']);
    await expect(s.details('nexus', 'raft:3240', '../..')).rejects.toThrow();
  });

  it('lists installed Workshop items and sends searching to Steam', async () => {
    const acf =
      '"AppWorkshop"\n{\n\t"WorkshopItemsInstalled"\n\t{\n\t\t"111"\n\t\t{\n\t\t\t"size"\t\t"1"\n\t\t}\n\t\t"222"\n\t\t{\n\t\t\t"size"\t\t"1"\n\t\t}\n\t}\n}';
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      expect(String(init?.body)).toContain('publishedfileids%5B1%5D=222');
      return res({
        response: {
          publishedfiledetails: [
            {
              result: 1,
              publishedfileid: '111',
              title: 'Cat scene',
              description: '[b]purr[/b]',
              subscriptions: 9,
              preview_url: 'https://images.steamusercontent.com/a.jpg',
              time_updated: 10,
            },
            { result: 1, publishedfileid: '222', title: 'Dog scene', description: 'woof' },
          ],
        },
      });
    });
    const s = make(
      f,
      [game({ key: 'steam:431960', id: '431960', dir: 'D:/S/steamapps/common/WE' })],
      {
        'D:/S/steamapps/workshop/appworkshop_431960.acf': acf,
      },
    );
    const r = await s.search(
      { source: 'workshop', ref: '431960', searchable: false },
      'cat',
      'popular',
      0,
      'steam:431960',
    );
    expect(r.cards.map((c) => c.name)).toEqual(['Cat scene']);
    expect(r.cards[0]).toMatchObject({
      installed: true,
      summary: 'purr',
      likes: 9,
      updatedAt: 10_000,
    });
    expect(r.openUrl).toBe(
      'https://steamcommunity.com/workshop/browse/?appid=431960&searchtext=cat',
    );
    expect(r.note).toMatch(/Steam/);
  });

  it('says plainly when a site is busy or fails', async () => {
    await expect(
      make(async () => res({}, 429)).search(
        { source: 'modrinth', ref: 'minecraft', searchable: true },
        '',
        'new',
        0,
      ),
    ).rejects.toThrow(/slow down/);
    await expect(
      make(async () => res({ errors: [{ message: 'x' }] })).search(
        { source: 'nexus', ref: 'raft:1', searchable: true },
        '',
        'new',
        0,
      ),
    ).rejects.toThrow(/Nexus Mods/);
  });

  it('fetches pictures only from the mod sites, and only small real images', async () => {
    const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const pic = (bytes: Uint8Array, o: { type?: string; length?: number; url?: string } = {}) =>
      ({
        ok: true,
        status: 200,
        url: o.url ?? '',
        headers: new Headers({
          'content-type': o.type ?? 'application/octet-stream',
          ...(o.length ? { 'content-length': String(o.length) } : {}),
        }),
        arrayBuffer: async () => bytes.buffer,
      }) as unknown as Response;
    const f = vi.fn(async (u: string) =>
      u.includes('big')
        ? pic(JPEG, { length: 700_000 })
        : u.includes('html')
          ? pic(new TextEncoder().encode('<html>'), { type: 'image/png' })
          : u.includes('moved')
            ? pic(JPEG, { url: 'https://evil.example/x.jpg' })
            : pic(JPEG),
    );
    const s = make(f);
    expect(await s.image('https://evil.example/a.png')).toBeNull();
    expect(f).not.toHaveBeenCalled();
    // Steam labels some pictures "octet-stream": the bytes say it's a JPEG.
    const ok = `data:image/jpeg;base64,${Buffer.from(JPEG).toString('base64')}`;
    expect(await s.image('https://images.steamusercontent.com/ugc/1/A')).toBe(ok);
    expect(await s.image('https://images.steamusercontent.com/ugc/1/A')).toBe(ok);
    expect(f).toHaveBeenCalledTimes(1); // cached
    expect(await s.image('https://cdn.modrinth.com/html')).toBeNull(); // says PNG, isn't
    expect(await s.image('https://cdn.modrinth.com/big.png')).toBeNull();
    expect(await s.image('https://cdn.modrinth.com/moved.png')).toBeNull(); // redirected away
  });

  it('recognises pictures by their first bytes', () => {
    const b = (...v: number[]) => new Uint8Array([...v, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(imageType(b(0x89, 0x50, 0x4e, 0x47))).toBe('image/png');
    expect(imageType(b(0x47, 0x49, 0x46, 0x38))).toBe('image/gif');
    expect(imageType(b(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe(
      'image/webp',
    );
    expect(imageType(b(0x3c, 0x73, 0x76, 0x67))).toBeNull(); // <svg: not shown
  });
});

describe('update checks', () => {
  it('Modrinth: the newest version for the same loaders and Minecraft versions', async () => {
    const fetch = vi.fn(async (url: string) => {
      void url;
      return res([
        {
          id: 'v2',
          version_number: '0.6.1',
          files: [{ filename: 'sodium-0.6.1.jar', primary: true }],
        },
        { id: 'v1', version_number: '0.6.0', files: [] },
      ]);
    });
    const s = new ModSources({
      fetch: fetch as unknown as typeof globalThis.fetch,
      version: '1.0.0',
      games: () => [],
      readText: () => null,
      now: () => 1e12,
    });
    const r = {
      modSource: 'modrinth',
      modId: 'AANobbMI',
      fileId: 'v1',
      meta: { loaders: ['fabric'], gameVersions: ['1.21.1'] },
    };
    expect(await s.latestFor(r)).toEqual({
      fileId: 'v2',
      version: '0.6.1',
      name: 'sodium-0.6.1.jar',
    });
    expect(decodeURIComponent(String(fetch.mock.calls[0]?.[0]))).toContain(
      '/project/AANobbMI/version?loaders=["fabric"]&game_versions=["1.21.1"]',
    );
    expect(await s.latestFor({ ...r, fileId: 'v2' })).toBeNull();
    // Unknown loaders: no guessing.
    expect(await s.latestFor({ ...r, meta: undefined })).toBeNull();
  });
});
