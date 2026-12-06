// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { cleanQuery, firstLine, forPhone, MAX_HITS, search, textHit } from '@shared/search';
import type { NotesState } from '@shared/notes';
import type { ChatMeta } from '@shared/chats';
import { SearchIndex } from '../../src/main/services/search-index';
import {
  chatsSource,
  gamesSource,
  modsSource,
  notesSource,
  workSource,
} from '../../src/main/ipc/search';
import { makePhoneRoutes } from '../../src/main/ipc/remote-api';
import type { MainContext } from '../../src/main/context';

const notes: NotesState = {
  lists: [
    {
      id: 'l1',
      name: 'Shopping',
      items: [
        { id: 'i1', text: 'Oat milk', done: false, createdAt: 1 },
        { id: 'i2', text: 'Bin bags', done: true, createdAt: 1 },
      ],
    },
  ],
  notes: [{ id: 'n1', text: 'Boiler code\nThe service code is 4417 for the boiler', createdAt: 1 }],
  memories: [{ id: 'm1', text: 'Likes oat milk in coffee', createdAt: 1 }],
  goals: [
    {
      id: 'g1',
      title: 'Run 5k',
      progress: 40,
      createdAt: 1,
      updatedAt: 1,
      log: [{ at: 1, text: 'parkrun Saturday' }],
    },
  ],
};

describe('the shared scorer', () => {
  it('needs every word, and ranks label matches above body matches', () => {
    const e = [
      textHit('note', 'a', 'Something else\nmentions milk later', 'Note', { tab: 'notes' }),
      textHit('item', 'b', 'Oat milk', 'Shopping', { tab: 'notes' }),
    ];
    expect(search('milk', e).map((x) => x.id)).toEqual(['item:b', 'note:a']);
    expect(search('milk bread', e)).toEqual([]);
  });

  it('cuts long text to one line and cleans queries', () => {
    expect(firstLine('\n  hello   there\nsecond')).toBe('hello there');
    expect(firstLine('x'.repeat(200)).length).toBe(80);
    expect(cleanQuery('  a   b ')).toBe('a b');
    expect(cleanQuery(42)).toBe('');
    expect(cleanQuery('y'.repeat(500)).length).toBe(200);
  });
});

describe('the search index', () => {
  it('finds notes, list items, goals (with their log) and memories', async () => {
    const ix = new SearchIndex();
    ix.add(
      'notes',
      notesSource(() => notes),
    );
    expect((await ix.query('milk')).map((h) => h.id)).toEqual(['item:l1/i1', 'memory:m1']);
    const [boiler] = await ix.query('4417');
    expect(boiler).toMatchObject({ kind: 'note', label: 'Boiler code', open: { tab: 'notes' } });
    expect((await ix.query('parkrun'))[0]?.label).toBe('Run 5k');
    expect((await ix.query('shopping'))[0]).toMatchObject({ kind: 'list', open: { ref: 'l1' } });
    expect(await ix.query('   ')).toEqual([]);
  });

  it('searches chat titles only, and work with its results', async () => {
    const ix = new SearchIndex();
    const chats: ChatMeta[] = [
      {
        id: 'c1',
        title: 'Fixing the boiler',
        createdAt: 1,
        updatedAt: 1,
        pinned: false,
        research: false,
      },
    ];
    const list = vi.fn(() => chats);
    ix.add('chats', chatsSource(list));
    ix.add(
      'work',
      workSource(() => ({
        tasks: [
          {
            id: 't1',
            kind: 'research',
            goal: 'Compare kettles',
            status: 'done',
            createdAt: 1,
            updatedAt: 1,
            steps: 0,
            costUsd: 0,
            result: 'The Breville is quietest',
          },
        ],
        projects: [],
        maxRunning: 3,
        budgetPct: 0,
      })),
    );
    expect((await ix.query('boiler'))[0]).toMatchObject({
      kind: 'chat',
      open: { tab: 'chat', ref: 'c1' },
    });
    expect((await ix.query('breville'))[0]).toMatchObject({
      kind: 'task',
      label: 'Compare kettles',
      open: { tab: 'agents' },
    });
    ix.add(
      'none',
      workSource(() => null),
    );
    expect(await ix.query('nothing here')).toEqual([]);
  });

  it('reuses slow sources for a minute, and survives one failing', async () => {
    let t = 0;
    const ix = new SearchIndex(() => t);
    const scan = vi.fn(async () => [
      { id: 'x', name: 'Better Horses', about: 'Horses are better' },
    ]);
    ix.add('rdr2', modsSource('Red Dead Redemption 2', 'rdr2', scan));
    ix.add(
      'broken',
      modsSource('Broken', 'mods', async () => Promise.reject(new Error('no'))),
    );
    ix.add(
      'games',
      gamesSource(async () => [{ id: '1174180', name: 'Red Dead Redemption 2', store: 'steam' }]),
    );
    const hits = await ix.query('red dead');
    expect(hits.map((h) => h.kind).sort()).toEqual(['game', 'mod']);
    expect(hits.find((h) => h.kind === 'game')?.open.tab).toBe('rdr2');
    await ix.query('horses');
    await ix.query('better');
    expect(scan).toHaveBeenCalledTimes(1);
    t = 61_000;
    await ix.query('horses');
    expect(scan).toHaveBeenCalledTimes(2);
  });

  it('caps results and filters by kind', async () => {
    const ix = new SearchIndex();
    ix.add(
      'many',
      modsSource('Skyrim', 'skyrim', async () =>
        Array.from({ length: 80 }, (_, i) => ({ id: String(i), name: `Armour pack ${i}` })),
      ),
    );
    expect(await ix.query('armour', { limit: 500 })).toHaveLength(MAX_HITS);
    expect(await ix.query('armour', { kinds: new Set(['note']) })).toEqual([]);
  });
});

describe('search from the phone', () => {
  function routes(ctx: Partial<MainContext>) {
    const api = makePhoneRoutes(
      ctx as MainContext,
      {
        chats: {} as never,
        notes: {} as never,
        routines: () => [],
        execute: vi.fn(),
        live: async () => null,
        screens: () => [],
        projectStatus: () => ({ ready: false, dir: '' }),
        projectUpdate: vi.fn(),
        input: vi.fn(),
        screenshot: async () => null,
        macs: () => [],
        sleep: vi.fn(),
      } as never,
    );
    return (q: string) =>
      api.route('GET', '/api/search', {}, new URLSearchParams({ q })) as Promise<{
        status?: number;
        json?: { hits?: Array<Record<string, unknown>>; error?: string };
      } | null>;
  }

  it('gives short results with no keywords or paths, and refuses an empty search', async () => {
    const search = new SearchIndex();
    search.add(
      'notes',
      notesSource(() => notes),
    );
    const get = routes({ search });
    const r = await get('milk');
    expect(r?.json?.hits?.map((h) => h.id)).toEqual(['item:l1/i1', 'memory:m1']);
    for (const h of r?.json?.hits ?? []) expect(h).not.toHaveProperty('keywords');
    expect((await get('  '))?.status).toBe(400);
  });

  it('forPhone keeps only the label, hint and where it opens', () => {
    const h = textHit('mod', 'x', 'Name', 'h'.repeat(300), { tab: 'sotf' }, 'C:\\Games\\secret');
    expect(forPhone(h)).toEqual({
      id: 'mod:x',
      kind: 'mod',
      label: 'Name',
      hint: 'h'.repeat(120),
      open: { tab: 'sotf' },
    });
  });

  it('answers with nothing when the index isn’t ready', async () => {
    expect((await routes({})('milk'))?.json).toEqual({ hits: [] });
  });
});
