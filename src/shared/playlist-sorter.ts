/** Playlist sorter (Tinder for songs): go through an old playlist, keep or skip each song, then
 *  make a new playlist from what you kept, with suggested songs mixed in. Pure parts only; the
 *  Spotify sign-in and the web calls are in main. */

export interface SpTrack {
  id: string;
  /** spotify:track:… (what the playlist and the Spotify app use). */
  uri: string;
  title: string;
  artists: string[];
  album: string;
  image?: string;
  ms: number;
  /** Set on songs Alton suggests (not from the old playlist). */
  suggested?: { kind: 'same' | 'new'; why: string };
  /** Added from a pasted list (a friend's playlist), not from the playlist being sorted. */
  pasted?: boolean;
  /** Why it is in the deck, when you asked for it ("By Radiohead"). Shown on the card. */
  from?: string;
}

export interface SpPlaylist {
  id: string;
  name: string;
  tracks: number;
  /** One you made or share (the only kind Spotify lets other apps read now). */
  mine: boolean;
  owner: string;
  /** Which connected Spotify account this playlist is in. */
  account?: string;
  accountName?: string;
}

export const LIKED = 'liked';

export interface SorterStatus {
  connected: boolean;
  hasClientId: boolean;
  redirectUri: string;
  /** Connected Spotify accounts (a second one can be added). */
  accounts: Array<{ id: string; name: string; active: boolean }>;
}

export interface SorterSession {
  /** Where the songs came from: a playlist id, or 'liked'. */
  source: { id: string; name: string };
  /** Name of the playlist to make. */
  newName: string;
  /** A second new playlist, made from the songs you skipped (when set). */
  otherName?: string;
  /** Songs still to decide, first is the one on screen. */
  queue: SpTrack[];
  kept: SpTrack[];
  skipped: SpTrack[];
  /** The order choices were made in (so Undo takes back the last one). */
  history: Array<'keep' | 'skip'>;
  /** Ids already suggested (never suggested twice). */
  suggestedIds: string[];
  updatedAt: number;
}

export const MAX_TRACKS = 1500;
export const SUGGEST_EVERY = 5;

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** A track from Spotify's JSON, or null for local files, podcasts and anything incomplete. */
export function fromApiTrack(raw: unknown): SpTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const id = str(t['id'], 40);
  if (!/^[A-Za-z0-9]{10,30}$/.test(id) || t['is_local'] === true) return null;
  if (t['type'] !== undefined && t['type'] !== 'track') return null;
  const title = str(t['name']);
  if (!title) return null;
  const artists = (Array.isArray(t['artists']) ? t['artists'] : [])
    .map((a) => str((a as Record<string, unknown>)?.['name'], 100))
    .filter(Boolean)
    .slice(0, 5);
  const album =
    t['album'] && typeof t['album'] === 'object' ? (t['album'] as Record<string, unknown>) : {};
  const images = Array.isArray(album['images'])
    ? (album['images'] as Array<Record<string, unknown>>)
    : [];
  // The middle-sized picture (about 300 px) is plenty for a card.
  const img =
    images.find((i) => Number(i?.['width']) <= 400 && Number(i?.['width']) >= 200) ?? images[0];
  const image = str(img?.['url'], 300);
  return {
    id,
    uri: `spotify:track:${id}`,
    title,
    artists: artists.length ? artists : ['Unknown artist'],
    album: str(album['name'], 150),
    ...(/^https:\/\/i\.scdn\.co\//.test(image) ? { image } : {}),
    ms: Math.max(0, Math.round(Number(t['duration_ms']) || 0)),
  };
}

/** The same song only once (a playlist can hold it twice). */
export function dedupeTracks(list: SpTrack[]): SpTrack[] {
  const seen = new Set<string>();
  const out: SpTrack[] = [];
  for (const t of list) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out.slice(0, MAX_TRACKS);
}

