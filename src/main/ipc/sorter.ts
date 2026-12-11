import { app, safeStorage, shell } from 'electron';
import Anthropic from '@anthropic-ai/sdk';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import {
  LIKED,
  dedupeTracks,
  newSession,
  parsePasted,
  pickMatch,
  readSession,
  type SorterSession,
  type SpPlaylist,
  type SpTrack,
} from '@shared/playlist-sorter';
import type { MainContext } from '../context';
import { SecretStore } from '../services/secret-store';
import { Spotify } from '../services/spotify';
import { suggestSongs, type SuggestMode } from '../services/sorter-suggest';
import { handle } from './handle';

/** The playlist sorter (Tinder for songs): Spotify sign-in, your playlists, suggestions and
 *  the new playlist. Alton never sees your Spotify password, and nothing here changes an
 *  existing playlist: it only makes a new private one, after you confirm on screen. */
export function registerSorterIpc(ctx: MainContext): void {
  const dir = app.getPath('userData');
  const spotify = new Spotify({
    fetch: (...a) => fetch(...a),
    openExternal: (u) => shell.openExternal(u),
    store: new SecretStore(join(dir, 'spotify-token.bin'), safeStorage),
  });
  const anthropic = new SecretStore(join(dir, 'anthropic-key.bin'), safeStorage);
  const file = join(dir, 'sorter-session.json');

  const read = (): SorterSession | null => {
    try {
      return existsSync(file) ? readSession(JSON.parse(readFileSync(file, 'utf8'))) : null;
    } catch {
      return null;
    }
  };
  const write = (s: SorterSession): void => {
    writeFileSync(`${file}.tmp`, JSON.stringify(s));
    renameSync(`${file}.tmp`, file);
  };
  const msg = (e: unknown): string => (e instanceof Error ? e.message : 'That didn’t work.');

  handle(IPC.sorter.status, () => spotify.status());
  handle(IPC.sorter.connect, async (clientId, another) => {
    const r = await spotify.connect(
      typeof clientId === 'string' && clientId ? clientId : undefined,
      another === true,
    );
    if (r.ok) ctx.audit.add('action', 'Connected a Spotify account for the playlist sorter');
    return r;
  });
  handle(IPC.sorter.disconnect, async (id) => {
    await spotify.disconnect(typeof id === 'string' ? id : undefined);
    ctx.audit.add('action', 'Disconnected a Spotify account');
    return spotify.status();
  });
  handle(IPC.sorter.switchAccount, async (id) => {
    await spotify.switchTo(String(id ?? ''));
    return spotify.status();
  });
  // Songs from a friend's playlist: pasted song links, or "Title - Artist" lines. Spotify only
  // lets other apps read playlists you made or share, so this is how those songs get in.
  const importPasted = async (
    text: string,
  ): Promise<{ ok: boolean; message: string; tracks: SpTrack[] }> => {
    const list = parsePasted(text);
    const out: SpTrack[] = [];
    for (let i = 0; i < list.ids.length; i += 4) {
      const got = await Promise.all(list.ids.slice(i, i + 4).map((id) => spotify.track(id)));
      for (const t of got) if (t) out.push(t);
    }
    for (let i = 0; i < list.lines.length; i += 4) {
      const got = await Promise.all(
        list.lines.slice(i, i + 4).map(async (w) => {
          const hits = await spotify.search(`track:${w.title} artist:${w.artist}`).catch(() => []);
          return pickMatch(hits, w);
        }),
      );
      for (const t of got) if (t) out.push(t);
    }
    const tracks = dedupeTracks(out);
    const wanted = list.ids.length + list.lines.length;
    const bits = [
      wanted ? `Found ${tracks.length} of ${wanted} songs.` : 'No songs found in that.',
      list.playlistLinks
        ? `${list.playlistLinks} playlist link${list.playlistLinks === 1 ? '' : 's'} can’t be read (Spotify only lets Alton read your own playlists). Open it in Spotify, select the songs, copy and paste them here instead.`
        : '',
      list.ignored
        ? `${list.ignored} line${list.ignored === 1 ? '' : 's'} weren’t song links or “Title - Artist”.`
        : '',
    ].filter(Boolean);
    return { ok: tracks.length > 0, message: bits.join(' '), tracks };
  };
  handle(IPC.sorter.artistSongs, async (artist, count) => {
    const name = String(artist ?? '').trim();
    if (name.length < 2) return { ok: false, message: 'Type an artist’s name.', tracks: [] };
    try {
      const tracks = await spotify.artistSongs(name, typeof count === 'number' ? count : 25);
      return {
        ok: tracks.length > 0,
        message: tracks.length
          ? `Found ${tracks.length} songs by ${name}.`
          : `Spotify found no songs by an artist called “${name}”. Check the spelling.`,
        tracks,
      };
    } catch (e) {
      return { ok: false, message: msg(e), tracks: [] };
    }
  });
  handle(IPC.sorter.importPasted, (text) => importPasted(String(text ?? '').slice(0, 30_000)));
  const playlists = async () => {
    // Every connected account, one after the other (never in parallel: they share one store).
    const st = await spotify.status();
    const all: SpPlaylist[] = [];
    const problems: string[] = [];
    for (const a of st.accounts) {
      try {
        const list = await spotify.as(a.id).playlists();
        all.push(...list.map((p) => ({ ...p, account: a.id, accountName: a.name })));
      } catch (e) {
        problems.push(`${a.name}: ${msg(e)}`);
      }
    }
    return {
      ok: all.length > 0 || problems.length === 0,
      message: problems.join(' '),
      playlists: all,
    };
  };
  const start = async (sources: unknown, newName: unknown, pasted: unknown) => {
    const picked = (Array.isArray(sources) ? sources : [])
      .filter((x) => x && typeof x.id === 'string')
      .slice(0, 8);
    try {
      let tracks: SpTrack[] = [];
      for (const src of picked) {
        const from =
          typeof src.account === 'string' && src.account ? spotify.as(src.account) : spotify;
        tracks.push(...(await from.tracks(src.id === LIKED ? LIKED : src.id)));
      }
      let note = '';
      const text = typeof pasted === 'string' ? pasted.trim() : '';
      if (text) {
        const r = await importPasted(text);
        tracks.push(...r.tracks.map((t) => ({ ...t, pasted: true })));
        note = ` ${r.message}`;
      }
      tracks = dedupeTracks(tracks);
      if (!tracks.length)
        return { ok: false, message: `Nothing to sort yet.${note}`, session: null };
      const names = picked.map((x) => String(x.name ?? '').slice(0, 60) || 'Playlist');
      if (text) names.push('pasted songs');
      const only = picked.length === 1 && !text ? picked[0] : undefined;
      const s = newSession(
        { id: only ? only.id : 'mix', name: names.join(' + ').slice(0, 100) || 'Songs' },
        tracks,
        String(newName ?? ''),
      );
      write(s);
      return { ok: true, message: `${s.queue.length} songs to go through.${note}`, session: s };
    } catch (e) {
      return { ok: false, message: msg(e), session: null };
    }
  };
  handle(IPC.sorter.playlists, playlists);
  handle(IPC.sorter.start, start);
  handle(IPC.sorter.resume, () => read());
  handle(IPC.sorter.save, (s) => {
    const clean = readSession(s);
    // The phone may have carried on with this deck while the PC screen held an older copy.
    const cur = read();
    const stale =
      !!clean && !!cur && cur.source.id === clean.source.id && cur.updatedAt > clean.updatedAt;
    if (clean && !stale) write(clean);
    return !!clean;
  });
  const discard = (): undefined => {
    rmSync(file, { force: true });
    return undefined;
  };
  handle(IPC.sorter.discard, discard);
  const suggest = async (raw: unknown, mode: unknown) => {
    const s = readSession(raw);
    if (!s) return { ok: false, message: 'Nothing to base suggestions on.', found: [] };
    const m: SuggestMode = mode === 'same' || mode === 'new' ? mode : 'both';
    const k = await anthropic.get();
    const settings = ctx.settings.get();
    try {
      return await suggestSongs(
        {
          client: async () => (k ? new Anthropic({ apiKey: k, maxRetries: 1 }) : null),
          model: () => (settings.saver ? 'claude-haiku-5-5' : 'claude-sonnet-5-5'),
          search: (q) => spotify.search(q),
          onUsage: (model, usage) =>
            void ctx.usage.record(model, usage as Anthropic.Usage, 'playlist-sorter'),
        },
        s,
        m,
      );
    } catch (e) {
      return { ok: false, message: msg(e), found: [] as SpTrack[] };
    }
  };
  handle(IPC.sorter.suggest, suggest);
  // The only thing that changes anything on Spotify: a NEW private playlist, from this screen.
  const create = async (raw: unknown, accountId?: unknown) => {
    const s = readSession(raw);
    if (!s || !s.kept.length) return { ok: false, message: 'Keep some songs first.', url: '' };
    try {
      const into = typeof accountId === 'string' && accountId ? spotify.as(accountId) : spotify;
      const r = await into.create(
        s.newName,
        s.kept.map((t) => t.id),
      );
      ctx.audit.add('action', `Made a Spotify playlist “${s.newName}” with ${r.added} songs`);
      let message = `Made “${s.newName}” with ${r.added} songs.`;
      // The skipped songs as a second new playlist, when asked for. If it fails the first one
      // stands, and the session ends either way so nothing is made twice.
      if (s.otherName && s.skipped.length)
        try {
          const o = await into.create(
            s.otherName,
            s.skipped.map((t) => t.id),
          );
          ctx.audit.add('action', `Made a Spotify playlist “${s.otherName}” with ${o.added} songs`);
          message += ` And “${s.otherName}” with ${o.added} songs.`;
        } catch (e) {
          message += ` The second playlist, “${s.otherName}”, wasn’t made: ${msg(e)}`;
        }
      rmSync(file, { force: true });
      return { ok: true, message, url: r.url };
    } catch (e) {
      return { ok: false, message: msg(e), url: '' };
    }
  };
  handle(IPC.sorter.create, create);
  handle(IPC.sorter.play, async (uri) => {
    const u = String(uri ?? '');
    if (!/^spotify:track:[A-Za-z0-9]{10,30}$/.test(u)) return false;
    await shell.openExternal(u);
    return true;
  });
  handle(IPC.sorter.openPlaylist, async (url) => {
    const u = String(url ?? '');
    if (!/^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]+/.test(u)) return false;
    await shell.openExternal(u);
    return true;
  });
  const image = (url: unknown) => spotify.image(String(url ?? ''));
  handle(IPC.sorter.image, image);
  ctx.sorter = {
    status: () => spotify.status(),
    playlists,
    start,
    read,
    write,
    discard,
    suggest,
    create,
    image,
  };
}
