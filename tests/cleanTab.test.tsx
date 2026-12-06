import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CleanScan } from '@shared/clean-mods';
import { CleanTab } from '@renderer/components/tabs/CleanTab';
import { installArcMock } from './arcMock';

const scan: CleanScan = {
  ok: true,
  message: '5 files: 2 look like mods.',
  gameKey: 'gog:1',
  gameName: 'Cyberpunk 2077',
  dir: 'C:/Games/Cyberpunk 2077',
  files: [
    { path: 'archive/pc/mod/Cool.archive', size: 2048, kind: 'mod', why: 'In the mod folder' },
    { path: 'r6/scripts/m.reds', size: 10, kind: 'likely', why: 'scripts' },
    { path: 'notes.txt', size: 5, kind: 'unknown', why: 'unknown' },
    { path: 'bin/x64/Cyberpunk2077.exe', size: 99, kind: 'game', why: 'game' },
    { path: 'saves/a.dat', size: 5, kind: 'yours', why: 'saves' },
  ],
  counts: { mod: 1, likely: 1, unknown: 1, game: 1, yours: 1 },
  truncated: false,
  supported: true,
};

beforeEach(() => {
  installArcMock();
  vi.mocked(window.arc.clean.games).mockResolvedValue([
    { key: 'gog:1', name: 'Cyberpunk 2077', dir: scan.dir, supported: true },
    { key: 'steam:2', name: 'Raft', dir: 'C:/Raft', supported: false },
  ]);
  vi.mocked(window.arc.clean.scan).mockResolvedValue(scan);
});

describe('Clean Mods screen', () => {
  it('protects unknown, game and your files: they can’t be ticked', async () => {
    render(<CleanTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Scan/ }));
    await screen.findByText('archive/pc/mod/Cool.archive');
    expect(
      (screen.getByLabelText('Tick archive/pc/mod/Cool.archive') as HTMLInputElement).disabled,
    ).toBe(false);
    for (const p of ['notes.txt', 'bin/x64/Cyberpunk2077.exe', 'saves/a.dat'])
      expect((screen.getByLabelText(`Tick ${p}`) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Review the 0 ticked/ })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('needs a review, then the game’s name typed, before anything is moved', async () => {
    vi.mocked(window.arc.clean.prepare).mockResolvedValue({
      ok: true,
      message: '1 file (0.0 MB) would be moved to quarantine.',
      token: 'tok',
      gameName: 'Cyberpunk 2077',
      files: [{ path: 'archive/pc/mod/Cool.archive', size: 2048, kind: 'mod' }],
    });
    vi.mocked(window.arc.clean.quarantine).mockResolvedValue({
      ok: true,
      message: 'Moved 1 file.',
    });
    render(<CleanTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Scan/ }));
    fireEvent.click(await screen.findByLabelText('Tick archive/pc/mod/Cool.archive'));
    fireEvent.click(screen.getByRole('button', { name: /Review the 1 ticked/ }));
    await waitFor(() =>
      expect(window.arc.clean.prepare).toHaveBeenCalledWith('gog:1', [
        'archive/pc/mod/Cool.archive',
      ]),
    );
    const go = await screen.findByRole('button', { name: 'Move to quarantine' });
    expect(go).toHaveProperty('disabled', true);
    expect(window.arc.clean.quarantine).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Type the game’s name'), {
      target: { value: 'Cyberpunk' },
    });
    expect(go).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByLabelText('Type the game’s name'), {
      target: { value: 'cyberpunk 2077' },
    });
    expect(go).toHaveProperty('disabled', false);
    fireEvent.click(go);
    await waitFor(() =>
      expect(window.arc.clean.quarantine).toHaveBeenCalledWith('tok', 'cyberpunk 2077'),
    );
    expect(await screen.findByText('Moved 1 file.')).toBeTruthy();
  });

  it('lists the history and puts a batch back', async () => {
    vi.mocked(window.arc.clean.history).mockResolvedValue([
      {
        id: 'b1',
        at: 1_700_000_000_000,
        gameKey: 'gog:1',
        gameName: 'Cyberpunk 2077',
        dir: scan.dir,
        files: [{ path: 'a', size: 1 }],
      },
    ]);
    vi.mocked(window.arc.clean.restore).mockResolvedValue({
      ok: true,
      message: 'Put 1 file back.',
    });
    render(<CleanTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Put back/ }));
    await waitFor(() => expect(window.arc.clean.restore).toHaveBeenCalledWith('b1'));
    expect(await screen.findByText('Put 1 file back.')).toBeTruthy();
  });

  it('says plainly when no installed game is one it knows', async () => {
    vi.mocked(window.arc.clean.games).mockResolvedValue([
      { key: 'steam:2', name: 'Raft', dir: 'C:/Raft', supported: false },
    ]);
    render(<CleanTab />);
    expect(await screen.findByText(/won’t guess at other games’ folders/)).toBeTruthy();
  });
});
