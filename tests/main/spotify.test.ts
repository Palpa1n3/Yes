// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { request } from 'node:http';
import { REDIRECT_URI, Spotify, type TokenStore } from '../../src/main/services/spotify';

const memory = (): TokenStore & { value: string | null } => {
  const s = {
    value: null as string | null,
    get: async () => s.value,
    set: async (v: string) => void (s.value = v),
    clear: () => void (s.value = null),
  };
  return s;
};
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const CLIENT = 'a'.repeat(32);
const signedIn = (): TokenStore & { value: string | null } => {
  const m = memory();
  m.value = JSON.stringify({
    clientId: CLIENT,
    refresh: 'r1',
    access: 'a1',
    expires: Date.now() + 3_600_000,
  });
  return m;
};
const get = (url: string): Promise<void> =>
  new Promise((ok) => request(url, (r) => (r.resume(), r.on('end', ok))).end());

describe('Spotify sign-in', () => {
  it('opens Spotify’s own page with PKCE, checks the state, and keeps the tokens', async () => {
    const store = memory();
    let opened = '';
    const fetchFn = vi.fn(async (_u: unknown, init?: RequestInit) => {
      const body = new URLSearchParams(String(init?.body));
      expect(body.get('grant_type')).toBe('authorization_code');
      expect(body.get('code')).toBe('CODE');
      expect(body.get('code_verifier')?.length).toBeGreaterThan(40);
      return json({ access_token: 'acc', refresh_token: 'ref', expires_in: 3600 });
    }) as unknown as typeof fetch;
    const tokenFetch = fetchFn;
    const fetchWithMe = (async (u: unknown, init?: RequestInit) =>
      String(u).endsWith('/me')
        ? json({ id: 'me1', display_name: 'Me' })
        : tokenFetch(u as never, init)) as unknown as typeof fetch;
    const sp = new Spotify({
      fetch: fetchWithMe,
      store,
      openExternal: async (u) => {
        opened = u;
        const q = new URL(u).searchParams;
        await get(`${REDIRECT_URI}?code=CODE&state=${q.get('state')}`);
      },
    });
    const r = await sp.connect(CLIENT);
    expect(r.ok).toBe(true);
    const url = new URL(opened);
    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).not.toMatch(/modify-public|streaming|email/);
    expect(await sp.status()).toMatchObject({ connected: true, hasClientId: true });
    expect(store.value).toContain('ref'); // goes into the encrypted store, not anywhere else
  });

  it('refuses a callback with the wrong state, and a bad Client ID', async () => {
    const sp = new Spotify({
      fetch: vi.fn() as never,
      store: memory(),
      openExternal: async () => void (await get(`${REDIRECT_URI}?code=X&state=wrong`)),
    });
    const r = await sp.connect(CLIENT);
    expect(r.ok).toBe(false);
    expect((await sp.connect('nope')).message).toMatch(/Client ID/);
  });

  it('forgets the tokens on disconnect but keeps the Client ID', async () => {
    const store = signedIn();
    const sp = new Spotify({ fetch: vi.fn() as never, store, openExternal: vi.fn() });
    await sp.disconnect();
    expect(await sp.status()).toMatchObject({ connected: false, hasClientId: true });
  });
});

