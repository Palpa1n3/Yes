// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { installArcMock } from './arcMock';
import { SorterTab } from '../src/renderer/components/tabs/SorterTab';
import { newSession, type SpTrack } from '@shared/playlist-sorter';

const tr = (n: number): SpTrack => ({
  id: `track${String(n).padStart(10, '0')}`,
  uri: `spotify:track:track${String(n).padStart(10, '0')}`,
  title: `Song ${n}`,
  artists: ['Band'],
  album: 'Album',
  ms: 200_000,
});

describe('Playlist sorter', () => {
  it('shows the one-time setup with the exact redirect address when not connected', async () => {
    installArcMock();
    render(<SorterTab />);
    expect(await screen.findByText(/Connect Spotify \(once\)/)).toBeTruthy();
    expect(screen.getByText('http://127.0.0.1:47890/callback')).toBeTruthy();
    expect(screen.getByText(/never sees your password/)).toBeTruthy();
  });

  it('lists playlists, and starts sorting one', async () => {
    const arc = installArcMock();
    vi.mocked(arc.sorter.status).mockResolvedValue({
      connected: true,
      hasClientId: true,
      redirectUri: '',
      accounts: [{ id: 'me', name: 'Me', active: true }],
    });
    vi.mocked(arc.sorter.playlists).mockResolvedValue({
      ok: true,
      message: '',
      playlists: [
        { id: 'pl1', name: 'Old faves', tracks: 3, mine: true, owner: 'me' },
        { id: 'pl2', name: 'Not mine', tracks: 3, mine: false, owner: 'Sam' },
      ],
    });
    vi.mocked(arc.sorter.start).mockResolvedValue({
      ok: true,
      message: '3 songs',
      session: newSession({ id: 'pl1', name: 'Old faves' }, [tr(1), tr(2), tr(3)], ''),
    });
    render(<SorterTab />);
    await screen.findByText('Old faves');
    expect((screen.getByLabelText('Not mine') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Old faves'));
    fireEvent.change(screen.getByLabelText('Pasted songs'), {
      target: { value: 'https://open.spotify.com/track/abcDEF1234567' },
    });
    fireEvent.click(screen.getByText('Start sorting'));
    await waitFor(() =>
      expect(arc.sorter.start).toHaveBeenCalledWith(
        [{ id: 'pl1', name: 'Old faves' }],
        'Old faves (sorted)',
        'https://open.spotify.com/track/abcDEF1234567',
      ),
    );
    expect(await screen.findByText('Song 1')).toBeTruthy();
  });

  it('keeps and skips with the buttons and arrow keys, then asks before making the playlist', async () => {
    const arc = installArcMock();
    vi.mocked(arc.sorter.status).mockResolvedValue({
      connected: true,
      hasClientId: true,
      redirectUri: '',
      accounts: [{ id: 'me', name: 'Me', active: true }],
    });
    vi.mocked(arc.sorter.resume).mockResolvedValue(
      newSession({ id: 'pl1', name: 'Old faves' }, [1, 2, 3, 4].map(tr), 'Fresh'),
    );
    render(<SorterTab />);
    fireEvent.click(await screen.findByText('Carry on'));
    expect(await screen.findByText(/0 kept · 0 skipped · 4 left/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Keep this song'));
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(await screen.findByText(/2 kept · 1 skipped · 1 left/)).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Backspace' });
    expect(await screen.findByText(/1 kept · 1 skipped · 2 left/)).toBeTruthy();
    expect(
      (screen.getByText('Suggest songs').closest('button') as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByText('Finish'));
    expect(screen.getByText(/Your old playlists aren’t changed/)).toBeTruthy();
    expect(arc.sorter.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Make the playlist'));
    await waitFor(() => expect(arc.sorter.create).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Made it.')).toBeTruthy();
  });

  it('adds a friend’s songs into the deck while sorting', async () => {
    const arc = installArcMock();
    vi.mocked(arc.sorter.status).mockResolvedValue({
      connected: true,
      hasClientId: true,
      redirectUri: '',
      accounts: [{ id: 'me', name: 'Me', active: true }],
    });
    vi.mocked(arc.sorter.resume).mockResolvedValue(
      newSession({ id: 'pl1', name: 'Old' }, [1, 2].map(tr), ''),
    );
    vi.mocked(arc.sorter.importPasted).mockResolvedValue({
      ok: true,
      message: 'Found 1 of 1 songs.',
      tracks: [{ ...tr(9), title: 'Friend song' }],
    });
    render(<SorterTab />);
    fireEvent.click(await screen.findByText('Carry on'));
    fireEvent.click(await screen.findByText('Add songs from a friend’s playlist or an artist'));
    fireEvent.change(screen.getByLabelText('Songs to add'), { target: { value: 'x' } });
    fireEvent.click(screen.getByText('Add to the deck'));
    expect(await screen.findByText(/0 kept · 0 skipped · 3 left/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Keep this song'));
    expect(await screen.findByText('Friend song')).toBeTruthy();
    expect(screen.getByText('From a pasted list')).toBeTruthy();
  });

  it('shows the connected accounts and can add a second one', async () => {
    const arc = installArcMock();
    vi.mocked(arc.sorter.status).mockResolvedValue({
      connected: true,
      hasClientId: true,
      redirectUri: '',
      accounts: [
        { id: 'a', name: 'Main', active: true },
        { id: 'b', name: 'Free one', active: false },
      ],
    });
    render(<SorterTab />);
    expect(await screen.findByText('Main (in use)')).toBeTruthy();
    fireEvent.click(screen.getByText('Use'));
    await waitFor(() => expect(arc.sorter.switchAccount).toHaveBeenCalledWith('b'));
    fireEvent.click(screen.getByText('Add another Spotify account'));
    await waitFor(() => expect(arc.sorter.connect).toHaveBeenCalledWith(undefined, true));
    expect(screen.getByText(/User Management/)).toBeTruthy();
  });

  it('lists both accounts, sorts songs from both together, and makes the playlist in the one you pick', async () => {
    const arc = installArcMock();
    vi.mocked(arc.sorter.status).mockResolvedValue({
      connected: true,
      hasClientId: true,
      redirectUri: '',
      accounts: [
        { id: 'a', name: 'Main', active: true },
        { id: 'b', name: 'Palpatine', active: false },
      ],
    });
    vi.mocked(arc.sorter.playlists).mockResolvedValue({
      ok: true,
      message: '',
      playlists: [
        {
          id: 'pl1abcdefgh1',
          name: 'Mine A',
          tracks: 2,
          mine: true,
          owner: 'Main',
          account: 'a',
          accountName: 'Main',
        },
        {
          id: 'pl2abcdefgh2',
          name: 'Skib',
          tracks: 0,
          mine: false,
          owner: 'Palpatine',
          account: 'a',
          accountName: 'Main',
        },
        {
          id: 'pl2abcdefgh2',
          name: 'Skib',
          tracks: 5,
          mine: true,
          owner: 'Palpatine',
          account: 'b',
          accountName: 'Palpatine',
        },
      ],
    });
    const session = newSession({ id: 'mix', name: 'Mine A + Skib' }, [1, 2].map(tr), 'Both');
    vi.mocked(arc.sorter.start).mockResolvedValue({ ok: true, message: '2 songs', session });
    render(<SorterTab />);
    await screen.findByText('Mine A');
    // The other account's own playlist is listed once (under it), not also as "can't be read".
    expect(screen.getAllByText('Skib')).toHaveLength(1);
    expect(screen.getAllByLabelText('Liked Songs')).toHaveLength(2);
    fireEvent.click(screen.getByLabelText('Mine A'));
    fireEvent.click(screen.getByLabelText('Skib'));
    fireEvent.click(screen.getByText('Start sorting'));
    await waitFor(() =>
      expect(arc.sorter.start).toHaveBeenCalledWith(
        [
          { id: 'pl1abcdefgh1', name: 'Mine A (Main)', account: 'a' },
          { id: 'pl2abcdefgh2', name: 'Skib (Palpatine)', account: 'b' },
        ],
        'Mine A (Main) + more (sorted)',
        undefined,
      ),
    );
    fireEvent.click(await screen.findByLabelText('Keep this song'));
    fireEvent.click(screen.getByText('Finish'));
    fireEvent.change(screen.getByLabelText('Make the playlist in'), { target: { value: 'b' } });
    fireEvent.click(screen.getByText('Make the playlist'));
    await waitFor(() => expect(arc.sorter.create).toHaveBeenCalledWith(expect.anything(), 'b'));
  });

  it('adds songs by an artist, and suggests artists you have few songs by', async () => {
    const arc = installArcMock();
    vi.mocked(arc.sorter.status).mockResolvedValue({
      connected: true,
      hasClientId: true,
      redirectUri: '',
      accounts: [{ id: 'me', name: 'Me', active: true }],
    });
    const songs = [1, 2, 3].map(tr);
    songs[2] = { ...tr(3), artists: ['Rare Band'] };
    vi.mocked(arc.sorter.resume).mockResolvedValue(
      newSession({ id: 'pl1', name: 'Old' }, songs, ''),
    );
    vi.mocked(arc.sorter.artistSongs).mockResolvedValue({
      ok: true,
      message: 'Found 2 songs by Rare Band.',
      tracks: [
        { ...tr(20), title: 'Rare hit', artists: ['Rare Band'] },
        { ...tr(21), title: 'Rare deep cut', artists: ['Rare Band'] },
      ],
    });
    render(<SorterTab />);
    fireEvent.click(await screen.findByText('Carry on'));
    fireEvent.click(await screen.findByText('Add songs from a friend’s playlist or an artist'));
    // The artist with just one song is offered as a button.
    fireEvent.click(await screen.findByText('Rare Band (1)'));
    await waitFor(() => expect(arc.sorter.artistSongs).toHaveBeenCalledWith('Rare Band', 25));
    expect(await screen.findByText(/0 kept · 0 skipped · 5 left/)).toBeTruthy();
    // Typing a name works too.
    fireEvent.change(screen.getByLabelText('Artist name'), { target: { value: 'Muse' } });
    fireEvent.change(screen.getByLabelText('How many songs'), { target: { value: '10' } });
    fireEvent.click(screen.getByText('Add this artist’s songs'));
    await waitFor(() => expect(arc.sorter.artistSongs).toHaveBeenCalledWith('Muse', 10));
    fireEvent.click(screen.getByLabelText('Keep this song'));
    fireEvent.click(screen.getByLabelText('Keep this song'));
    expect(await screen.findByText('By Rare Band (you asked for them)')).toBeTruthy();
  });

  it('can start a deck from just an artist', async () => {
    const arc = installArcMock();
    vi.mocked(arc.sorter.status).mockResolvedValue({
      connected: true,
      hasClientId: true,
      redirectUri: '',
      accounts: [{ id: 'me', name: 'Me', active: true }],
    });
    vi.mocked(arc.sorter.artistSongs).mockResolvedValue({
      ok: true,
      message: 'Found 2 songs by Muse.',
      tracks: [
        { ...tr(30), title: 'Muse one', artists: ['Muse'] },
        { ...tr(31), title: 'Muse two', artists: ['Muse'] },
      ],
    });
    render(<SorterTab />);
    fireEvent.change(await screen.findByLabelText('Artist name'), { target: { value: 'Muse' } });
    fireEvent.click(screen.getByText('Add artist'));
    expect(await screen.findByText('Muse (2)')).toBeTruthy();
    fireEvent.click(screen.getByText('Start sorting'));
    expect(await screen.findByText('Muse one')).toBeTruthy();
    expect(arc.sorter.start).not.toHaveBeenCalled(); // built here: nothing else to read
    expect(arc.sorter.save).toHaveBeenCalled();
  });
});