export function newSession(
  source: { id: string; name: string },
  tracks: SpTrack[],
  newName: string,
  now = Date.now(),
): SorterSession {
  return {
    source,
    newName: cleanName(newName) || `${source.name} (sorted)`,
    queue: dedupeTracks(tracks),
    kept: [],
    skipped: [],
    history: [],
    suggestedIds: [],
    updatedAt: now,
  };
}

/** A playlist name Spotify will take: no line breaks, up to 100 characters. */
export function cleanName(s: string): string {
  return s
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

/** Keep or skip the song on screen. */
export function decide(s: SorterSession, keep: boolean, now = Date.now()): SorterSession {
  const [top, ...rest] = s.queue;
  if (!top) return s;
  return {
    ...s,
    queue: rest,
    kept: keep ? [...s.kept, top] : s.kept,
    skipped: keep ? s.skipped : [...s.skipped, top],
    history: [...s.history, keep ? 'keep' : 'skip'].slice(
      -MAX_TRACKS * 2,
    ) as SorterSession['history'],
    updatedAt: now,
  };
}

/** Take back the last choice: the song comes back on screen. */
export function undo(s: SorterSession, now = Date.now()): SorterSession {
  const last = s.history[s.history.length - 1];
  if (!last) return s;
  const keep = last === 'keep';
  const song = keep ? s.kept[s.kept.length - 1] : s.skipped[s.skipped.length - 1];
  if (!song) return s;
  return {
    ...s,
    kept: keep ? s.kept.slice(0, -1) : s.kept,
    skipped: keep ? s.skipped : s.skipped.slice(0, -1),
    queue: [song, ...s.queue],
    history: s.history.slice(0, -1),
    updatedAt: now,
  };
}

/** A saved session read back from disk: anything odd is dropped, never trusted. */
export function readSession(raw: unknown): SorterSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const src = r['source'] as Record<string, unknown> | undefined;
  const id = str(src?.['id'], 60);
  if (!id || !/^[\w-]+$/.test(id)) return null;
  const tracks = (v: unknown): SpTrack[] =>
    (Array.isArray(v) ? v : [])
      .flatMap((x): SpTrack[] => {
        const t = x as Partial<SpTrack> | null;
        const id = str(t?.id, 40);
        const title = str(t?.title);
        if (!/^[A-Za-z0-9]{10,30}$/.test(id) || !title) return [];
        const image = str(t?.image, 300);
        const k = t?.suggested;
        return [
          {
            id,
            uri: `spotify:track:${id}`,
            title,
            artists: (Array.isArray(t?.artists) ? t.artists : [])
              .map((a) => str(a, 100))
              .filter(Boolean)
              .slice(0, 5),
            album: str(t?.album, 150),
            ...(/^https:\/\/i\.scdn\.co\//.test(image) ? { image } : {}),
            ms: Math.max(0, Math.round(Number(t?.ms) || 0)),
            ...(t?.pasted === true ? { pasted: true } : {}),
            ...(str(t?.from, 80) ? { from: str(t?.from, 80) } : {}),
            ...(k && (k.kind === 'same' || k.kind === 'new')
              ? { suggested: { kind: k.kind, why: str(k.why, 200) } }
              : {}),
          },
        ];
      })
      .slice(0, MAX_TRACKS);
  const queue = tracks(r['queue']);
  const kept = tracks(r['kept']);
  const skipped = tracks(r['skipped']);
  return {
    source: { id, name: str(src?.['name'], 100) || 'Playlist' },
    newName: cleanName(str(r['newName'])) || 'New playlist',
    ...(cleanName(str(r['otherName'])) ? { otherName: cleanName(str(r['otherName'])) } : {}),
    queue,
    kept,
    skipped,
    history: (Array.isArray(r['history']) ? r['history'] : [])
      .filter((h): h is 'keep' | 'skip' => h === 'keep' || h === 'skip')
      .slice(-(kept.length + skipped.length)),
    suggestedIds: (Array.isArray(r['suggestedIds']) ? r['suggestedIds'] : [])
      .map((x) => str(x, 40))
      .filter(Boolean)
      .slice(0, 600),
    updatedAt: Number(r['updatedAt']) || 0,
  };
}

export function counts(s: SorterSession): { kept: number; skipped: number; left: number } {
  return { kept: s.kept.length, skipped: s.skipped.length, left: s.queue.length };
}

const norm = (x: string): string =>
  x
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\s+-\s+(remaster(ed)?|live|mono|stereo|single version|radio edit|\d{4}.*)$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** What the kept songs say about taste, in a few lines for Claude: artists you keep most, and
 *  some titles. Skipped songs are included so it can steer away from them. */
export function tasteLine(kept: SpTrack[], skipped: SpTrack[]): string {
  const top = (list: SpTrack[], n: number): string => {
    const c = new Map<string, number>();
    for (const t of list) for (const a of t.artists.slice(0, 1)) c.set(a, (c.get(a) ?? 0) + 1);
    return [...c.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([a, k]) => (k > 1 ? `${a} (${k})` : a))
      .join(', ');
  };
  const recent = kept
    .slice(-25)
    .map((t) => `${t.title} – ${t.artists[0]}`)
    .join('; ');
  return [
    `Kept artists: ${top(kept, 15) || 'none yet'}.`,
    `Kept songs (latest): ${recent || 'none yet'}.`,
    skipped.length ? `Skipped artists: ${top(skipped, 8)}.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface WantedSong {
  title: string;
  artist: string;
  kind: 'same' | 'new';
  why: string;
}

/** What Claude said it wants to suggest, cleaned. */
export function parseWanted(raw: unknown, max = 20): WantedSong[] {
  const out: WantedSong[] = [];
  const seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const title = str(o['title'], 120).trim();
    const artist = str(o['artist'], 100).trim();
    if (!title || !artist) continue;
    const key = norm(title) + '|' + norm(artist);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title,
      artist,
      kind: o['kind'] === 'same' || o['kind'] === 'same_artist' ? 'same' : 'new',
      why: str(o['why'], 160).trim(),
    });
    if (out.length >= max) break;
  }
  return out;
}

/** The search result that is this song: the same title (ignoring "(Remastered)" and the like)
 *  by the same artist. Never "close enough": a wrong song in the playlist is worse than a gap. */
export function pickMatch(
  cands: SpTrack[],
  want: { title: string; artist: string },
): SpTrack | null {
  const t = norm(want.title);
  const a = norm(want.artist);
  if (!t || !a) return null;
  return (
    cands.find(
      (c) =>
        norm(c.title) === t &&
        c.artists.some((x) => norm(x) === a || norm(x).includes(a) || a.includes(norm(x))),
    ) ?? null
  );
}

/** Put suggestions into what's left of the old playlist: one after every few songs, so the deck
 *  feels mixed. Songs you already decided on, or already have in the deck, are left out. */
export function weaveSuggestions(
  s: SorterSession,
  found: SpTrack[],
  every = SUGGEST_EVERY,
): SorterSession {
  const known = new Set([...s.queue, ...s.kept, ...s.skipped].map((t) => t.id));
  const fresh = found.filter(
    (t) => t.suggested && !known.has(t.id) && !s.suggestedIds.includes(t.id),
  );
  if (!fresh.length) return s;
  const queue: SpTrack[] = [];
  const old = [...s.queue];
  // Start after the song on screen so it doesn't change under the user's finger.
  if (old.length) queue.push(old.shift() as SpTrack);
  let i = 0;
  let n = 0;
  while (old.length || i < fresh.length) {
    if (n > 0 && n % every === 0 && i < fresh.length) queue.push(fresh[i++] as SpTrack);
    else if (old.length) queue.push(old.shift() as SpTrack);
    else queue.push(fresh[i++] as SpTrack);
    n++;
  }
  return { ...s, queue, suggestedIds: [...s.suggestedIds, ...fresh.map((t) => t.id)].slice(-600) };
}

export function msText(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const MAX_PASTE = 150;

export interface PastedList {
  /** Spotify song ids found in links ("open.spotify.com/track/…" or "spotify:track:…"). */
  ids: string[];
  /** Lines like "Title - Artist". */
  lines: Array<{ title: string; artist: string }>;
  /** Links to whole playlists: Alton can't read those unless they're yours. */
  playlistLinks: number;
  /** Lines that were neither (so the screen can say so). */
  ignored: number;
}

/** What someone pasted: song links and/or "Title - Artist" lines. In Spotify, selecting songs in
 *  a playlist and copying gives one song link per line. */
export function parsePasted(text: string): PastedList {
  const ids: string[] = [];
  const lines: PastedList['lines'] = [];
  let playlistLinks = 0;
  let ignored = 0;
  for (const raw of String(text).split(/[\r\n]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const found = [
      ...line.matchAll(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{10,30})/g),
      ...line.matchAll(/spotify:track:([A-Za-z0-9]{10,30})/g),
    ].map((m) => m[1] as string);
    if (found.length) {
      ids.push(...found);
      continue;
    }
    if (/open\.spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/|spotify:playlist:/.test(line)) {
      playlistLinks++;
      continue;
    }
    const m = line.match(/^(.{1,120}?)\s+[-–—]\s+(.{1,100})$/);
    if (m && !/^https?:/i.test(line))
      lines.push({ title: (m[1] as string).trim(), artist: (m[2] as string).trim() });
    else ignored++;
  }
  return {
    ids: [...new Set(ids)].slice(0, MAX_PASTE),
    lines: lines.slice(0, MAX_PASTE),
    playlistLinks,
    ignored,
  };
}

/** Put songs into the deck right after the one on screen (skipping any already decided on or in
 *  the deck). */
export function addToDeck(
  s: SorterSession,
  songs: SpTrack[],
  from?: string,
  now = Date.now(),
): SorterSession {
  const known = new Set([...s.queue, ...s.kept, ...s.skipped].map((t) => t.id));
  const fresh = dedupeTracks(songs)
    .filter((t) => !known.has(t.id))
    .map((t) => (from ? { ...t, from: from.slice(0, 80) } : { ...t, pasted: true }));
  if (!fresh.length) return s;
  const [top, ...rest] = s.queue;
  return { ...s, queue: top ? [top, ...fresh, ...rest] : fresh, updatedAt: now };
}

/** Songs by this artist from search results: the artist must really be one of the song's artists
 *  (a search for "Muse" also finds songs that merely mention it), and the same song from several
 *  albums is kept once. */
export function songsByArtist(found: SpTrack[], artist: string, max = 50): SpTrack[] {
  const a = norm(artist);
  if (a.length < 2) return [];
  const seen = new Set<string>();
  const out: SpTrack[] = [];
  for (const t of found) {
    if (!t.artists.some((x) => norm(x) === a)) continue;
    const key = norm(t.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** Artists you have only a few songs by (up to 2 in everything loaded), the ones you kept
 *  something of first: good candidates for "give me more of them". */
export function fewSongArtists(s: SorterSession, max = 12): Array<{ name: string; have: number }> {
  const have = new Map<string, { name: string; all: number; kept: number }>();
  const add = (t: SpTrack, kept: boolean): void => {
    const name = t.artists[0];
    if (!name || t.suggested) return;
    const k = norm(name);
    const e = have.get(k) ?? { name, all: 0, kept: 0 };
    e.all++;
    if (kept) e.kept++;
    have.set(k, e);
  };
  for (const t of s.kept) add(t, true);
  for (const t of [...s.queue, ...s.skipped]) add(t, false);
  return [...have.values()]
    .filter((e) => e.all <= 2)
    .sort((a, b) => b.kept - a.kept || a.all - b.all || a.name.localeCompare(b.name))
    .slice(0, max)
    .map((e) => ({ name: e.name, have: e.all }));
}
