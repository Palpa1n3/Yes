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
    const sp = new Spotify({
      fetch: fetchFn,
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
});
