import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/types';
import type { DataHit } from '@shared/search';
import { CommandPalette } from '@renderer/components/hud/CommandPalette';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { useUiStore } from '@renderer/stores/uiStore';
import { mergeHits, pcEntries, phoneEntries, renderHits } from '../phone/src/search';
import { installArcMock } from './arcMock';

const hit = (id: string, label: string, kind: DataHit['kind'], tab: string): DataHit => ({
  id,
  kind,
  label,
  hint: 'Shopping',
  keywords: '',
  open: { tab },
});

describe('Ctrl+K finds your data', () => {
  beforeEach(() => {
    installArcMock();
    act(() => {
      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS }, loaded: true });
      useUiStore.setState({ tab: 'overview', paletteOpen: true, settingsOpen: false });
    });
  });

  it('shows results from the index and opens where they are', async () => {
    vi.mocked(window.arc.search.query).mockResolvedValue([
      hit('item:l1/i1', 'Oat milk', 'item', 'notes'),
    ]);
    render(<CommandPalette />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'oat milk' } });
    const row = await screen.findByRole('option', { name: /Oat milk/ });
    expect(row.textContent).toContain('Shopping');
    fireEvent.mouseDown(row);
    expect(useUiStore.getState().tab).toBe('notes');
    expect(useUiStore.getState().paletteOpen).toBe(false);
  });

  it('ignores a slow, older answer', async () => {
    let finishOld: (h: DataHit[]) => void = () => undefined;
    vi.mocked(window.arc.search.query)
      .mockImplementationOnce(() => new Promise((r) => (finishOld = r)))
      .mockResolvedValueOnce([hit('mod:sotf:x', 'Flashlight', 'mod', 'sotf')]);
    render(<CommandPalette />);
    const box = screen.getByRole('combobox');
    fireEvent.change(box, { target: { value: 'fl' } });
    await waitFor(() => expect(window.arc.search.query).toHaveBeenCalledTimes(1));
    fireEvent.change(box, { target: { value: 'flash' } });
    await screen.findByRole('option', { name: /Flashlight/ });
    act(() => finishOld([hit('note:n', 'Old answer', 'note', 'notes')]));
    await Promise.resolve();
    expect(screen.queryByRole('option', { name: /Old answer/ })).toBeNull();
  });
});

describe('search on the phone', () => {
  const S = {
    lists: [{ name: 'Shopping', items: [{ text: 'Oat milk', done: false }] }],
    notes: ['Boiler code 4417'],
    memories: ['Likes oat milk'],
    goals: [{ title: 'Run 5k', progress: 40 }],
    people: [{ name: 'Sam', snap: 'sammy' }],
    reminders: [{ what: 'Bins out', at: Date.UTC(2026, 11, 7, 19) }],
    chats: [{ id: 'c1', title: 'Boiler help', messages: [], updatedAt: 1 }],
  } as unknown as Parameters<typeof phoneEntries>[0];

  it('finds the phone’s own data and where it lives', () => {
    const all = phoneEntries(S);
    const find = (q: string) => mergeHits(q, all, []).map((h) => [h.kind, h.view]);
    expect(find('oat')).toEqual([
      ['item', 'people'],
      ['memory', 'people'],
    ]);
    expect(find('sammy')).toEqual([['person', 'people']]);
    expect(find('bins')).toEqual([['reminder', 'today']]);
    expect(mergeHits('boiler', all, []).find((h) => h.kind === 'chat')?.chatId).toBe('c1');
  });

  it('adds the PC’s results, leaving out copies the phone already has', () => {
    const local = phoneEntries(S);
    const pc = [
      {
        id: 'pc:item:x',
        kind: 'item' as const,
        label: 'Oat milk',
        hint: 'On your PC',
        keywords: '',
        view: 'people',
        pc: true,
      },
      {
        id: 'pc:mod:y',
        kind: 'mod' as const,
        label: 'Oat mod',
        hint: 'On your PC',
        keywords: '',
        view: 'pc',
        pc: true,
      },
    ];
    const ids = mergeHits('oat', local, pc).map((h) => h.id);
    expect(ids).toContain('pc:mod:y');
    expect(ids).not.toContain('pc:item:x');
  });

  it('phone results only when not paired, or when the PC is older or unreachable', async () => {
    expect(await pcEntries(null, 'milk')).toEqual([]);
    const fetch = vi.fn(async () => new Response('Not found', { status: 404 }));
    vi.stubGlobal('fetch', fetch);
    expect(
      await pcEntries({ base: 'https://pc.tail1.ts.net', token: 't' } as never, 'milk'),
    ).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('draws results as buttons that only open their screen', () => {
    const box = document.createElement('div');
    const open = vi.fn();
    renderHits(box, mergeHits('oat', phoneEntries(S), []), open);
    const buttons = box.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
    buttons[0]?.click();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ kind: 'item', view: 'people' }));
    renderHits(box, [], open);
    expect(box.hidden).toBe(true);
  });
});
