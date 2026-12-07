import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstalledView } from '@shared/mod-install';
import { InstalledTab } from '@renderer/components/tabs/InstalledTab';
import { useUiStore } from '@renderer/stores/uiStore';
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

  it('checks every game on one press and shows what it finds', async () => {
    vi.mocked(window.arc.installed.checkup).mockResolvedValue([
      {
        game: 'Sons of the Forest',
        checked: 'RedLoader and what each mod needs',
        tab: 'sotf',
        issues: [{ level: 'problem', text: 'RedLoader isn’t installed.' }],
      },
    ]);
    render(<InstalledTab />);
    fireEvent.click(await screen.findByText('Check now'));
    expect(await screen.findByText('1 game checked: 1 problem, 0 things to watch.')).toBeTruthy();
    expect(screen.getByLabelText('Fix Sons of the Forest')).toBeTruthy();
  });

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

  it('lists Cyberpunk mods with update, switch off and switch on', async () => {
    vi.mocked(window.arc.installed.view).mockResolvedValue({
      alton: [],
      rdr2: [],
      cyberpunk: [
        { folder: 'f1', name: 'Better HUD', version: '1.0', modId: 11, off: false, latest: '1.2' },
        { folder: 'f2', name: 'Quiet Rain', version: '2.0', modId: 12, off: true },
      ],
    });
    vi.mocked(window.arc.mods.remove).mockResolvedValue({ ok: true, message: 'moved' });
    vi.mocked(window.arc.mods.restore).mockResolvedValue({ ok: true, message: 'back' });
    vi.mocked(window.arc.mods.update).mockResolvedValue({ ok: true, message: 'updating' });
    render(<InstalledTab />);
    expect(await screen.findByText('Better HUD')).toBeTruthy();
    expect(screen.getByText('Newer: 1.2')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Update Better HUD'));
    await waitFor(() => expect(window.arc.mods.update).toHaveBeenCalledWith(11));
    fireEvent.click(await screen.findByLabelText('Switch off Better HUD'));
    await waitFor(() => expect(window.arc.mods.remove).toHaveBeenCalledWith(['f1']));
    fireEvent.click(await screen.findByLabelText('Switch on Quiet Rain'));
    await waitFor(() => expect(window.arc.mods.restore).toHaveBeenCalledWith(['f2']));
    expect(screen.queryByLabelText('Update Quiet Rain')).toBeNull();

    fireEvent.change(screen.getByLabelText('Find a mod'), { target: { value: 'rain' } });
    expect(screen.queryByText('Better HUD')).toBeNull();
    expect(screen.getByText('Quiet Rain')).toBeTruthy();
  });

  it('lists a Minecraft profile and switches a mod off', async () => {
    const mod = (file: string, name: string, enabled = true) => ({
      file,
      enabled,
      id: name.toLowerCase(),
      name,
      version: '1.0',
      depends: {},
      breaks: {},
      provides: [],
      library: false,
    });
    vi.mocked(window.arc.minecraft.profiles).mockResolvedValue([
      {
        id: 'p1',
        name: 'Survival',
        launcher: 'Lunar Client',
        gameVersion: '1.21.1',
        loader: 'fabric',
        modsDir: 'x',
        mods: 2,
        current: true,
      },
    ]);
    const report = {
      profile: null,
      mods: [mod('sodium.jar', 'Sodium'), { ...mod('lib.jar', 'Lib'), library: true }],
      problems: [],
      log: [],
      crash: null,
      updates: [],
      error: '',
    };
    vi.mocked(window.arc.minecraft.scan).mockResolvedValue(report);
    vi.mocked(window.arc.minecraft.checkUpdates).mockResolvedValue({
      ...report,
      updates: [
        {
          file: 'sodium.jar',
          modId: 's',
          name: 'Sodium',
          from: '1.0',
          to: '1.1',
          url: '',
          filename: '',
          sha1: '',
        },
      ],
    });
    render(<InstalledTab />);
    expect(await screen.findByText('Sodium')).toBeTruthy();
    expect(screen.queryByText('Lib')).toBeNull();
    fireEvent.click(screen.getByLabelText('Switch off Sodium'));
    await waitFor(() =>
      expect(window.arc.minecraft.setEnabled).toHaveBeenCalledWith('p1', 'sodium.jar', false),
    );
    fireEvent.click(screen.getAllByText('Check for updates').at(-1)!);
    fireEvent.click(await screen.findByLabelText('Update Sodium'));
    await waitFor(() =>
      expect(window.arc.minecraft.update).toHaveBeenCalledWith('p1', 'sodium.jar'),
    );
  });

  it('suggests mods for a game from the Installed mods screen', async () => {
    vi.mocked(window.arc.browse.games).mockResolvedValue([
      {
        key: 'steam:1',
        name: 'Raft',
        sources: [{ source: 'nexus', ref: 'raft:1', searchable: true }],
      },
    ]);
    vi.mocked(window.arc.browse.find).mockResolvedValue({
      ok: true,
      message: '1 suggestion to go with your 2 mods.',
      queries: ['x'],
      found: [
        {
          card: {
            source: 'nexus',
            id: '7',
            name: 'Better Raft',
            summary: '',
            author: '',
            url: 'https://www.nexusmods.com/raft/mods/7',
          },
          reason: 'Pairs with your mods.',
        },
      ],
    });
    render(<InstalledTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest for me' }));
    await waitFor(() => expect(window.arc.browse.find).toHaveBeenCalledWith('steam:1', ''));
    fireEvent.click(await screen.findByText('Better Raft'));
    // It opens in Browse mods (where Download is), not the website.
    expect(useUiStore.getState().tab).toBe('browse');
    expect(useUiStore.getState().openMod).toMatchObject({ gameKey: 'steam:1', card: { id: '7' } });
  });
});
