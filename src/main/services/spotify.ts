/** Spotify for the playlist sorter: sign in once (PKCE, no password and no secret key ever
 *  touches Alton), read playlists and liked songs, search, and make a new private playlist.
 *  The tokens are encrypted in main and never sent to the screen or the phone. Only Spotify's
 *  own addresses are called. */
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import {
  LIKED,
  MAX_TRACKS,
  cleanName,
  dedupeTracks,
  fromApiTrack,
  songsByArtist,
  type SpPlaylist,
  type SpTrack,
} from '@shared/playlist-sorter';

export const REDIRECT_PORT = 47890;
export const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}/callback`;
const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
  'playlist-modify-private',
].join(' ');
const API = 'https://api.spotify.com/v1';
const ACCOUNTS = 'https://accounts.spotify.com';
const IMAGE = /^https:\/\/i\.scdn\.co\/image\/[\w-]+$/;
const MAX_IMAGE = 1_500_000;

export interface TokenStore {
  get(): Promise<string | null>;
  set(v: string): Promise<void>;
  clear(): void;
}
export interface SpotifyDeps {
  fetch: typeof fetch;
  openExternal(url: string): void | Promise<void>;
  store: TokenStore;
  now?: () => number;
  /** How long to wait for the sign-in page (ms). */
  signInMs?: number;
  wait?: (ms: number) => Promise<void>;
}

interface Acct {
  name: string;
  access?: string;
  refresh?: string;
  expires?: number;
}
interface Saved {
  clientId: string;
  /** Which account is in use. */
  active?: string;
  accounts?: Record<string, Acct>;
  /** The first version kept one account's tokens here. */
  access?: string;
  refresh?: string;
  expires?: number;
}

export interface SpotifyAccount {
  id: string;
  name: string;
  active: boolean;
}
export interface SpotifyStatus {
  connected: boolean;
  hasClientId: boolean;
  redirectUri: string;
  accounts: SpotifyAccount[];
}

const b64url = (b: Buffer): string => b.toString('base64url');

export class Spotify {
  private server: Server | null = null;
  private images = new Map<string, string | null>();
  private readonly now: () => number;

  /** Set on a view of one particular account (see as()); otherwise the account in use. */
  constructor(
    private readonly d: SpotifyDeps,
    private readonly fixed?: string,
  ) {
    this.now = d.now ?? Date.now;
  }

  private async load(): Promise<Saved | null> {
    try {
      const raw = await this.d.store.get();
      const j: unknown = raw ? JSON.parse(raw) : null;
      if (!j || typeof j !== 'object' || typeof (j as Saved).clientId !== 'string') return null;
      const s = j as Saved;
      // The first version kept one account's tokens at the top: move them into the list.
      if (!s.accounts && s.refresh)
        return {
          clientId: s.clientId,
          active: 'first',
          accounts: {
            first: {
              name: 'Spotify account',
              access: s.access,
              refresh: s.refresh,
              expires: s.expires,
            },
          },
        };
      return { clientId: s.clientId, active: s.active, accounts: s.accounts ?? {} };
    } catch {
      return null;
    }
  }
  private save(s: Saved): Promise<void> {
    return this.d.store.set(JSON.stringify(s));
  }

  /** The same Spotify, but every call uses this connected account (so several accounts can be
   *  read in one go without switching the one in use). */
  as(id: string): Spotify {
    return new Spotify(this.d, id);
  }

  async status(): Promise<SpotifyStatus> {
    const s = await this.load();
    const accounts = Object.entries(s?.accounts ?? {})
      .filter(([, a]) => a.refresh)
      .map(([id, a]) => ({ id, name: a.name, active: id === s?.active }));
    if (accounts.length && !accounts.some((a) => a.active))
      (accounts[0] as SpotifyAccount).active = true;
    return {
      connected: accounts.length > 0,
      hasClientId: !!s?.clientId,
      redirectUri: REDIRECT_URI,
      accounts,
    };
  }

  /** Use another connected account. */
  async switchTo(id: string): Promise<void> {
    const s = await this.load();
    if (s?.accounts?.[id]?.refresh) await this.save({ ...s, active: id });
  }

  /** Forget one account's tokens (default: the one in use). The Client ID stays so signing in
   *  again is one click. */
  async disconnect(id?: string): Promise<void> {
    const s = await this.load();
    if (s) {
      const gone = id ?? s.active ?? Object.keys(s.accounts ?? {})[0];
      const accounts = Object.fromEntries(
        Object.entries(s.accounts ?? {}).filter(([k]) => k !== gone),
      );
      await this.save({ clientId: s.clientId, accounts, active: Object.keys(accounts)[0] });
    }
    this.stopServer();
  }

  private stopServer(): void {
    this.server?.close();
    this.server = null;
  }

  /** Open Spotify's own sign-in page and wait for it to send the browser back here. */
  async connect(clientIdIn?: string, another = false): Promise<{ ok: boolean; message: string }> {
    const prior = await this.load();
    const clientId = (clientIdIn ?? prior?.clientId ?? '').trim();
    if (!/^[a-f0-9]{32}$/i.test(clientId))
      return {
        ok: false,
        message: 'That doesn’t look like a Spotify Client ID (32 letters and numbers).',
      };
    this.stopServer();
    const verifier = b64url(randomBytes(64));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    const state = b64url(randomBytes(16));
    const code = await new Promise<string | { error: string }>((resolve) => {
      const server = createServer((req, res) => {
        const u = new URL(req.url ?? '/', REDIRECT_URI);
        if (u.pathname !== '/callback') {
          res.writeHead(404).end();
          return;
        }
        const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(
          `<!doctype html><meta charset="utf-8"><title>Alton</title><body style="font-family:sans-serif;background:#0b1620;color:#dff;padding:3em"><h2>${ok ? 'Spotify is connected.' : 'That didn’t work.'}</h2><p>You can close this tab and go back to Alton.</p>`,
        );
        resolve(
          ok
            ? (u.searchParams.get('code') as string)
            : { error: u.searchParams.get('error') || 'Spotify sent back something unexpected.' },
        );
      });
      this.server = server;
      server.on('error', () =>
        resolve({ error: `Port ${REDIRECT_PORT} is busy. Close what is using it and try again.` }),
      );
      server.listen(REDIRECT_PORT, '127.0.0.1', () => {
        const url = new URL(`${ACCOUNTS}/authorize`);
        url.search = new URLSearchParams({
          client_id: clientId,
          response_type: 'code',
          redirect_uri: REDIRECT_URI,
          scope: SCOPES,
          code_challenge_method: 'S256',
          code_challenge: challenge,
          state,
          ...(another || Object.keys(prior?.accounts ?? {}).length ? { show_dialog: 'true' } : {}),
        }).toString();
        void Promise.resolve(this.d.openExternal(url.toString())).catch(() =>
          resolve({ error: 'Alton couldn’t open your browser.' }),
        );
      });
      const t = setTimeout(
        () => resolve({ error: 'Nothing came back from Spotify in time. Try again.' }),
        this.d.signInMs ?? 5 * 60_000,
      );
      t.unref?.();
    });
    this.stopServer();
    if (typeof code !== 'string')
      return { ok: false, message: `Spotify sign-in failed: ${code.error}` };
    const r = await this.tokenCall({
      client_id: clientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    });
    if (!r)
      return {
        ok: false,
        message: `Spotify wouldn’t give Alton access${this.lastTokenError ? ` (${this.lastTokenError})` : ''}. Check the Client ID and that the redirect address matches exactly, then try again.`,
      };
    // Who signed in (so a second account is kept apart from the first).
    let me: { id?: unknown; display_name?: unknown } = {};
    let status = 0;
    let said = '';
    try {
      const w = await this.d.fetch(`${API}/me`, {
        headers: { authorization: `Bearer ${r.access}` },
        signal: AbortSignal.timeout(20_000),
      });
      status = w.status;
      if (w.ok) me = (await w.json()) as typeof me;
      else {
        // Spotify's own reason, so the screen can show it word for word.
        const e = (await w.json().catch(() => ({}))) as { error?: { message?: unknown } | string };
        const m = typeof e.error === 'object' ? e.error?.message : e.error;
        said = typeof m === 'string' ? m.slice(0, 160) : '';
      }
    } catch {
      /* handled below */
    }
    const who = typeof me.id === 'string' && /^[\w.-]{1,80}$/.test(me.id) ? me.id : '';
    if (!who)
      return {
        ok: false,
        message:
          status === 403
            ? `Spotify let this account sign in but won’t let it use your app yet${said ? ` (Spotify said: “${said}”)` : ''}. Add its name and the exact email it signed up with under User Management at developer.spotify.com/dashboard (your app’s Settings), then try again. The account that owns the app needs Premium.`
            : `Spotify wouldn’t say who signed in${status ? ` (it answered ${status}${said ? `: ${said}` : ''})` : ''}. Try again in a minute.`,
      };
    const name = (typeof me.display_name === 'string' && me.display_name.slice(0, 60)) || who;
    const sameAgain = another && !!prior?.accounts?.[who];
    await this.save({
      clientId,
      active: who,
      accounts: { ...(prior?.accounts ?? {}), [who]: { name, ...r } },
    });
    if (sameAgain)
      return {
        ok: true,
        message: `That was ${name}, which is already connected, so no second account was added. Spotify signs in with whoever your browser is logged in as: log out of Spotify in your browser (or use a private window), then try again.`,
      };
    return { ok: true, message: `Spotify is connected (${name}).` };
  }

  /** Why the last token request failed (Spotify's own short reason), for the error message. */
  private lastTokenError = '';

  private async tokenCall(
    form: Record<string, string>,
  ): Promise<{ access: string; refresh?: string; expires: number } | null> {
    try {
      const r = await this.d.fetch(`${ACCOUNTS}/api/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(form).toString(),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) {
        const e = (await r.json().catch(() => ({}))) as Record<string, unknown>;
        this.lastTokenError = `${r.status}: ${String(e['error_description'] ?? e['error'] ?? '').slice(0, 100)}`;
        return null;
      }
      const j = (await r.json()) as Record<string, unknown>;
      if (typeof j['access_token'] !== 'string') return null;
      return {
        access: j['access_token'],
        ...(typeof j['refresh_token'] === 'string' ? { refresh: j['refresh_token'] } : {}),
        expires: this.now() + (Number(j['expires_in']) || 3600) * 1000 - 60_000,
      };
    } catch {
      return null;
    }
  }

  private async token(force = false): Promise<string> {
    const s = await this.load();
    const id =
      this.fixed && s?.accounts?.[this.fixed]?.refresh
        ? this.fixed
        : s?.active && s.accounts?.[s.active]?.refresh
          ? s.active
          : Object.keys(s?.accounts ?? {})[0];
    const a = id ? s?.accounts?.[id] : undefined;
    if (!s || !id || !a?.refresh) throw new Error('Connect Spotify first.');
    if (!force && a.access && (a.expires ?? 0) > this.now()) return a.access;
    const r = await this.tokenCall({
      client_id: s.clientId,
      grant_type: 'refresh_token',
      refresh_token: a.refresh,
    });
    const others = Object.fromEntries(Object.entries(s.accounts ?? {}).filter(([k]) => k !== id));
    if (!r) {
      await this.save({
        clientId: s.clientId,
        accounts: others,
        active: s.active && s.active !== id ? s.active : Object.keys(others)[0],
      });
      throw new Error(`Spotify signed ${a.name} out. Connect it again.`);
    }
    await this.save({
      clientId: s.clientId,
      active: s.active && s.accounts?.[s.active] ? s.active : id,
      accounts: { ...s.accounts, [id]: { name: a.name, ...r, refresh: r.refresh ?? a.refresh } },
    });
    return r.access;
  }

  /** One call to Spotify's API. Waits and retries once when Spotify says slow down. */
  async api(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    tries = 0,
    fresh = false,
  ): Promise<unknown> {
    if (!path.startsWith('/')) throw new Error('Bad address.');
    const r = await this.d.fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await this.token(fresh)}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    if (r.status === 401 && !fresh) return this.api(method, path, body, tries, true);
    if (r.status === 429 && tries < 2) {
      const wait = Math.min(10, Number(r.headers.get('retry-after')) || 2);
      await (this.d.wait ?? ((ms) => new Promise((ok) => setTimeout(ok, ms))))(wait * 1000);
      return this.api(method, path, body, tries + 1, fresh);
    }
    if (!r.ok) {
      if (r.status === 403)
        throw new Error(
          'Spotify said no. Other apps can only read playlists you made or share, and your Spotify developer app needs Premium on its owner’s account.',
        );
      if (r.status === 404) throw new Error('Spotify couldn’t find that.');
      throw new Error(`Spotify said ${r.status}.`);
    }
    return r.status === 204 ? {} : r.json().catch(() => ({}));
  }

  /** Your playlists (mine = you made it or share it: the only ones Spotify lets other apps read). */
  async playlists(): Promise<SpPlaylist[]> {
    const me = (await this.api('GET', '/me')) as { id?: string };
    const out: SpPlaylist[] = [];
    for (let offset = 0; offset < 500; offset += 50) {
      const j = (await this.api('GET', `/me/playlists?limit=50&offset=${offset}`)) as {
        items?: Array<Record<string, unknown> | null>;
        next?: string | null;
      };
      for (const p of j.items ?? []) {
        if (!p || typeof p['id'] !== 'string') continue;
        const owner = (p['owner'] as Record<string, unknown> | undefined) ?? {};
        const total = ((p['items'] ?? p['tracks']) as Record<string, unknown> | undefined)?.[
          'total'
        ];
        out.push({
          id: String(p['id']).slice(0, 40),
          name: String(p['name'] ?? 'Playlist').slice(0, 100),
          tracks: Number(total) || 0,
          mine: owner['id'] === me.id || p['collaborative'] === true,
          owner: String(owner['display_name'] ?? owner['id'] ?? '').slice(0, 60),
        });
      }
      if (!j.next) break;
    }
    return out;
  }

  /** All the songs of a playlist (or your liked songs). */
  async tracks(source: string): Promise<SpTrack[]> {
    if (source !== LIKED && !/^[A-Za-z0-9]{10,40}$/.test(source)) throw new Error('Bad playlist.');
    const out: SpTrack[] = [];
    for (let offset = 0; offset < MAX_TRACKS; offset += 50) {
      const path =
        source === LIKED
          ? `/me/tracks?limit=50&offset=${offset}`
          : `/playlists/${source}/items?limit=50&offset=${offset}`;
      const j = (await this.api('GET', path)) as {
        items?: Array<Record<string, unknown> | null>;
        next?: string | null;
      };
      for (const it of j.items ?? []) {
        const t = fromApiTrack(it?.['item'] ?? it?.['track']);
        if (t) out.push(t);
      }
      if (!j.next) break;
    }
    return dedupeTracks(out);
  }

  /** One song by its id (Spotify no longer lets apps ask for several at once). */
  async track(id: string): Promise<SpTrack | null> {
    if (!/^[A-Za-z0-9]{10,30}$/.test(id)) return null;
    try {
      return fromApiTrack(await this.api('GET', `/tracks/${id}`));
    } catch {
      return null;
    }
  }

  /** Songs matching a search (Spotify now gives at most 10 per call). */
  async search(query: string, offset = 0): Promise<SpTrack[]> {
    const q = query.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!q) return [];
    const j = (await this.api(
      'GET',
      `/search?type=track&limit=10&offset=${Math.max(0, Math.min(40, offset))}&q=${encodeURIComponent(q)}`,
    )) as { tracks?: { items?: unknown[] } };
    return (j.tracks?.items ?? []).map(fromApiTrack).filter((t): t is SpTrack => !!t);
  }

  /** Songs by one artist: Spotify's search, a page of ten at a time (the artist's "top songs" and
   *  album lists are closed to apps now). Only songs that really list that artist. */
  async artistSongs(name: string, count = 25): Promise<SpTrack[]> {
    const artist = name.replace(/\s+/g, ' ').trim().slice(0, 100);
    if (artist.length < 2) return [];
    const want = Math.max(5, Math.min(50, Math.round(count)));
    const found: SpTrack[] = [];
    for (let page = 0; page < 5 && songsByArtist(found, artist, 60).length < want; page++) {
      const got = await this.search(`artist:"${artist.replace(/"/g, ' ')}"`, page * 10);
      if (!got.length) break;
      found.push(...got);
    }
    return songsByArtist(found, artist, want);
  }

  /** Make a new PRIVATE playlist holding these songs. Never touches existing playlists. */
  async create(name: string, ids: string[]): Promise<{ id: string; url: string; added: number }> {
    const clean = cleanName(name);
    const list = [...new Set(ids)]
      .filter((i) => /^[A-Za-z0-9]{10,30}$/.test(i))
      .slice(0, MAX_TRACKS);
    if (!clean) throw new Error('Give the playlist a name.');
    if (!list.length) throw new Error('No songs to add.');
    const made = (await this.api('POST', '/me/playlists', {
      name: clean,
      public: false,
      description: 'Sorted with Alton.',
    })) as { id?: string; external_urls?: { spotify?: string } };
    if (!made.id || !/^[A-Za-z0-9]+$/.test(made.id))
      throw new Error('Spotify didn’t make the playlist.');
    for (let i = 0; i < list.length; i += 100)
      await this.api('POST', `/playlists/${made.id}/items`, {
        uris: list.slice(i, i + 100).map((x) => `spotify:track:${x}`),
      });
    const url = made.external_urls?.spotify;
    return {
      id: made.id,
      url: typeof url === 'string' && /^https:\/\/open\.spotify\.com\//.test(url) ? url : '',
      added: list.length,
    };
  }

  /** A cover picture as a data address, from Spotify's picture server only. */
  async image(url: string): Promise<string | null> {
    if (!IMAGE.test(url)) return null;
    const hit = this.images.get(url);
    if (hit !== undefined) return hit;
    let out: string | null = null;
    try {
      const r = await this.d.fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (r.ok && (!r.url || /^https:\/\/i\.scdn\.co\//.test(r.url))) {
        const buf = Buffer.from(await r.arrayBuffer());
        const jpg = buf[0] === 0xff && buf[1] === 0xd8;
        const png = buf[0] === 0x89 && buf[1] === 0x50;
        if ((jpg || png) && buf.length <= MAX_IMAGE)
          out = `data:image/${jpg ? 'jpeg' : 'png'};base64,${buf.toString('base64')}`;
      }
    } catch {
      out = null;
    }
    this.images.set(url, out);
    if (this.images.size > 150) this.images.delete(this.images.keys().next().value as string);
    return out;
  }
}
