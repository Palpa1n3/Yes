/** What the phone's routes may do with the playlist sorter. ipc/sorter.ts provides it; the
 *  Spotify sign-in never leaves the PC. */
import type { SorterSession, SorterStatus, SpPlaylist, SpTrack } from '@shared/playlist-sorter';

export interface SorterHost {
  status(): Promise<SorterStatus>;
  playlists(): Promise<{ ok: boolean; message: string; playlists: SpPlaylist[] }>;
  start(
    sources: unknown,
    newName: unknown,
    pasted: unknown,
  ): Promise<{ ok: boolean; message: string; session: SorterSession | null }>;
  read(): SorterSession | null;
  write(s: SorterSession): void;
  discard(): void;
  suggest(
    s: SorterSession,
    mode: unknown,
  ): Promise<{ ok: boolean; message: string; found: SpTrack[] }>;
  create(s: SorterSession): Promise<{ ok: boolean; message: string; url: string }>;
  image(url: string): Promise<string | null>;
}
