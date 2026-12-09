import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryGame, LibraryState } from '@shared/game-library';
import { LibraryTab, gameNotes } from '@renderer/components/tabs/LibraryTab';
import { useUiStore } from '@renderer/stores/uiStore';
import { installArcMock } from './arcMock';

const game = (over: Partial<LibraryGame>): LibraryGame => ({
  store: 'steam',
  id: '1',
  key: 'steam:1',
  name: 'Raft',
  dir: 'D:\\Steam\\Raft',
  status: 'installed',
  firstSeen: 1,
  lastSeen: 1,
  ...over,
});

const state: LibraryState = {
  scannedAt: Date.UTC(2026, 11, 6, 9),
  scanning: false,
  stores: [
    { store: 'steam', present: true, ok: true, games: 1, note: '1 game.' },
    { store: 'battlenet', present: false, ok: true, games: 0, note: 'Not installed.' },
  ],
  games: [
    game({ version: 'build 2', previousVersion: 'build 1', updatedAt: Date.UTC(2026, 11, 5) }),
    game({
      store: 'rockstar',
      id: 'rdr2',
      key: 'rockstar:rdr2',
      name: 'Red Dead Redemption 2',
      modTab: 'rdr2',
    }),
    game({ store: 'manual', id: 'x', key: 'manual:x', name: 'My Game' }),
    game({ id: '2', key: 'steam:2', name: 'Old Game', status: 'uninstalled' }),
  ],
};

describe('Game library screen', () => {
  beforeEach(() => {
    installArcMock();
    vi.mocked(window.arc.library.state).mockResolvedValue(state);
    act(() => useUiStore.setState({ tab: 'library' }));
  });

  it('lists games and what each store found', async () => {
    render(<LibraryTab />);
    expect(await screen.findByText('Red Dead Redemption 2')).toBeTruthy();
    expect(screen.getByText('Not installed.')).toBeTruthy();
    expect(screen.getByText(/Updated .* \(was build 1\)/)).toBeTruthy();
    expect(screen.getByText(/^Uninstalled/)).toBeTruthy();
    expect(screen.getByText(/3 installed games/)).toBeTruthy();
  });

  it('goes to a game’s mods, filters, and only offers Remove where it’s allowed', async () => {
    render(<LibraryTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mods for Red Dead Redemption 2' }));
    expect(useUiStore.getState().tab).toBe('rdr2');
    expect(screen.queryByRole('button', { name: 'Remove Raft from the list' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove My Game from the list' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove Old Game from the list' })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Filter games' }), {
      target: { value: 'rockstar' },
    });
    expect(screen.queryByText('Raft')).toBeNull();
    expect(screen.getByText('Red Dead Redemption 2')).toBeTruthy();
  });

  it('looks again and adds a game by hand through main', async () => {
    render(<LibraryTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Look again/ }));
    expect(window.arc.library.refresh).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Add a game by hand/ }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(window.arc.library.add).toHaveBeenCalled();
  });

  it('scans on first visit when it has never looked', async () => {
    vi.mocked(window.arc.library.state).mockResolvedValue({ ...state, scannedAt: 0, games: [] });
    render(<LibraryTab />);
    await screen.findByText(/No games found|Looking/);
    expect(window.arc.library.refresh).toHaveBeenCalled();
  });

  it('says plainly when a game moved or is protected by Xbox', () => {
    expect(gameNotes(game({ movedFrom: ['C:\\Old'] }))).toEqual(['Moved from C:\\Old']);
    expect(gameNotes(game({ locked: true }))).toEqual([
      'Protected by Xbox: most mods can’t be added',
    ]);
    expect(gameNotes(game({ status: 'missing' }))).toEqual(['Its folder isn’t there any more']);
  });
});