describe('Spotify calls', () => {
  it('refreshes an old token and retries once on 401', async () => {
    const store = signedIn();
    const calls: string[] = [];
    const fetchFn = (async (u: string) => {
      calls.push(String(u));
      if (String(u).includes('/api/token')) return json({ access_token: 'a2', expires_in: 3600 });
      return calls.filter((c) => c.includes('/me')).length === 1
        ? json({}, 401)
        : json({ id: 'me' });
    }) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store, openExternal: vi.fn() });
    expect(await sp.api('GET', '/me')).toEqual({ id: 'me' });
    expect(calls.some((c) => c.includes('/api/token'))).toBe(true);
  });

  it('waits when Spotify says slow down', async () => {
    const wait = vi.fn(async () => undefined);
    let n = 0;
    const fetchFn = (async () =>
      n++ === 0
        ? json({}, 429, { 'retry-after': '3' })
        : json({ ok: 1 })) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store: signedIn(), openExternal: vi.fn(), wait });
    await sp.api('GET', '/me');
    expect(wait).toHaveBeenCalledWith(3000);
  });

  it('lists playlists (marking the ones other apps can read) and reads songs in both shapes', async () => {
    const fetchFn = (async (u: string) => {
      if (u.endsWith('/me')) return json({ id: 'me' });
      if (u.includes('/me/playlists'))
        return json({
          items: [
            { id: 'pl1abcdefgh1', name: 'Mine', owner: { id: 'me' }, items: { total: 3 } },
            {
              id: 'pl2abcdefgh2',
              name: 'Theirs',
              owner: { id: 'x', display_name: 'X' },
              tracks: { total: 9 },
            },
            null,
          ],
        });
      if (u.includes('/items'))
        return json({
          items: [
            { item: { id: 'abcDEF1234567', name: 'New shape', artists: [{ name: 'A' }] } },
            { track: { id: 'abcDEF1234568', name: 'Old shape', artists: [] } },
            { item: { id: null, name: 'local' } },
          ],
        });
      return json({
        items: [{ track: { id: 'abcDEF1234569', name: 'Liked', artists: [{ name: 'L' }] } }],
      });
    }) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store: signedIn(), openExternal: vi.fn() });
    const pl = await sp.playlists();
    expect(pl.map((p) => [p.name, p.mine, p.tracks])).toEqual([
      ['Mine', true, 3],
      ['Theirs', false, 9],
    ]);
    expect((await sp.tracks('pl1abcdefgh1')).map((t) => t.title)).toEqual([
      'New shape',
      'Old shape',
    ]);
    expect((await sp.tracks('liked')).map((t) => t.title)).toEqual(['Liked']);
    await expect(sp.tracks('../../etc')).rejects.toThrow(/Bad playlist/);
  });

  it('makes a NEW private playlist and adds songs 100 at a time, only valid ids', async () => {
    const posts: Array<{ path: string; body: Record<string, unknown> }> = [];
    const fetchFn = (async (u: string, init?: RequestInit) => {
      posts.push({
        path: u.replace('https://api.spotify.com/v1', ''),
        body: JSON.parse(String(init?.body ?? '{}')),
      });
      return u.endsWith('/me/playlists')
        ? json({ id: 'NEW1', external_urls: { spotify: 'https://open.spotify.com/playlist/NEW1' } })
        : json({}, 201);
    }) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store: signedIn(), openExternal: vi.fn() });
    const ids = [
      ...Array.from({ length: 150 }, (_, i) => `id${String(i).padStart(10, '0')}`),
      'bad id!',
      '../x',
    ];
    const r = await sp.create('  My\nmix  ', ids);
    expect(r).toMatchObject({
      id: 'NEW1',
      added: 150,
      url: 'https://open.spotify.com/playlist/NEW1',
    });
    expect(posts[0]).toMatchObject({
      path: '/me/playlists',
      body: { name: 'My mix', public: false },
    });
    expect(posts.slice(1).map((p) => (p.body['uris'] as string[]).length)).toEqual([100, 50]);
    expect(posts.slice(1).every((p) => p.path === '/playlists/NEW1/items')).toBe(true);
    await expect(sp.create('x', [])).rejects.toThrow(/No songs/);
  });

  it('explains a 403 plainly, and only fetches pictures from Spotify’s picture server', async () => {
    const fetchFn = vi.fn(async () => json({}, 403)) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store: signedIn(), openExternal: vi.fn() });
    await expect(sp.api('GET', '/playlists/abc/items')).rejects.toThrow(
      /only read playlists you made/,
    );
    (fetchFn as unknown as ReturnType<typeof vi.fn>).mockClear();
    expect(await sp.image('https://evil.example/image/abc')).toBeNull();
    expect(await sp.image('http://i.scdn.co/image/abc')).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('keeps a second account apart, switches between them, and signs one out', async () => {
    const store = memory();
    const who: string[] = ['main', 'free'];
    let n = 0;
    const fetchFn = vi.fn(async (u: unknown) => {
      if (String(u).includes('/api/token'))
        return json({ access_token: `acc${n}`, refresh_token: `ref${n++}`, expires_in: 3600 });
      if (String(u).endsWith('/me'))
        return json({ id: who.shift(), display_name: who[0] === 'free' ? 'Main' : 'Free' });
      return json({});
    }) as unknown as typeof fetch;
    let opened = '';
    const sp = new Spotify({
      fetch: fetchFn,
      store,
      openExternal: async (u) => {
        opened = u;
        const q = new URL(u).searchParams;
        await get(`${REDIRECT_URI}?code=C&state=${q.get('state')}`);
      },
    });
    await sp.connect(CLIENT);
    expect(new URL(opened).searchParams.get('show_dialog')).toBeNull();
    await sp.connect(undefined, true);
    expect(new URL(opened).searchParams.get('show_dialog')).toBe('true'); // asks which account
    let st = await sp.status();
    expect(st.accounts.map((a) => [a.id, a.active])).toEqual([
      ['main', false],
      ['free', true],
    ]);
    await sp.switchTo('main');
    st = await sp.status();
    expect(st.accounts.find((a) => a.active)?.id).toBe('main');
    await sp.disconnect('main');
    st = await sp.status();
    expect(st.accounts.map((a) => a.id)).toEqual(['free']);
    expect(st.connected).toBe(true);
    await sp.disconnect();
    expect((await sp.status()).connected).toBe(false);
  });

  it('moves the first version’s single sign-in into the account list', async () => {
    const sp = new Spotify({ fetch: vi.fn() as never, store: signedIn(), openExternal: vi.fn() });
    const st = await sp.status();
    expect(st.connected).toBe(true);
    expect(st.accounts).toHaveLength(1);
  });

  it('reads one song by id, and nothing for a bad id', async () => {
    const fetchFn = (async () =>
      json({
        id: 'abcDEF1234567',
        name: 'One',
        artists: [{ name: 'A' }],
      })) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store: signedIn(), openExternal: vi.fn() });
    expect((await sp.track('abcDEF1234567'))?.title).toBe('One');
    expect(await sp.track('../x')).toBeNull();
  });

  it('says exactly what to do when Spotify lets an account sign in but not use the app', async () => {
    const fetchFn = (async (u: unknown) =>
      String(u).includes('/api/token')
        ? json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 })
        : json(
            { error: { status: 403, message: 'User not registered in the Developer Dashboard' } },
            403,
          )) as unknown as typeof fetch;
    const store = memory();
    const sp = new Spotify({
      fetch: fetchFn,
      store,
      openExternal: async (u) =>
        void (await get(`${REDIRECT_URI}?code=C&state=${new URL(u).searchParams.get('state')}`)),
    });
    const r = await sp.connect(CLIENT, true);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/User Management/);
    expect(r.message).toMatch(/Spotify said: .User not registered in the Developer Dashboard/);
    expect((await sp.status()).connected).toBe(false); // nothing half-saved
  });

  it('shows Spotify’s own reason when it refuses the sign-in code', async () => {
    const fetchFn = (async () =>
      json(
        { error: 'invalid_grant', error_description: 'Invalid redirect URI' },
        400,
      )) as unknown as typeof fetch;
    const sp = new Spotify({
      fetch: fetchFn,
      store: memory(),
      openExternal: async (u) =>
        void (await get(`${REDIRECT_URI}?code=C&state=${new URL(u).searchParams.get('state')}`)),
    });
    const r = await sp.connect(CLIENT);
    expect(r.message).toMatch(/400: Invalid redirect URI/);
  });

  it('tells you when the “second” sign-in was the same account again', async () => {
    const store = signedIn();
    store.value = JSON.stringify({
      clientId: CLIENT,
      active: 'me1',
      accounts: { me1: { name: 'Me', refresh: 'r1', access: 'a1', expires: 1 } },
    });
    const fetchFn = (async (u: unknown) =>
      String(u).includes('/api/token')
        ? json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 })
        : json({ id: 'me1', display_name: 'Me' })) as unknown as typeof fetch;
    const sp = new Spotify({
      fetch: fetchFn,
      store,
      openExternal: async (u) =>
        void (await get(`${REDIRECT_URI}?code=C&state=${new URL(u).searchParams.get('state')}`)),
    });
    const r = await sp.connect(undefined, true);
    expect(r.message).toMatch(/already connected.*log out of Spotify in your browser/);
    expect((await sp.status()).accounts).toHaveLength(1);
  });

  it('reads a second account without switching the one in use, and keeps its own token', async () => {
    const store = memory();
    store.value = JSON.stringify({
      clientId: CLIENT,
      active: 'a',
      accounts: {
        a: { name: 'Main', refresh: 'rA', access: 'accA', expires: Date.now() + 3_600_000 },
        b: { name: 'Palpatine', refresh: 'rB', access: 'accB', expires: 1 },
      },
    });
    const seen: string[] = [];
    const fetchFn = (async (u: unknown, init?: RequestInit) => {
      if (String(u).includes('/api/token'))
        return json({ access_token: 'freshB', expires_in: 3600 });
      seen.push(
        `${String(u).replace('https://api.spotify.com/v1', '')} ${(init?.headers as Record<string, string>)?.authorization}`,
      );
      return String(u).endsWith('/me')
        ? json({ id: 'b' })
        : json({
            items: [{ id: 'plBabcdefgh1', name: 'Skib', owner: { id: 'b' }, items: { total: 5 } }],
          });
    }) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store, openExternal: vi.fn() });
    const list = await sp.as('b').playlists();
    expect(list[0]?.mine).toBe(true);
    expect(seen.every((x) => x.endsWith('Bearer freshB'))).toBe(true); // used B's token, refreshed
    const st = await sp.status();
    expect(st.accounts.find((a) => a.active)?.id).toBe('a'); // still the same account in use
    expect(JSON.parse(store.value ?? '{}').accounts.a.access).toBe('accA'); // A's token untouched
  });

  it('finds an artist’s songs through search, page by page, keeping only that artist', async () => {
    const pages: string[] = [];
    const item = (n: number, artist: string) => ({
      id: `song${String(n).padStart(10, '0')}`,
      name: `Song ${n}`,
      artists: [{ name: artist }],
    });
    const fetchFn = (async (u: unknown) => {
      const url = new URL(String(u));
      pages.push(
        `${url.searchParams.get('offset')} ${url.searchParams.get('limit')} ${url.searchParams.get('q')}`,
      );
      const offset = Number(url.searchParams.get('offset'));
      return json({
        tracks: {
          items: [item(offset + 1, 'Muse'), item(offset + 2, 'Other'), item(offset + 3, 'Muse')],
        },
      });
    }) as unknown as typeof fetch;
    const sp = new Spotify({ fetch: fetchFn, store: signedIn(), openExternal: vi.fn() });
    const songs = await sp.artistSongs('Muse', 5);
    expect(songs.length).toBeGreaterThanOrEqual(5);
    expect(songs.every((t) => t.artists.includes('Muse'))).toBe(true);
    expect(pages[0]).toBe('0 10 artist:"Muse"'); // ten at a time: Spotify's limit now
    expect(pages.length).toBeLessThanOrEqual(5);
    expect(await sp.artistSongs('x')).toEqual([]);
  });
});
