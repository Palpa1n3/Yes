// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  newlyDone,
  progressText,
  renderDownloads,
  renderInstalled,
  renderMods,
} from '../phone/src/mods';

const dl = (id: string, state: string) => ({
  id,
  name: id,
  file: 'f',
  game: 'G',
  state,
  got: 50,
  total: 200,
  message: '',
});

describe('phone mods card', () => {
  it('shows progress as a percent, and the message otherwise', () => {
    expect(progressText(dl('a', 'downloading'))).toBe('25%');
    expect(progressText({ got: 0, total: 0, state: 'failed', message: 'No network' })).toBe(
      'No network',
    );
  });
  it('notices downloads that finished since last time, once', () => {
    const before = new Map([
      ['a', 'downloading'],
      ['b', 'done'],
    ]);
    expect(
      newlyDone(before, [dl('a', 'done'), dl('b', 'done'), dl('c', 'done')]).map((d) => d.id),
    ).toEqual(['a']);
  });
  it('lists installed mods with update notes and off marks', () => {
    const box = document.createElement('div');
    renderInstalled(box, {
      alton: [
        { id: '1', name: 'Sodium', version: '0.5', game: 'Minecraft', off: true, newer: '0.6' },
      ],
      others: [{ name: 'CET', version: '1.0', game: 'Cyberpunk 2077' }],
    });
    expect(box.textContent).toContain('Sodium 0.5');
    expect(box.textContent).toContain('off · update: 0.6');
    expect(box.textContent).toContain('CET 1.0');
    renderInstalled(box, { alton: [], others: [] });
    expect(box.textContent).toContain('No mods installed yet');
  });
  it('lists downloads', () => {
    const box = document.createElement('div');
    renderDownloads(box, [dl('Iris', 'downloading')]);
    expect(box.textContent).toContain('Iris25%');
  });
  it('suggests, checks and offers a download only when a file fits', async () => {
    const box = document.createElement('div');
    const post = vi.fn(async (path: string) =>
      path.endsWith('suggest')
        ? {
            message: 'Two ideas',
            found: [
              {
                card: {
                  source: 'modrinth',
                  id: 'm1',
                  name: 'Iris',
                  summary: '',
                  author: '',
                  url: 'u',
                },
                reason: 'Shaders',
              },
            ],
          }
        : {
            verdict: 'works',
            headline: 'Works',
            sure: 'verified',
            findings: [],
            file: { id: 'f1', name: 'x.jar' },
          },
    );
    renderMods(
      box,
      [{ key: 'g', name: 'Minecraft' }],
      { game: 'g' },
      { get: vi.fn() as never, post: post as never, toast: vi.fn() },
      vi.fn(),
    );
    (box.querySelector('button.acc') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(box.textContent).toContain('Iris'));
    expect(post).toHaveBeenCalledWith('/api/mods/suggest', { game: 'g', wish: '' });
    [...box.querySelectorAll('button')].find((b) => b.textContent === 'Will it work?')!.click();
    await vi.waitFor(() => expect(box.textContent).toContain('Download to the PC'));
    expect(box.textContent).toContain('press Install on the PC');
  });
});
