import { describe, expect, it } from 'vitest';
import {
  fewSongArtists,
  songsByArtist,
  addToDeck,
  parsePasted,
  counts,
  decide,
  fromApiTrack,
  newSession,
  parseWanted,
  pickMatch,
  readSession,
  tasteLine,
  undo,
  weaveSuggestions,
  type SpTrack,
} from '@shared/playlist-sorter';

const tr = (n: number, artist = 'Band', extra: Partial<SpTrack> = {}): SpTrack => ({
  id: `track${String(n).padStart(10, '0')}`,
  uri: `spotify:track:track${String(n).padStart(10, '0')}`,
  title: `Song ${n}`,
  artists: [artist],
  album: 'Album',
  ms: 180_000,
  ...extra,
});

describe('playlist sorter logic', () => {
  it('reads a Spotify track, and drops local files, podcasts and incomplete ones', () => {
    const ok = fromApiTrack({
      id: 'abcDEF1234567',
      name: 'Hello',
      type: 'track',
      duration_ms: 200000,
      artists: [{ name: 'A' }, { name: 'B' }],
      album: { name: 'Al', images: [{ url: 'https://i.scdn.co/image/aaa', width: 300 }] },
    });
    expect(ok).toMatchObject({
      title: 'Hello',
      artists: ['A', 'B'],
      image: 'https://i.scdn.co/image/aaa',
    });
    expect(fromApiTrack({ id: 'abcDEF1234567', name: 'x', is_local: true })).toBeNull();
    expect(fromApiTrack({ id: 'abcDEF1234567', name: 'x', type: 'episode' })).toBeNull();
    expect(fromApiTrack({ id: null, name: 'x' })).toBeNull();
    // A picture from anywhere but Spotify's picture server is not kept.
    expect(
      fromApiTrack({
        id: 'abcDEF1234567',
        name: 'x',
        album: { images: [{ url: 'https://evil.example/a.png', width: 300 }] },
      })?.image,
    ).toBeUndefined();
  });

  it('keeps and skips, counts, and undoes in order', () => {
    let s = newSession({ id: 'p1', name: 'Old' }, [tr(1), tr(2), tr(3), tr(2)], '');
    expect(s.queue).toHaveLength(3); // the duplicate is gone
    expect(s.newName).toBe('Old (sorted)');
    s = decide(s, true);
    s = decide(s, false);
    expect(counts(s)).toEqual({ kept: 1, skipped: 1, left: 1 });
    s = undo(s);
    expect(counts(s)).toEqual({ kept: 1, skipped: 0, left: 2 });
    expect(s.queue[0]?.title).toBe('Song 2');
    s = undo(undo(s));
    expect(counts(s)).toEqual({ kept: 0, skipped: 0, left: 3 });
    expect(undo(s)).toBe(s);
  });

  it('keeps the name of a second playlist for the skipped songs only when there is one', () => {
    const s = newSession({ id: 'liked', name: 'Liked Songs' }, [tr(1)], 'Mine');
    expect(readSession(JSON.parse(JSON.stringify(s)))).not.toHaveProperty('otherName');
    const back = readSession(JSON.parse(JSON.stringify({ ...s, otherName: 'The rest' })));
    expect(back?.otherName).toBe('The rest');
    expect(readSession({ ...s, otherName: '   ' })).not.toHaveProperty('otherName');
  });

  it('survives being saved and read back, and refuses bad data', () => {
    let s = newSession(
      { id: 'liked', name: 'Liked Songs' },
      [tr(1), tr(2, 'X', { suggested: { kind: 'new', why: 'Similar' } })],
      'Mine',
    );
    s = decide(s, true);
    const back = readSession(JSON.parse(JSON.stringify(s)));
    expect(back?.kept[0]?.title).toBe('Song 1');
    expect(back?.queue[0]?.suggested).toEqual({ kind: 'new', why: 'Similar' });
    expect(back?.history).toEqual(['keep']);
    expect(readSession(null)).toBeNull();
    expect(readSession({ source: { id: '../x' } })).toBeNull();
    const evil = readSession({
      source: { id: 'p' },
      queue: [
        { id: 'bad id', title: 'x' },
        { id: 'abcDEF1234567', title: 'ok', image: 'https://evil/x.png' },
      ],
    });
    expect(evil?.queue).toHaveLength(1);
    expect(evil?.queue[0]?.image).toBeUndefined();
  });

  it('describes taste: the artists kept most, and what was skipped', () => {
    const line = tasteLine([tr(1, 'A'), tr(2, 'A'), tr(3, 'B')], [tr(4, 'Z')]);
    expect(line).toMatch(/Kept artists: A \(2\), B/);
    expect(line).toMatch(/Skipped artists: Z/);
  });

  it('cleans what Claude wants to suggest', () => {
    const w = parseWanted([
      { title: 'Song', artist: 'A', kind: 'same_artist', why: 'x' },
      { title: 'song', artist: 'a', kind: 'new_artist', why: 'dup' },
      { title: '', artist: 'A' },
      { title: 'Other', artist: 'B', kind: 'new_artist', why: 'y' },
      'junk',
    ]);
    expect(w.map((x) => [x.title, x.kind])).toEqual([
      ['Song', 'same'],
      ['Other', 'new'],
    ]);
  });

  it('matches only the exact song by the same artist', () => {
    const c = [
      tr(1, 'Other Band', { title: 'Hello' }),
      tr(2, 'Adele', { title: 'Hello (Remastered 2015)' }),
    ];
    expect(pickMatch(c, { title: 'Hello', artist: 'Adele' })?.id).toBe(c[1]?.id);
    expect(pickMatch(c, { title: 'Hello', artist: 'Nobody' })).toBeNull();
    expect(pickMatch(c, { title: 'Hell', artist: 'Adele' })).toBeNull();
  });

  it('weaves suggestions in after every few songs, without repeats', () => {
    let s = newSession(
      { id: 'p', name: 'P' },
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => tr(n)),
      '',
    );
    const sug = [20, 21].map((n) => tr(n, 'New', { suggested: { kind: 'new', why: 'w' } }));
    s = weaveSuggestions(s, [...sug, tr(3, 'Band', { suggested: { kind: 'same', why: 'x' } })]);
    expect(s.queue[0]?.title).toBe('Song 1'); // the song on screen doesn't change
    expect(s.queue.filter((t) => t.suggested)).toHaveLength(2); // Song 3 was already in the deck
    expect(s.queue).toHaveLength(14);
    expect(s.queue[6]?.suggested).toBeTruthy();
    // Suggesting the same ones again adds nothing.
    expect(weaveSuggestions(s, sug)).toBe(s);
  });

  it('reads pasted song links and Title - Artist lines, and says what it can’t use', () => {
    const p = parsePasted(
      [
        'https://open.spotify.com/track/abcDEF1234567?si=xyz',
        'https://open.spotify.com/intl-de/track/zzzDEF1234568',
        'spotify:track:abcDEF1234567',
        'Karma Police - Radiohead',
        'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
        'just some words',
        '',
      ].join('\n'),
    );
    expect(p.ids).toEqual(['abcDEF1234567', 'zzzDEF1234568']);
    expect(p.lines).toEqual([{ title: 'Karma Police', artist: 'Radiohead' }]);
    expect(p.playlistLinks).toBe(1);
    expect(p.ignored).toBe(1);
  });

  it('puts added songs right after the one on screen, without repeats', () => {
    let s = newSession({ id: 'p', name: 'P' }, [tr(1), tr(2), tr(3)], '');
    s = decide(s, true); // Song 1 kept
    const next = addToDeck(s, [tr(1), tr(2), tr(9), tr(9)]);
    expect(next.queue.map((t) => t.title)).toEqual(['Song 2', 'Song 9', 'Song 3']);
    expect(next.queue[1]?.pasted).toBe(true);
    expect(addToDeck(next, [tr(9)])).toBe(next);
    expect(readSession(JSON.parse(JSON.stringify(next)))?.queue[1]?.pasted).toBe(true);
  });

  it('keeps only songs that really list the artist, and each song once', () => {
    const found = [
      tr(1, 'Muse', { title: 'Uprising' }),
      tr(2, 'Muse Tribute Band', { title: 'Uprising' }),
      tr(3, 'Muse', { title: 'Uprising (Remastered)' }),
      tr(4, 'Someone', { title: 'Muse' }),
      tr(5, 'Muse', { title: 'Hysteria' }),
    ];
    expect(songsByArtist(found, 'muse').map((t) => t.title)).toEqual(['Uprising', 'Hysteria']);
    expect(songsByArtist(found, 'muse', 1)).toHaveLength(1);
    expect(songsByArtist(found, 'x')).toEqual([]);
  });

  it('finds artists you have only a few songs by, the ones you kept first', () => {
    let s = newSession(
      { id: 'p', name: 'P' },
      [
        tr(1, 'Muse'),
        tr(2, 'Muse'),
        tr(3, 'Muse'),
        tr(4, 'Rare One'),
        tr(5, 'Rare Two'),
        tr(6, 'Rare Two'),
      ],
      '',
    );
    s = decide(s, false);
    s = decide(s, false);
    s = decide(s, false);
    s = decide(s, false); // Rare One skipped
    s = decide(s, true); // Rare Two kept
    const few = fewSongArtists(s);
    expect(few.map((a) => a.name)).toEqual(['Rare Two', 'Rare One']); // Muse has 3: not "few"
    expect(few[0]).toEqual({ name: 'Rare Two', have: 2 });
  });

  it('labels songs you asked for by an artist', () => {
    const s = newSession({ id: 'p', name: 'P' }, [tr(1), tr(2)], '');
    const next = addToDeck(s, [tr(9, 'Muse')], 'By Muse (you asked for them)');
    expect(next.queue[1]?.from).toBe('By Muse (you asked for them)');
    expect(next.queue[1]?.pasted).toBeUndefined();
    expect(readSession(JSON.parse(JSON.stringify(next)))?.queue[1]?.from).toBe(
      'By Muse (you asked for them)',
    );
  });
});
