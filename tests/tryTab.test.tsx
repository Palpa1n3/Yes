import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { TryTab } from '@renderer/components/tabs/TryTab';
import { TRY_ITEMS } from '@shared/try-list';
import { useUiStore } from '@renderer/stores/uiStore';

describe('new features page', () => {
  beforeEach(() => localStorage.clear());

  it('remembers what was marked and can unmark it', () => {
    const first = render(<TryTab />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Works' })[0]!);
    expect(screen.getByText(new RegExp(`${TRY_ITEMS.length - 1} still to try`))).toBeTruthy();
    first.unmount();
    render(<TryTab />);
    const works = screen.getAllByRole('button', { name: 'Works' })[0]!;
    expect(works.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(works);
    expect(works.getAttribute('aria-pressed')).toBe('false');
  });

  it('opens the Keys settings from its item', () => {
    render(<TryTab />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Open' })[0]!);
    expect(useUiStore.getState().settingsTab).toBe('keys');
  });
});
