// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { openSorter, type SorterDeps } from '../phone/src/sorter';
import type { PhoneSorter } from '@shared/phone-sorter';

const song = {
  id: 'abcdefghij1',
  uri: 'spotify:track:abcdefghij1',
  title: 'Song One',
  artists: ['Band'],
  album: 'A',
  ms: 1000,
};
const view = (o: Partial<NonNullable<PhoneSorter['deck']>> = {}): PhoneSorter => ({
  connected: true,
  deck: {
    from: 'Old list',
    newName: 'Old list (sorted)',
    kept: 1,
    skipped: 0,
    left: 2,
    canUndo: true,
    top: song,
    lastKept: [],
    ...o,
  },
});
const tick = () => new Promise((r) => setTimeout(r, 0));
const button = (box: HTMLElement, text: string) =>
  [...box.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text))!;

describe('the playlist sorter on the phone', () => {
  const setup = (confirm = true) => {
    const box = document.createElement('div');
    const post = vi.fn(async (path: string) =>
      path === '/api/sorter/create'
        ? { message: 'Made it.', url: 'https://open.spotify.com/playlist/x' }
        : view({ kept: 2 }),
    );
    const d = {
      get: vi.fn(async () => view()),
      post,
      toast: vi.fn(),
      confirm: vi.fn(() => confirm),
    } as unknown as SorterDeps;
    return { box, d, post };
  };

  it('shows the song and sends which one was kept', async () => {
    const { box, d, post } = setup();
    await openSorter(box, d);
    expect(box.textContent).toContain('Song One');
    button(box, '✓ Keep').click();
    await tick();
    expect(post).toHaveBeenCalledWith('/api/sorter/decide', { id: song.id, keep: true });
    expect(box.textContent).toContain('2 kept');
  });

  it('makes a playlist only after a yes', async () => {
    const no = setup(false);
    await openSorter(no.box, no.d);
    button(no.box, 'Make').click();
    await tick();
    expect(no.post).not.toHaveBeenCalled();
    const yes = setup(true);
    await openSorter(yes.box, yes.d);
    button(yes.box, 'Make').click();
    await tick();
    expect(yes.post).toHaveBeenCalledWith('/api/sorter/create', { confirm: true });
    expect(yes.box.textContent).toContain('Made it.');
  });
});
