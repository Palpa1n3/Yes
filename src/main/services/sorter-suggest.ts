/** Suggesting songs for the playlist sorter: Claude names songs that fit what you kept (more by
 *  the same artists, and new artists in the same style), then each one is looked up on Spotify
 *  and only kept if the exact song is found. Spotify's own recommendations are no longer
 *  available to new apps, so this is how it's done. */
import type Anthropic from '@anthropic-ai/sdk';
import {
  parseWanted,
  pickMatch,
  tasteLine,
  type SorterSession,
  type SpTrack,
  type WantedSong,
} from '@shared/playlist-sorter';

export type SuggestMode = 'both' | 'same' | 'new';

export interface SuggestDeps {
  client(): Promise<Pick<Anthropic, 'messages'> | null>;
  model(): string;
  search(query: string): Promise<SpTrack[]>;
  onUsage?(model: string, usage: unknown): void;
}

export interface SuggestResult {
  ok: boolean;
  message: string;
  found: SpTrack[];
}

const TOOL = {
  name: 'suggest_songs',
  description: 'Songs to suggest for the new playlist.',
  input_schema: {
    type: 'object' as const,
    properties: {
      songs: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'The exact song title.' },
            artist: { type: 'string', description: 'The main artist, exactly as on Spotify.' },
            kind: {
              type: 'string',
              enum: ['same_artist', 'new_artist'],
              description:
                'same_artist: another song by an artist they kept. new_artist: an artist not in their lists.',
            },
            why: { type: 'string', description: 'A few words: why it fits (style, mood, era).' },
          },
          required: ['title', 'artist', 'kind', 'why'],
          additionalProperties: false,
        },
      },
    },
    required: ['songs'],
    additionalProperties: false,
  },
};

const HOW: Record<SuggestMode, string> = {
  both: 'About half should be other songs by artists they kept (kind same_artist), and about half by artists NOT in their lists but in the same style (kind new_artist).',
  same: 'All should be other songs by artists they kept (kind same_artist), not the songs already listed.',
  new: 'All should be by artists NOT in their lists but in the same style (kind new_artist).',
};

const resolve = async (d: SuggestDeps, w: WantedSong): Promise<SpTrack | null> => {
  const hits = await d.search(`track:${w.title} artist:${w.artist}`).catch(() => []);
  const t =
    pickMatch(hits, w) ?? pickMatch(await d.search(`${w.title} ${w.artist}`).catch(() => []), w);
  return t ? { ...t, suggested: { kind: w.kind, why: w.why } } : null;
};

export async function suggestSongs(
  d: SuggestDeps,
  s: SorterSession,
  mode: SuggestMode,
): Promise<SuggestResult> {
  if (s.kept.length < 3)
    return {
      ok: false,
      message: 'Keep a few songs first, so there’s a taste to go on.',
      found: [],
    };
  const client = await d.client();
  const have = new Set([...s.queue, ...s.kept, ...s.skipped].map((t) => t.id));
  const haveTitles = new Set(
    [...s.queue, ...s.kept, ...s.skipped].map((t) => `${t.title}|${t.artists[0]}`.toLowerCase()),
  );
  let wanted: WantedSong[] = [];
  let note = '';
  if (client) {
    try {
      const model = d.model();
      const m = await client.messages.create({
        model,
        max_tokens: 2000,
        tools: [TOOL],
        tool_choice: { type: 'tool', name: TOOL.name },
        messages: [
          {
            role: 'user',
            content: `Someone is sorting an old Spotify playlist into a new one. This is what they kept and skipped so far:\n${tasteLine(s.kept, s.skipped)}\n\nSuggest 14 real songs that exist on Spotify and would suit their new playlist. ${HOW[mode]} Don't repeat songs from their lists, avoid artists they skipped, and vary the songs (not only the biggest hits). Use exact titles and artist names.`,
          },
        ],
      });
      d.onUsage?.(model, m.usage);
      const u = m.content.find((b) => b.type === 'tool_use' && b.name === TOOL.name);
      wanted = parseWanted(u && 'input' in u ? (u.input as { songs?: unknown })?.songs : []);
    } catch {
      note = 'Claude couldn’t be reached, so these are just more songs by artists you kept.';
    }
  } else note = 'Add your Claude key (Settings) for suggestions from new artists too.';
  if (!wanted.length && mode !== 'new') {
    // Without Claude: more by the artists kept most often.
    const count = new Map<string, number>();
    for (const t of s.kept)
      count.set(t.artists[0] as string, (count.get(t.artists[0] as string) ?? 0) + 1);
    const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const found: SpTrack[] = [];
    for (const [artist] of top) {
      const hits = await d.search(`artist:${artist}`).catch(() => []);
      for (const t of hits.filter((x) => x.artists.includes(artist) && !have.has(x.id)).slice(0, 3))
        found.push({ ...t, suggested: { kind: 'same', why: `More by ${artist}` } });
    }
    return {
      ok: found.length > 0,
      message: found.length ? note || `Found ${found.length} songs.` : note || 'Nothing new found.',
      found,
    };
  }
  const found: SpTrack[] = [];
  const queue = wanted.filter((w) => !haveTitles.has(`${w.title}|${w.artist}`.toLowerCase()));
  // A few at a time: Spotify limits how fast apps may ask.
  for (let i = 0; i < queue.length; i += 4) {
    const got = await Promise.all(queue.slice(i, i + 4).map((w) => resolve(d, w)));
    for (const t of got)
      if (t && !have.has(t.id) && !found.some((f) => f.id === t.id)) found.push(t);
  }
  return {
    ok: found.length > 0,
    message: found.length
      ? `${found.length} suggestions added to your deck.${note ? ` ${note}` : ''}`
      : note || 'Couldn’t find those songs on Spotify.',
    found,
  };
}
