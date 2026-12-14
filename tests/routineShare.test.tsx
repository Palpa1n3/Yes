import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installArcMock } from './arcMock';
import { RoutinesTab } from '@renderer/components/tabs/RoutinesTab';
import { readPackage } from '@shared/routine-share';

const preview = readPackage(
  JSON.stringify({
    kind: 'alton-routine',
    version: 1,
    routine: { name: 'From a friend', steps: [{ kind: 'open_url', target: 'example.com' }] },
  }),
  [],
);

describe('adding a routine from a file', () => {
  beforeEach(() => {
    installArcMock();
  });

  it('shows every step and adds nothing until you say so', async () => {
    vi.mocked(window.arc.routines.openShared).mockResolvedValue({ preview });
    render(<RoutinesTab />);
    fireEvent.click(screen.getByRole('button', { name: /Add from a file/ }));
    expect(await screen.findByText(/1\. Open website · example\.com/)).toBeTruthy();
    expect(screen.getByText(/check the address/)).toBeTruthy();
    expect(window.arc.routines.save).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Don’t add/ }));
    expect(screen.queryByText(/check the address/)).toBeNull();
    expect(window.arc.routines.save).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Add from a file/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Add it/ }));
    expect(window.arc.routines.save).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'From a friend', runAtStartup: false }),
    );
  });

  it('says why a file was refused', async () => {
    vi.mocked(window.arc.routines.openShared).mockResolvedValue({
      error: 'That file isn’t a routine.',
    });
    render(<RoutinesTab />);
    fireEvent.click(screen.getByRole('button', { name: /Add from a file/ }));
    expect(await screen.findByText('That file isn’t a routine.')).toBeTruthy();
  });
});
