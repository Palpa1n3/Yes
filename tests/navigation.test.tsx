import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/types';
import { CommandPalette } from '@renderer/components/hud/CommandPalette';
import { Sidebar } from '@renderer/components/hud/Sidebar';
import {
  NAV_GROUPS,
  SETTINGS_GROUPS,
  SETTINGS_ORDER,
  matchScore,
  search,
  type SearchEntry,
} from '@renderer/lib/navigation';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { SETTINGS_TABS, TAB_IDS, useUiStore } from '@renderer/stores/uiStore';
import { installArcMock } from './arcMock';

describe('navigation model', () => {
  it('puts every section in exactly one sidebar group', () => {
    const all = NAV_GROUPS.flatMap((g) => g.items);
    expect([...all].sort()).toEqual([...TAB_IDS].sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('puts every settings page under exactly one heading', () => {
    expect([...SETTINGS_ORDER].sort()).toEqual([...SETTINGS_TABS].sort());
    expect(new Set(SETTINGS_ORDER).size).toBe(SETTINGS_ORDER.length);
    expect(SETTINGS_GROUPS.every((g) => g.pages.length > 0)).toBe(true);
  });

  const E = (label: string, keywords = '', kind: SearchEntry['kind'] = 'section'): SearchEntry => ({
    id: label,
    kind,
    label,
    hint: '',
    keywords,
  });

  it('ranks label matches over keyword matches, and needs every word', () => {
    const entries = [
      E('System & performance', 'cpu gpu temperature'),
      E('Lights', 'rgb leds colour'),
      E('Light mode', 'theme bright', 'action'),
      E('Engine Room', 'performance turbo silent fans'),
    ];
    expect(search('lig', entries).map((e) => e.label)).toEqual(['Lights', 'Light mode']);
    expect(search('temperature', entries).map((e) => e.label)).toEqual(['System & performance']);
    expect(search('performance', entries)[0]?.label).toBe('System & performance');
    expect(search('light mode', entries)[0]?.label).toBe('Light mode');
    expect(search('turbo fans', entries).map((e) => e.label)).toEqual(['Engine Room']);
    expect(search('banana', entries)).toEqual([]);
    expect(matchScore('', entries[0]!)).toBe(0);
  });
});

describe('sidebar and Ctrl+K search', () => {
  beforeEach(() => {
    installArcMock();
    act(() => {
      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS }, loaded: true });
      useUiStore.setState({ tab: 'overview', paletteOpen: false, settingsOpen: false });
    });
  });

  it('the sidebar goes to a section and shows where you are', () => {
    render(<Sidebar />);
    fireEvent.click(screen.getByRole('button', { name: 'Lights' }));
    expect(useUiStore.getState().tab).toBe('lights');
    expect(screen.getByRole('button', { name: 'Lights' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('group', { name: 'PC' })).toBeTruthy();
    // Arrow keys move through the sections in order.
    fireEvent.keyDown(screen.getByRole('navigation', { name: 'Sections' }), { key: 'ArrowDown' });
    expect(useUiStore.getState().tab).toBe('library');
  });

  it('search goes to a section with Enter', () => {
    useUiStore.setState({ paletteOpen: true });
    render(<CommandPalette />);
    const box = screen.getByRole('combobox');
    fireEvent.change(box, { target: { value: 'engine' } });
    expect(screen.getAllByRole('option')[0]?.textContent).toContain('Engine Room');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(useUiStore.getState().tab).toBe('hardware');
    expect(useUiStore.getState().paletteOpen).toBe(false);
  });

  it('searching every setting opens Settings already searching', () => {
    useUiStore.setState({ paletteOpen: true });
    render(<CommandPalette />);
    const box = screen.getByRole('combobox');
    fireEvent.change(box, { target: { value: 'wake word' } });
    fireEvent.mouseDown(
      screen.getByRole('option', { name: /Search all settings for “wake word”/ }),
    );
    expect(useUiStore.getState().settingsOpen).toBe(true);
    expect(useUiStore.getState().settingsQuery).toBe('wake word');
  });

  it('Escape closes it', () => {
    useUiStore.setState({ paletteOpen: true });
    render(<CommandPalette />);
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    expect(useUiStore.getState().paletteOpen).toBe(false);
  });
});
