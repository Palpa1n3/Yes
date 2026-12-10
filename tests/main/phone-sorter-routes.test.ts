import { describe, expect, it, vi } from 'vitest';
import { newSession, type SorterSession } from '@shared/playlist-sorter';
import { makePhoneRoutes } from '../../src/main/ipc/remote-api';
import type { MainContext } from '../../src/main/context';

const track = (n: number) => ({
  id: `trackid00${n}x`,
  uri: `spotify:track:trackid00${n}x`,
  title: `Song ${n}`,
  artists: ['Band'],
  album: '',
  ms: 1000,
});

function setup() {
  let deck: SorterSession | null = newSession(
    { id: 'mix', name: 'Old' },
    [track(1), track(2), track(3)],
    'New',
  );
  const create = vi.fn(async () => ({ ok: true, message: 'Made.', url: 'u' }));
  const sorter = {
    status: async () => ({ connected: true }),
    read: () => deck,
    write: (s: SorterSession) => (deck = s),
    discard: () => (deck = null),
    create,
  };
  const api = makePhoneRoutes({ sorter } as unknown as MainContext, {} as never);
  const post = (path: string, body: Record<string, unknown> = {}) =>
    api.route('POST', `/api/sorter/${path}`, body, new URLSearchParams());
  return { post, create, deck: () => deck };
}

describe('the sorter’s phone routes', () => {
  it('decides only the song the phone was looking at, and can take it back', async () => {
    const { post, deck } = setup();
    await post('decide', { id: track(1).id, keep: true });
    await post('decide', { id: track(1).id, keep: true }); // a double tap
    expect(deck()?.kept).toHaveLength(1);
    expect(deck()?.queue).toHaveLength(2);
    await post('undo');
    expect(deck()?.queue).toHaveLength(3);
  });

  it('makes a playlist only when the phone says it was confirmed', async () => {
    const { post, create } = setup();
    expect(await post('create')).toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
    await post('create', { confirm: true });
    expect(create).toHaveBeenCalledOnce();
  });
});
