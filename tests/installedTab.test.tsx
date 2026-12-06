import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstalledView } from '@shared/mod-install';
import { InstalledTab } from '@renderer/components/tabs/InstalledTab';
import { installArcMock } from './arcMock';

const rec = {
  id: 'r1',
  gameKey: 'steam:1',
  gameName: 'Raft',
  route: 'folder' as const,
  name: 'AutoFish',
  source: 'Downloaded by Alton',
  modSource: 'nexus',
  modId: '136',
  fileId: '296',
  version: '1.0.0',
  at: Date.UTC(2026, 11, 5),
  root: 'D:/Raft',
  files: [{ path: 'BepInEx/plugins/AutoFish.dll', sha256: 'a'.repeat(64) }],
  replaced: [],
};

describe('Installed mods screen', () => {
  beforeEach(() => installArcMock());

  it('says so when nothing is installed yet', async () => {
    render(<InstalledTab />);
    expect(await screen.findByText(/Nothing yet/)).toBeTruthy();
    expect(screen.queryByText('Check for updates')).toBeNull();
  });

  it('lists mods, checks for updates and only takes out after a second press', async () => {
    const view: InstalledView = {
      alton: [rec],
      rdr2: [{ name: 'Lenny Trainer', at: 0, files: 4 }],
    };
    vi.mocked(window.arc.installed.view).mockResolvedValue(view);
    vi.mocked(window.arc.installed.checkUpdates).mockResolvedValue({
      ...view,
      alton: [{ ...rec, update: { fileId: '300', version: '2.0.0', name: 'AutoFish 2' } }],
    });
    render(<InstalledTab />);
    expect(await screen.findByText('AutoFish')).toBeTruthy();
    expect(screen.getByText('Lenny Trainer')).toBeTruthy();

    fireEvent.click(screen.getByText('Check for updates'));
    expect(await screen.findByText('1 mod has a newer file.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Update AutoFish'));
    await waitFor(() => expect(window.arc.installed.update).toHaveBeenCalledWith('r1'));

    fireEvent.click(screen.getByLabelText('Switch off AutoFish'));
    await waitFor(() => expect(window.arc.installed.switchOff).toHaveBeenCalledWith('r1'));

    fireEvent.click(screen.getByLabelText('Take out AutoFish'));
    expect(window.arc.installed.takeOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Yes, take it out'));
    await waitFor(() => expect(window.arc.installed.takeOut).toHaveBeenCalledWith('r1'));

    fireEvent.click(screen.getByLabelText('Take out Lenny Trainer'));
    fireEvent.click(screen.getByText('Yes, take it out'));
    await waitFor(() =>
      expect(window.arc.installed.rdr2Remove).toHaveBeenCalledWith('Lenny Trainer'),
    );
  });

  it('offers Switch on for a mod that is off', async () => {
    vi.mocked(window.arc.installed.view).mockResolvedValue({
      alton: [{ ...rec, off: { at: 1, dir: 'x' } }],
      rdr2: [],
    });
    render(<InstalledTab />);
    expect(await screen.findByText('switched off')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Switch on AutoFish'));
    await waitFor(() => expect(window.arc.installed.switchOn).toHaveBeenCalledWith('r1'));
  });
});
