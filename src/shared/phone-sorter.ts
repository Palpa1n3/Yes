/** The playlist sorter as the phone sees it: the song on screen and the counts, never the
 *  whole deck. */
import { counts, type SorterSession, type SpPlaylist, type SpTrack } from './playlist-sorter';

export interface PhoneSorterDeck {
  from: string;
  newName: string;
  kept: number;
  skipped: number;
  left: number;
  canUndo: boolean;
  top: SpTrack | null;
  /** The last few songs kept, newest first. */
  lastKept: string[];
}

export interface PhoneSorter {
  /** Spotify is signed in on the PC. */
  connected: boolean;
  deck: PhoneSorterDeck | null;
}

export type PhonePlaylist = Pick<SpPlaylist, 'id' | 'name' | 'tracks' | 'account'>;

export function phoneDeck(s: SorterSession | null): PhoneSorterDeck | null {
  if (!s) return null;
  return {
    from: s.source.name,
    newName: s.newName,
    ...counts(s),
    canUndo: s.history.length > 0,
    top: s.queue[0] ?? null,
    lastKept: s.kept
      .slice(-5)
      .reverse()
      .map((t) => `${t.title} · ${t.artists[0] ?? ''}`),
  };
}
