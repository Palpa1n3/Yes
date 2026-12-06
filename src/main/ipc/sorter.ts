import { app, safeStorage, shell } from 'electron';
import Anthropic from '@anthropic-ai/sdk';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import {
  LIKED,
  newSession,
  readSession,
  type SorterSession,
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
  handle(IPC.sorter.connect, async (clientId) => {
    const r = await spotify.connect(typeof clientId === 'string' ? clientId : undefined);
    if (r.ok) ctx.audit.add('action', 'Connected Spotify for the playlist sorter');
    return r;
  });
  handle(IPC.sorter.disconnect, async () => {
    await spotify.disconnect();
    ctx.audit.add('action', 'Disconnected Spotify');
    return spotify.status();
  });
  handle(IPC.sorter.playlists, async () => {
    try {
      return { ok: true, message: '', playlists: await spotify.playlists() };
    } catch (e) {
      return { ok: false, message: msg(e), playlists: [] };
    }
  });
  handle(IPC.sorter.start, async (source, name, newName) => {
    const id = String(source ?? '');
    try {
      const tracks = await spotify.tracks(id === LIKED ? LIKED : id);
      if (!tracks.length)
        return { ok: false, message: 'That playlist has no songs Alton can read.', session: null };
      const s = newSession(
        { id, name: String(name ?? '').slice(0, 100) || 'Playlist' },
        tracks,
        String(newName ?? ''),
      );
      write(s);
      return { ok: true, message: `${s.queue.length} songs to go through.`, session: s };
    } catch (e) {
      return { ok: false, message: msg(e), session: null };
    }
  });
  handle(IPC.sorter.resume, () => read());
  handle(IPC.sorter.save, (s) => {
    const clean = readSession(s);
    if (clean) write(clean);
    return !!clean;
  });
  handle(IPC.sorter.discard, (): undefined => {
    rmSync(file, { force: true });
    return undefined;
  });
  handle(IPC.sorter.suggest, async (raw, mode) => {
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
  });
  // The only thing that changes anything on Spotify: a NEW private playlist, from this screen.
  handle(IPC.sorter.create, async (raw) => {
    const s = readSession(raw);
    if (!s || !s.kept.length) return { ok: false, message: 'Keep some songs first.', url: '' };
    try {
      const r = await spotify.create(
        s.newName,
        s.kept.map((t) => t.id),
      );
      ctx.audit.add('action', `Made a Spotify playlist “${s.newName}” with ${r.added} songs`);
      rmSync(file, { force: true });
      return { ok: true, message: `Made “${s.newName}” with ${r.added} songs.`, url: r.url };
    } catch (e) {
      return { ok: false, message: msg(e), url: '' };
    }
  });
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
  handle(IPC.sorter.image, (url) => spotify.image(String(url ?? '')));
}
