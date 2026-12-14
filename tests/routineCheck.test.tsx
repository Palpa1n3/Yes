// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoutinesTab } from '@renderer/components/tabs/RoutinesTab';
import { useRoutinesStore } from '@renderer/stores/routinesStore';
import type { Routine } from '@shared/routines';
import { installArcMock } from './arcMock';

const routine: Routine = {
  id: 'r',
  name: 'Work',
  icon: 'Zap',
  phrases: [],
  runAtStartup: false,
  steps: [
    { kind: 'launch_app', target: 'Spotify' },
    { kind: 'launch_app', target: 'Nothing Like This' },
    { kind: 'open_url', target: 'ftp://example.com' },
    { kind: 'set_volume', target: '400' },
    { kind: 'say', target: 'Ready' },
  ],
};

describe('the Check it button', () => {
  beforeEach(() => {
    installArcMock();
    useRoutinesStore.setState({ routines: [routine], loaded: true });
    vi.mocked(window.arc.routines.check).mockResolvedValue({
      steps: [{ text: 'Open app · Nothing', problem: 'Couldn’t find it.' }],
      problems: 1,
    });
  });
  afterEach(cleanup);

  it('shows what needs a look', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<RoutinesTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Check it/ }));
    expect(await screen.findByText(/1 step needs a look/)).toBeTruthy();
    expect(screen.getByText('Couldn’t find it.')).toBeTruthy();
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    expect(window.arc.routines.check).toHaveBeenCalledWith('r');
  });
});
