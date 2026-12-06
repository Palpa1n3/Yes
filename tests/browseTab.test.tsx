import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowseGame, ModDetails } from '@shared/mod-sources';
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

  it('shortens big numbers', () => {
    expect([count(5), count(1500), count(2_000_000), count(undefined)]).toEqual([
      '5',
      '1.5k',
      '2M',
      '',
    ]);
  });
});
