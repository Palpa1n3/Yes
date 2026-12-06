// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { PhonePlan } from '@shared/phone-mods';
import {
  newlyDone,
  progressText,
  renderDownloads,
  renderInstalled,
  renderMods,
  renderPlan,
  takeOutLine,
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

  it('offers Review install only on finished downloads', () => {
    const box = document.createElement('div');
    const seen: string[] = [];
    renderDownloads(box, [dl('a', 'downloading'), dl('b', 'done')], (d) => seen.push(d.id));
    const btns = box.querySelectorAll('button');
    expect(btns).toHaveLength(1);
    (btns[0] as HTMLButtonElement).click();
    expect(seen).toEqual(['b']);
  });

  it('says what taking a mod out would do, but has no button for it', () => {
    expect(takeOutLine(3, 1)).toMatch(/3 files.*puts back 1 game file.*on the PC/);
    const box = document.createElement('div');
    renderInstalled(box, {
      alton: [{ id: '1', name: 'Mod', version: '1', game: 'G', off: false, files: 2, restores: 0 }],
      others: [],
    });
    expect(box.textContent).toContain('Taking it out moves its 2 files aside');
    expect(box.querySelector('button')).toBeNull();
  });

  const plan = (over: Partial<PhonePlan> = {}): PhonePlan => ({
    id: 'p1',
    name: 'Mod',
    game: 'Game',
    why: 'Folder',
    source: 'Nexus',
    files: 2,
    fileNames: ['a', 'b'],
    replaces: 1,
    replaceNames: ['b'],
    same: 0,
    older: 0,
    skipped: [],
    skippedCount: 0,
    missing: [],
    hints: [],
    ready: true,
    blocked: '',
    ...over,
  });

  it('shows a plan, asks before Install, and installs only after yes', async () => {
    const host = document.createElement('div');
    const post = vi.fn(async () => ({ ok: true, message: 'Installed.' }));
    const close = vi.fn();
    const confirm = vi.fn(() => false);
    renderPlan(
      host,
      plan(),
      { get: vi.fn() as never, post: post as never, toast: vi.fn(), confirm },
      close,
    );
    expect(host.textContent).toContain(
      '2 files would be added; 1 already there would be moved aside (kept)',
    );
    const install = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Install',
    ) as HTMLButtonElement;
    install.click();
    expect(post).not.toHaveBeenCalled(); // said no
    confirm.mockReturnValue(true);
    install.click();
    await vi.waitFor(() => expect(post).toHaveBeenCalledWith('/api/mods/install', { id: 'p1' }));
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
  });

  it('has no Install button when the plan can’t go ahead, and says why', () => {
    const host = document.createElement('div');
    renderPlan(
      host,
      plan({ ready: false, blocked: 'Choose the profile on the PC first.' }),
      { get: vi.fn() as never, post: vi.fn() as never, toast: vi.fn(), confirm: vi.fn() },
      vi.fn(),
    );
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Close']);
    expect(host.textContent).toContain('Choose the profile on the PC first.');
  });
});
