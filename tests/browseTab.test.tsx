import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowseGame, ModDetails } from '@shared/mod-sources';
import type { ModDownload } from '@shared/mod-downloads';
import type { ModInstallPlan } from '@shared/mod-install';
import { BrowseTab, count } from '@renderer/components/tabs/BrowseTab';
import { installArcMock } from './arcMock';

const games: BrowseGame[] = [
  {
    key: 'steam:648800',
    name: 'Raft',
    sources: [{ source: 'nexus', ref: 'raft:3240', searchable: true }],
  },
  {
    key: 'steam:431960',
    name: 'Wallpaper Engine',
    sources: [{ source: 'workshop', ref: '431960', searchable: false }],
  },
];

const details: ModDetails = {
  source: 'nexus',
  id: '7',
  name: 'Better Raft',
  summary: 'Nice',
  author: 'Ann',
  url: 'https://www.nexusmods.com/raft/mods/7',
  description: 'Line one\nLine two <script>',
  files: [
    { id: '1', name: 'Main file', version: '2', kind: 'main', sizeMB: 1.5 },
    { id: '2', name: 'Ancient', version: '1', kind: 'old' },
  ],
  requires: [{ name: 'Raft Mod Loader', url: 'https://www.nexusmods.com/raft/mods/1' }],
  images: [],
  tags: ['Gameplay'],
};

