// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { makePhoneRoutes } from '../../src/main/ipc/remote-api';
import type { MainContext } from '../../src/main/context';

function setup(mods?: MainContext['phoneMods']) {
  const ctx = { phoneMods: mods, audit: { add: vi.fn() } } as unknown as MainContext;
  const d = {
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
  } as never;
  return makePhoneRoutes(ctx, d);
}
const mods = (): NonNullable<MainContext['phoneMods']> => ({
  games: async () => [{ key: 'g', name: 'Game' }],
  installed: () => ({ alton: [], others: [] }),
  suggest: vi.fn(async () => ({ ok: true, message: 'm', found: [], queries: [] })),
  search: vi.fn(async () => ({ cards: [] })),
  compat: vi.fn(async () => ({ verdict: 'works' })),
  download: vi.fn(async () => ({ ok: true, message: 'started' })),
  downloads: () => [],
});

describe('phone mods routes', () => {
  it('says not ready when the PC has no mods hook', async () => {
    const r = await setup().route('GET', '/api/mods/games', {}, new URLSearchParams());
    expect(r?.status).toBe(503);
  });
  it('lists games, passes the game and wish on, and starts downloads', async () => {
    const m = mods();
    const api = setup(m);
    const q = new URLSearchParams();
    expect(((await api.route('GET', '/api/mods/games', {}, q)) as { json: unknown }).json).toEqual([
      { key: 'g', name: 'Game' },
    ]);
    await api.route('POST', '/api/mods/suggest', { game: 'g', wish: 'prettier' }, q);
    expect(m.suggest).toHaveBeenCalledWith('g', 'prettier');
    await api.route(
      'POST',
      '/api/mods/download',
      { game: 'g', source: 'modrinth', id: 'a', file: 'f', name: 'N' },
      q,
    );
    expect(m.download).toHaveBeenCalledWith('g', 'modrinth', 'a', 'f', 'N');
  });
  it('turns a failure into an error, and unknown paths are refused', async () => {
    const m = mods();
    m.compat = async () => {
      throw new Error('That game can’t be browsed there.');
    };
    const api = setup(m);
    const q = new URLSearchParams();
    const r = await api.route('POST', '/api/mods/compat', { game: 'x' }, q);
    expect(r?.status).toBe(500);
    expect((await api.route('POST', '/api/mods/install', {}, q))?.status).toBe(400);
  });
});
