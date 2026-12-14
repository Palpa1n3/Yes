import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkTab } from '@renderer/components/tabs/WorkTab';
import { installArcMock } from './arcMock';

describe('giving a project your own notes', () => {
  beforeEach(() => {
    installArcMock();
  });

  it('shows what was chosen and sends it with a finished-piece project', async () => {
    vi.mocked(window.arc.work.pickFiles).mockResolvedValue({
      id: 'f-1',
      files: [{ name: 'notes.txt', chars: 10, cut: true }],
      left: ['photo.txt'],
    });
    render(<WorkTab />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /One finished piece/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add your own notes' }));
    expect(await screen.findByText(/notes\.txt \(only the first part fits\)/)).toBeTruthy();
    expect(screen.getByText(/sent to Claude/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('What to keep doing'), {
      target: { value: 'A revision guide' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Start project/ }));
    await waitFor(() =>
      expect(window.arc.work.startProject).toHaveBeenCalledWith(
        'A revision guide',
        24,
        7,
        true,
        'f-1',
      ),
    );
  });
});