describe('Browse mods screen', () => {
  beforeEach(() => {
    installArcMock();
    vi.mocked(window.arc.browse.games).mockResolvedValue(games);
    vi.mocked(window.arc.browse.search).mockResolvedValue({
      total: 41,
      cards: [
        {
          source: 'nexus',
          id: '7',
          name: 'Better Raft',
          summary: 'Nice',
          author: 'Ann',
          downloads: 1200,
          likes: 30,
          url: details.url,
        },
      ],
    });
    vi.mocked(window.arc.browse.details).mockResolvedValue(details);
  });

  it('searches the first game’s site and shows a mod’s details as plain text', async () => {
    render(<BrowseTab />);
    expect(await screen.findByText('Better Raft')).toBeTruthy();
    expect(window.arc.browse.search).toHaveBeenCalledWith(
      'steam:648800',
      'nexus',
      '',
      'popular',
      0,
    );
    expect(screen.getByText('41 mods')).toBeTruthy();
    expect(screen.getByText('1.2k')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search mods'), { target: { value: 'better' } });
    fireEvent.click(screen.getByRole('button', { name: /Search/ }));
    await waitFor(() =>
      expect(window.arc.browse.search).toHaveBeenLastCalledWith(
        'steam:648800',
        'nexus',
        'better',
        'popular',
        0,
      ),
    );

    fireEvent.click(await screen.findByRole('button', { name: /Better Raft/ }));
    expect(await screen.findByText(/Line one\s+Line two <script>/)).toBeTruthy();
    expect(screen.getByText('Main file')).toBeTruthy();
    expect(screen.queryByText('Ancient')).toBeNull(); // old files aren't listed
    fireEvent.click(screen.getByRole('button', { name: /Raft Mod Loader/ }));
    expect(window.arc.browse.open).toHaveBeenCalledWith('https://www.nexusmods.com/raft/mods/1');
    fireEvent.click(screen.getByRole('button', { name: /Open on Nexus Mods/ }));
    expect(window.arc.browse.open).toHaveBeenLastCalledWith(details.url);
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(await screen.findByText('41 mods')).toBeTruthy();
  });

  it('switches game, and the Workshop points to Steam for searching', async () => {
    vi.mocked(window.arc.browse.search)
      .mockResolvedValueOnce({ cards: [], total: 0 })
      .mockResolvedValueOnce({
        cards: [],
        total: 0,
        note: 'These are the Workshop items Steam has installed.',
        openUrl: 'https://steamcommunity.com/workshop/browse/?appid=431960',
      });
    render(<BrowseTab />);
    fireEvent.change(await screen.findByLabelText('Game'), { target: { value: 'steam:431960' } });
    fireEvent.click(await screen.findByRole('button', { name: /Search the Workshop in Steam/ }));
    expect(window.arc.browse.search).toHaveBeenLastCalledWith(
      'steam:431960',
      'workshop',
      '',
      'popular',
      0,
    );
    expect(window.arc.browse.open).toHaveBeenCalledWith(
      'https://steamcommunity.com/workshop/browse/?appid=431960',
    );
    expect(screen.queryByLabelText('Order')).toBeNull();
  });

  it('shows errors and an empty state in plain words', async () => {
    vi.mocked(window.arc.browse.search).mockRejectedValue(
      new Error("Error invoking remote method 'browse:search': Error: Modrinth said 500."),
    );
    render(<BrowseTab />);
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Modrinth said 500.');
    vi.mocked(window.arc.browse.games).mockResolvedValue([]);
  });

  it('says so when no games can be browsed', async () => {
    vi.mocked(window.arc.browse.games).mockResolvedValue([]);
    render(<BrowseTab />);
    expect(await screen.findByText(/None of your installed games/)).toBeTruthy();
  });

  it('downloads a file from the details, and shows progress with Try again / Cancel / Show', async () => {
    const dl = (o: Partial<ModDownload>): ModDownload => ({
      id: 'a',
      gameKey: 'steam:648800',
      gameName: 'Raft',
      source: 'nexus',
      modId: '7',
      fileId: '1',
      modName: 'Better Raft',
      fileName: 'Better.zip',
      version: '2',
      got: 0,
      total: 0,
      state: 'done',
      tries: 1,
      message: 'Downloaded and checked (MD5 matched Nexus).',
      startedAt: 0,
      ...o,
    });
    let push: (l: ModDownload[]) => void = () => undefined;
    vi.mocked(window.arc.browse.onDownloads).mockImplementation((cb) => {
      push = cb;
      return () => undefined;
    });
    render(<BrowseTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Better Raft/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download Main file' }));
    expect(window.arc.browse.download).toHaveBeenCalledWith(
      'steam:648800',
      'nexus',
      '7',
      '1',
      'Better Raft',
    );
    expect(await screen.findByText('Downloading.')).toBeTruthy();

    act(() =>
      push([
        dl({ id: 'a', state: 'downloading', got: 1024 ** 2, total: 4 * 1024 ** 2, tries: 2 }),
        dl({ id: 'b', fileName: 'Done.zip' }),
        dl({ id: 'c', fileName: 'Bad.zip', state: 'failed', message: 'Gave up after 3 tries.' }),
      ]),
    );
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25');
    expect(screen.getByText('1.0 MB of 4.0 MB (25%) · try 2')).toBeTruthy();
    expect(screen.getByText('Gave up after 3 tries.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));
    expect(window.arc.browse.cancel).toHaveBeenCalledWith('a');
    fireEvent.click(screen.getByRole('button', { name: /Show/ }));
    expect(window.arc.browse.showFile).toHaveBeenCalledWith('b');
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(window.arc.browse.retry).toHaveBeenCalledWith('c');
    fireEvent.click(screen.getByRole('button', { name: 'Take Done.zip off the list' }));
    expect(window.arc.browse.forget).toHaveBeenCalledWith('b');
  });

  it('sends Workshop items to Steam instead of downloading', async () => {
    vi.mocked(window.arc.browse.games).mockResolvedValue([games[1] as BrowseGame]);
    vi.mocked(window.arc.browse.search).mockResolvedValue({
      total: 1,
      cards: [
        {
          source: 'workshop',
          id: '555',
          name: 'Cat scene',
          summary: '',
          author: '',
          url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=555',
        },
      ],
    });
    vi.mocked(window.arc.browse.details).mockResolvedValue({
      ...details,
      source: 'workshop',
      id: '555',
      name: 'Cat scene',
      url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=555',
      files: [{ id: '555', name: 'Cat scene', version: '', kind: 'main' }],
      requires: [],
    });
    render(<BrowseTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Cat scene/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Subscribe in Steam/ }));
    expect(window.arc.browse.open).toHaveBeenCalledWith('steam://url/CommunityFilePage/555');
    expect(screen.queryByRole('button', { name: /^Download / })).toBeNull();
  });

  it('shows an install plan, and installs only when Install is pressed', async () => {
    const done: ModDownload = {
      id: 'b',
      gameKey: 'steam:648800',
      gameName: 'Raft',
      source: 'nexus',
      modId: '7',
      fileId: '1',
      modName: 'Better Raft',
      fileName: 'Better.zip',
      version: '2',
      got: 1,
      total: 1,
      state: 'done',
      tries: 1,
      message: 'Downloaded and checked (MD5 matched Nexus).',
      startedAt: 0,
    };
    vi.mocked(window.arc.browse.downloads).mockResolvedValue([done]);
    const plan: ModInstallPlan = {
      id: 'P',
      downloadId: 'b',
      gameName: 'Raft',
      route: 'folder',
      name: 'Better Raft',
      where: 'Somewhere in Raft’s folder',
      why: 'Alton can’t tell where this mod goes in Raft, so you choose.',
      files: ['Better.dll'],
      replaces: [],
      same: [],
      skipped: [{ path: 'setup.exe', why: 'a program or script' }],
      missing: [],
      hints: [],
      source: 'Downloaded by Alton from Nexus Mods (MD5 matched Nexus).',
      undo: 'Take it out later.',
      needsFolder: true,
      problem: 'Choose the folder first.',
    };
    vi.mocked(window.arc.browse.plan).mockResolvedValue(plan);
    vi.mocked(window.arc.browse.choose).mockResolvedValue({
      ...plan,
      needsFolder: false,
      where: 'D:/Raft/Mods',
      why: 'You chose this folder.',
      replaces: ['Old.dll'],
      problem: undefined,
    });
    render(<BrowseTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Install Better.zip' }));
    expect(await screen.findByRole('region', { name: 'Install plan' })).toBeTruthy();
    expect(screen.getByText('setup.exe: a program or script')).toBeTruthy();
    const install = screen.getByRole('button', { name: /^Install$/ });
    expect(install).toHaveProperty('disabled', true);
    expect(window.arc.browse.install).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Choose the folder/ }));
    expect(await screen.findByText('D:/Raft/Mods')).toBeTruthy();
    expect(screen.getByText('Old.dll')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Install$/ }));
    await waitFor(() => expect(window.arc.browse.install).toHaveBeenCalledWith('P'));
    expect(await screen.findByText('Installed.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Install plan' })).toBeNull();
  });

  it('says whether it will work, how sure, and marks the file for your game', async () => {
    vi.mocked(window.arc.browse.compat).mockResolvedValue({
      verdict: 'needs',
      headline: 'Needs 1 other mod first',
      sure: 'evidence',
      findings: [
        {
          kind: 'version',
          ok: true,
          sure: 'verified',
          text: '“Main file” is made for Raft 1.0.',
          source: 'Nexus’s version list',
        },
        {
          kind: 'needs',
          ok: false,
          sure: 'evidence',
          text: 'Needs Raft Mod Loader, which isn’t installed.',
          source: 'Nexus’s requirements list',
        },
      ],
      file: { id: '1', name: 'Main file' },
    });
    render(<BrowseTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Better Raft/ }));
    expect(await screen.findByText('Needs 1 other mod first')).toBeTruthy();
    expect(screen.getByText('How sure: Good evidence')).toBeTruthy();
    expect(screen.getByText('Needs Raft Mod Loader, which isn’t installed.')).toBeTruthy();
    expect(screen.getByText(/Sure · from Nexus’s version list/)).toBeTruthy();
    expect(screen.getByText(/for your game ·/)).toBeTruthy();
    expect(window.arc.browse.compat).toHaveBeenCalledWith('steam:648800', 'nexus', '7');
  });

  it('shortens big numbers', () => {
    expect([count(5), count(1500), count(2_000_000), count(undefined)]).toEqual([
      '5',
      '1.5k',
      '2M',
      '',
    ]);
  });

  it('finds mods from a wish, shows why each fits, and opens one for “Will it work?”', async () => {
    vi.mocked(window.arc.browse.find).mockResolvedValue({
      ok: true,
      message: 'Found 1 mod for “more realistic”.',
      queries: ['realistic', 'weather'],
      found: [
        {
          card: {
            source: 'nexus',
            id: '7',
            name: 'Better Raft',
            summary: 'Nice',
            author: 'Ann',
            url: 'https://www.nexusmods.com/raft/mods/7',
          },
          reason: 'Adds weather.',
          caution: 'May repeat Raft Weather',
        },
      ],
    });
    vi.mocked(window.arc.browse.details).mockResolvedValue(details);
    render(<BrowseTab />);
    await screen.findByLabelText('Describe the mods you want');
    fireEvent.change(screen.getByLabelText('Describe the mods you want'), {
      target: { value: 'more realistic' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Find mods/ }));
    await waitFor(() =>
      expect(window.arc.browse.find).toHaveBeenCalledWith('steam:648800', 'more realistic'),
    );
    expect(await screen.findByText('Adds weather.')).toBeTruthy();
    expect(screen.getByText(/May repeat Raft Weather/)).toBeTruthy();
    expect(screen.getByText(/Searched for: realistic, weather/)).toBeTruthy();
  });

  it('“Suggest for me” asks for recommendations with no wish', async () => {
    vi.mocked(window.arc.browse.find).mockResolvedValue({
      ok: true,
      message: '1 suggestion to go with your 2 mods.',
      queries: ['x'],
      found: [],
    });
    render(<BrowseTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest for me' }));
    await waitFor(() => expect(window.arc.browse.find).toHaveBeenCalledWith('steam:648800', ''));
  });

  it('adds a mod to the basket, works out what’s needed, and downloads them all', async () => {
    vi.mocked(window.arc.browse.details).mockResolvedValue(details);
    vi.mocked(window.arc.browse.basket).mockResolvedValue({
      ok: true,
      message: '2 to download, 1 of them needed by your picks.',
      unresolved: [{ name: 'Some Program', neededBy: 'Better Raft' }],
      entries: [
        {
          source: 'nexus',
          id: '7',
          name: 'Better Raft',
          fileId: '1',
          fileName: 'Main file',
          role: 'chosen',
        },
        {
          source: 'nexus',
          id: '1',
          name: 'Raft Mod Loader',
          fileId: '9',
          fileName: 'Loader',
          role: 'needed',
          neededBy: 'Better Raft',
        },
      ],
    });
    render(<BrowseTab />);
    fireEvent.click(await screen.findByText('Better Raft'));
    fireEvent.click(await screen.findByRole('button', { name: /Add to basket/ }));
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Work out what’s needed/ }));
    expect(await screen.findByText(/needed by Better Raft/)).toBeTruthy();
    expect(screen.getByText(/Some Program \(for Better Raft\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Download all \(2\)/ }));
    await waitFor(() => expect(window.arc.browse.basketGet).toHaveBeenCalled());
    expect(window.arc.browse.basket).toHaveBeenCalledWith('steam:648800', [
      { source: 'nexus', id: '7' },
    ]);
  });
});
