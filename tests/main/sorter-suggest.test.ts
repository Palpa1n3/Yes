// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { newSession, decide, type SpTrack } from '@shared/playlist-sorter';
import { suggestSongs } from '../../src/main/services/sorter-suggest';

const tr = (n: number, artist: string, title = `Song ${n}`): SpTrack => ({
  id: `track${String(n).padStart(10, '0')}`,
  uri: '',
  title,
  artists: [artist],
  album: '',
  ms: 1,
});
const sessionWith = (kept: number): ReturnType<typeof newSession> => {
  let s = newSession(
    { id: 'p', name: 'P' },
    [1, 2, 3, 4, 5].map((n) => tr(n, n < 3 ? 'Muse' : 'Radiohead')),
    '',
  );
  for (let i = 0; i < kept; i++) s = decide(s, true);
  return s;
};
const claude = (songs: unknown) =>
  ({
    messages: {
      create: vi.fn(async () => ({
        usage: {},
        content: [{ type: 'tool_use', name: 'suggest_songs', input: { songs } }],
      })),
    },
  }) as never;

describe('song suggestions', () => {
  it('needs a few kept songs first', async () => {
    const r = await suggestSongs(
      { client: async () => null, model: () => 'm', search: async () => [] },
      sessionWith(1),
      'both',
    );
    expect(r.ok).toBe(false);
  });

  it('asks Claude, finds the exact songs on Spotify, and tags same-artist and new-artist', async () => {
    const search = vi.fn(async (q: string) =>
      q.includes('Uprising')
        ? [tr(50, 'Muse', 'Uprising')]
        : q.includes('Karma Police')
          ? [tr(51, 'Other', 'Karma Police')]
          : q.includes('Pyramid Song')
            ? [tr(52, 'Radiohead', 'Pyramid Song')]
            : [],
    );
    const r = await suggestSongs(
      {
        client: async () =>
          claude([
            { title: 'Uprising', artist: 'Muse', kind: 'same_artist', why: 'Same band' },
            { title: 'Pyramid Song', artist: 'Radiohead', kind: 'new_artist', why: 'Moody' },
            { title: 'Karma Police', artist: 'Radiohead', kind: 'same_artist', why: 'x' }, // wrong artist on Spotify
            { title: 'Song 1', artist: 'Muse', kind: 'same_artist', why: 'already in the deck' },
          ]),
        model: () => 'm',
        search,
      },
      sessionWith(3),
      'both',
    );
    expect(r.found.map((t) => [t.title, t.suggested?.kind])).toEqual([
      ['Uprising', 'same'],
      ['Pyramid Song', 'new'],
    ]);
  });

  it('without Claude it offers more by the artists you keep, and says how to get the rest', async () => {
    const search = vi.fn(async (q: string) =>
      q === 'artist:Muse' ? [tr(60, 'Muse', 'Hysteria'), tr(1, 'Muse')] : [],
    );
    const r = await suggestSongs(
      { client: async () => null, model: () => 'm', search },
      sessionWith(3),
      'both',
    );
    expect(r.found.map((t) => t.title)).toEqual(['Hysteria']);
    expect(r.message).toMatch(/Claude key/);
  });
});
