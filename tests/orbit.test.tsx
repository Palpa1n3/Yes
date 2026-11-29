import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ComponentType } from 'react';
import { OrbitShell, ORBIT_ORDER } from '@renderer/components/orbit/OrbitShell';
import { NAV_GROUPS } from '@renderer/lib/navigation';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { useUiStore, type TabId } from '@renderer/stores/uiStore';
import { sanitizeSettings } from '@shared/settings';
import { DEFAULT_SETTINGS } from '@shared/types';
import { installArcMock } from './arcMock';

const ids: TabId[] = NAV_GROUPS.flatMap((g) => g.items);
const views = Object.fromEntries(
  ids.map((id) => [id, () => <p>{`view:${id}`}</p>]),
) as unknown as Record<TabId, ComponentType>;
const Today = () => <p>view:today</p>;

const shell = () => render(<OrbitShell views={views} today={Today} maximized={false} />);
const key = (k: string) =>
  act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k })));

// jsdom has no ResizeObserver (the core uses one).
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
} as unknown as typeof ResizeObserver;
// jsdom has no layout: give the orbit a size so it draws its moons.
Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
  configurable: true,
  get: () => 1200,
});
Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
  configurable: true,
  get: () => 700,
});

beforeEach(() => {
  installArcMock();
  useUiStore.setState({ tab: 'overview', settingsOpen: false, paletteOpen: false });
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS } });
});

describe('orbit layout', () => {
  it('is the default, and older settings move to it once', () => {
    expect(DEFAULT_SETTINGS.navStyle).toBe('orbit');
    expect(sanitizeSettings({ navStyle: 'sidebar' }).navStyle).toBe('orbit');
    expect(sanitizeSettings({ navStyle: 'sidebar', layoutVersion: 2 }).navStyle).toBe('sidebar');
    expect(sanitizeSettings({ navStyle: 'classic', layoutVersion: 2 }).navStyle).toBe('classic');
  });

  it('reaches every section in the strip order, Today first', () => {
    expect(ORBIT_ORDER[0]).toBe('today');
    for (const id of ids.filter((i) => i !== 'overview')) expect(ORBIT_ORDER).toContain(id);
  });

  it('home shows the moons; a moon opens its real section and Esc comes home', async () => {
    shell();
    expect(screen.getByTestId('orbit-home')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Work/ }));
    expect(useUiStore.getState().tab).toBe('agents');
    expect(await screen.findByText('view:agents')).toBeTruthy();
    key('Escape');
    expect(useUiStore.getState().tab).toBe('overview');
  });

  it('follows the section changed elsewhere (voice, Ctrl+K)', async () => {
    shell();
    act(() => useUiStore.getState().setTab('storage'));
    expect(await screen.findByText('view:storage')).toBeTruthy();
    // The PC group's pages are listed, so nothing is hidden behind the moons.
    expect(screen.getByRole('navigation', { name: /PC pages/ })).toBeTruthy();
  });

  it('Q/E step through sections; number keys open moons; Today keeps the old Home panels', async () => {
    shell();
    key('1');
    expect(await screen.findByText('view:today')).toBeTruthy();
    key('e');
    expect(useUiStore.getState().tab).toBe('chat');
    key('q');
    expect(await screen.findByText('view:today')).toBeTruthy();
  });

  it("keys don't fire while Settings or a dialog is open", () => {
    shell();
    useUiStore.setState({ settingsOpen: true });
    key('3');
    expect(useUiStore.getState().tab).toBe('overview');
  });
});

describe('Today glance', () => {
  it('shows the few big things, starts a timer, and keeps every panel one click away', async () => {
    const { TodayGlance } = await import('@renderer/components/orbit/TodayGlance');
    const arc = installArcMock();
    const All = () => <p>all-panels</p>;
    render(<TodayGlance allPanels={All} />);
    expect(screen.getByRole('region', { name: 'Timers' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Weather' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '5 min' }));
    expect(arc.timers.add).toHaveBeenCalledWith(5, '');
    fireEvent.click(screen.getByRole('button', { name: /All panels/ }));
    expect(screen.getByText('all-panels')).toBeTruthy();
  });
});
