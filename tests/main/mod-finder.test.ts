import { describe, expect, it, vi } from 'vitest';
import { applyPicks, cleanQueries, mergeHits, plainPicks } from '@shared/mod-finder';
import type { ModCard } from '@shared/mod-sources';
import { findMods } from '../../src/main/services/mod-finder';

const card = (id: string, over: Partial<ModCard> = {}): ModCard => ({
  source: 'modrinth',
  id,
  name: `Mod ${id}`,
  summary: `Summary ${id}`,
  author: 'a',
  url: `https://modrinth.com/mod/${id}`,
  ...over,
});

describe('mod finder (pure parts)', () => {
  it('cleans search words: short, plain, no repeats, falls back to the wish', () => {
    expect(
      cleanQueries(['Realistic graphics!', 'realistic graphics', '  ', 5, 'a', 'sounds <b>'], 'x'),
    ).toEqual(['Realistic graphics', 'sounds b']);
    expect(cleanQueries('nope', '  make it   realistic ')).toEqual(['realistic']);
    expect(cleanQueries([], 'make the game look more realistic with better shaders')).toEqual([
      'realistic shaders',
      'realistic',
      'shaders',
    ]);
    expect(
      cleanQueries(
        Array.from({ length: 9 }, (_, i) => `word${i}`),
        'x',
      ),
    ).toHaveLength(5);
  });

  it('merges searches: once each, most-found first, then most downloaded, skipping installed', () => {
    const hits = mergeHits([
      [card('a', { downloads: 5 }), card('b', { downloads: 50 }), card('own', { installed: true })],
      [card('a', { downloads: 5 }), card('c', { downloads: 500 })],
    ]);
    expect(hits.map((h) => [h.card.id, h.hits])).toEqual([
      ['a', 2],
      ['c', 1],
      ['b', 1],
    ]);
  });

  it('takes only real, unrepeated picks from Claude and trims the text', () => {
    const hits = mergeHits([[card('a'), card('b')]]);
    const out = applyPicks(hits, [
      { n: 1, reason: '  Fits  well ', caution: 'May repeat X' },
      { n: 1, reason: 'again' },
      { n: 99, reason: 'invented' },
      { n: 0 },
      'junk',
    ]);
    expect(out.map((f) => [f.card.id, f.reason, f.caution])).toEqual([
      ['b', 'Fits well', 'May repeat X'],
      ['a', 'Matches what you asked for.', undefined],
    ]);
    expect(plainPicks(hits)[0]?.reason).toMatch(/Found by/);
  });
});

const game = {
  name: 'Skyrim',
  sources: [{ source: 'nexus' as const, ref: 'skyrim:1', searchable: true }],
};
const tool = (name: string, input: unknown) => ({
  content: [{ type: 'tool_use', name, input }],
  usage: { input_tokens: 1, output_tokens: 1 },
});

describe('findMods', () => {
  it('reads the wish, searches each query, and returns Claude’s picks', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(tool('search_words', { queries: ['realistic', 'weather'] }))
      .mockResolvedValueOnce(
        tool('best_mods', { picks: [{ n: 0, reason: 'Adds weather.', caution: '' }] }),
      );
    const search = vi.fn(async (_s: unknown, q: string) => ({
      cards: [card(q), card('shared', { downloads: 9 })],
      total: 2,
    }));
    const r = await findMods(
      { client: async () => ({ messages: { create } }) as never, model: () => 'm', search },
      game,
      'make it more realistic',
      ['SkyUI'],
    );
    expect(search).toHaveBeenCalledTimes(2);
    expect(r.ok).toBe(true);
    expect(r.queries).toEqual(['realistic', 'weather']);
    expect(r.found).toHaveLength(1);
    expect(r.found[0]?.card.id).toBe('shared'); // found by both searches, so listed first
    expect(r.found[0]?.caution).toBeUndefined();
    // The installed mods were given to Claude.
    expect(JSON.stringify(create.mock.calls[0])).toContain('SkyUI');
  });

  it('still works without Claude: their own words, ranked by how often found', async () => {
    const search = vi.fn(async () => ({ cards: [card('a', { downloads: 1 })], total: 1 }));
    const r = await findMods(
      { client: async () => null, model: () => 'm', search },
      game,
      'better combat',
      [],
    );
    expect(r.ok).toBe(true);
    expect(r.queries).toEqual(['combat']);
    expect(r.message).toMatch(/aren’t ranked/);
  });

  it('says so when the sites fail or the wish is empty', async () => {
    const bad = await findMods(
      {
        client: async () => null,
        model: () => 'm',
        search: async () => {
          throw new Error('Nexus is down');
        },
      },
      game,
      'better combat',
      [],
    );
    expect(bad.ok).toBe(false);
    expect(bad.message).toMatch(/Nexus is down/);
    const empty = await findMods(
      { client: async () => null, model: () => 'm', search: vi.fn() },
      game,
      'a',
      [],
    );
    expect(empty.ok).toBe(false);
  });
});

describe('recommendations (no wish)', () => {
  it('builds on the mods you have, and says so', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(tool('search_words', { queries: ['inventory', 'perks'] }))
      .mockResolvedValueOnce(tool('best_mods', { picks: [{ n: 0, reason: 'Pairs with SkyUI.' }] }));
    const search = vi.fn(async () => ({ cards: [card('a')], total: 1 }));
    const r = await findMods(
      { client: async () => ({ messages: { create } }) as never, model: () => 'm', search },
      game,
      '',
      ['SkyUI', 'SKSE'],
    );
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/1 suggestion to go with your 2 mods/);
    expect(JSON.stringify(create.mock.calls[0])).toContain('recommendations');
  });

  it('with no mods yet, suggests good ones to start with (popular plus Claude’s searches)', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce(tool('search_words', { queries: ['essentials'] }))
      .mockResolvedValueOnce(tool('best_mods', { picks: [{ n: 0, reason: 'A must-have.' }] }));
    const search = vi.fn(async (_s: unknown, q: string) => ({
      cards: [card(q || 'popular')],
      total: 1,
    }));
    const r = await findMods(
      { client: async () => ({ messages: { create } }) as never, model: () => 'm', search },
      game,
      '',
      [],
    );
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/to start with/);
    expect(search.mock.calls.map((c) => c[1])).toEqual(['essentials', '']);
    expect(JSON.stringify(create.mock.calls[0])).toContain('no mods yet');
  });

  it('without Claude, suggestions are the most popular mods, and mods you have are left out', async () => {
    const asked: string[] = [];
    const search = vi.fn(async (_s: unknown, q: string) => {
      asked.push(q);
      return {
        cards: [card('own', { name: 'SkyUI' }), card('top', { name: 'Top Mod', downloads: 9 })],
        total: 2,
      };
    });
    const none = await findMods({ client: async () => null, model: () => 'm', search }, game, '', [
      'SkyUI',
    ]);
    expect(none.ok).toBe(true);
    expect(asked).toEqual(['']);
    expect(none.found.map((f) => f.card.name)).toEqual(['Top Mod']);
    expect(none.message).toMatch(/most popular/);
    const search2 = vi.fn(async () => ({
      cards: [card('own', { name: 'SkyUI' }), card('new', { name: 'Something Else' })],
      total: 2,
    }));
    const r = await findMods(
      { client: async () => null, model: () => 'm', search: search2 },
      game,
      'better menus',
      ['SkyUI'],
    );
    expect(r.found.map((f) => f.card.name)).toEqual(['Something Else']);
  });
});
