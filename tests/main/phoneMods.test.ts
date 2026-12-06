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
  plan: vi.fn(async () => ({ id: 'p1' }) as never),
  install: vi.fn(async () => ({ ok: true, message: 'Installed.' })),
  cancelPlan: vi.fn(),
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
  it('reviews, installs and closes a plan from the phone', async () => {
    const m = mods();
    const api = setup(m);
    const q = new URLSearchParams();
    await api.route('POST', '/api/mods/plan', { id: 'dl1' }, q);
    expect(m.plan).toHaveBeenCalledWith('dl1');
    await api.route('POST', '/api/mods/install', { id: 'p1' }, q);
    expect(m.install).toHaveBeenCalledWith('p1');
    await api.route('POST', '/api/mods/cancel', { id: 'p1' }, q);
    expect(m.cancelPlan).toHaveBeenCalledWith('p1');
    // Taking a mod out is not on the phone at all.
    expect((await api.route('POST', '/api/mods/takeout', { id: 'x' }, q))?.status).toBe(400);
    expect((await api.route('POST', '/api/mods/remove', { id: 'x' }, q))?.status).toBe(400);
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
    expect((await api.route('POST', '/api/mods/frobnicate', {}, q))?.status).toBe(400);
  });
});
