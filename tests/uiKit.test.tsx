import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@renderer/components/ui/Button';
import { ConfirmHost, askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { EmptyState, ErrorState, Skeleton } from '@renderer/components/ui/States';

describe('confirm dialog (replaces the browser pop-up)', () => {
  it('asks, focuses the safe choice, and resolves with the answer', async () => {
    render(<ConfirmHost />);
    let answer: Promise<boolean> = Promise.resolve(false);
    act(() => {
      answer = askConfirm({ title: 'Hand back?', body: 'It starts again.', confirm: 'Hand back' });
    });
    const dialog = screen.getByRole('alertdialog', { name: 'Hand back?' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText('It starts again.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hand back' }));
    await expect(answer).resolves.toBe(true);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('Escape and Cancel say no', async () => {
    render(<ConfirmHost />);
    let a: Promise<boolean> = Promise.resolve(true);
    act(() => {
      a = askConfirm({ title: 'Sure?' });
    });
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    await expect(a).resolves.toBe(false);
    act(() => {
      a = askConfirm({ title: 'Sure?' });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await expect(a).resolves.toBe(false);
  });

  it('type-to-confirm blocks the button until the exact word is typed', async () => {
    render(<ConfirmHost />);
    let a: Promise<boolean> = Promise.resolve(false);
    act(() => {
      a = askConfirm({
        title: 'Remove 3 mods?',
        confirm: 'Remove',
        danger: true,
        typeToConfirm: 'Cyberpunk 2077',
      });
    });
    const go = screen.getByRole('button', { name: 'Remove' });
    const box = screen.getByRole('textbox');
    expect(document.activeElement).toBe(box);
    expect((go as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: 'Cyberpunk' } });
    expect((go as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(box, { key: 'Enter' }); // Enter does nothing until it matches
    fireEvent.change(box, { target: { value: 'cyberpunk 2077' } });
    expect((go as HTMLButtonElement).disabled).toBe(false);
    fireEvent.keyDown(box, { key: 'Enter' });
    await expect(a).resolves.toBe(true);
  });

  it('a second question replaces the first (which counts as no)', async () => {
    render(<ConfirmHost />);
    let first: Promise<boolean> = Promise.resolve(true);
    act(() => {
      first = askConfirm({ title: 'One' });
    });
    act(() => {
      void askConfirm({ title: 'Two' });
    });
    await expect(first).resolves.toBe(false);
    expect(screen.getByRole('alertdialog', { name: 'Two' })).toBeTruthy();
  });
});

describe('kit components', () => {
  it('a busy button is disabled and says so', () => {
    const onClick = vi.fn();
    render(
      <Button busy onClick={onClick}>
        Save
      </Button>,
    );
    const b = screen.getByRole('button', { name: 'Save' });
    expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(b.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('empty, error (with retry) and loading states', () => {
    const retry = vi.fn();
    render(
      <>
        <EmptyState title="No mods yet">Browse to find some.</EmptyState>
        <ErrorState onRetry={retry}>OpenRGB didn’t answer.</ErrorState>
        <Skeleton label="Loading mods" />
      </>,
    );
    expect(screen.getByText('No mods yet')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('OpenRGB didn’t answer.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole('status', { name: 'Loading mods' })).toBeTruthy();
  });
});
