import { create } from 'zustand';

export const TAB_IDS = [
  'overview',
  'chat',
  'notes',
  'system',
  'tasks',
  'apps',
  'network',
  'storage',
  'routines',
  'mods',
  'minecraft',
  'lights',
  'hardware',
  'agents',
  'life',
  'rdr2',
  'skyrim',
  'sotf',
  'library',
  'browse',
  'installed',
  'clean',
  'sorter',
  'new',
  'tuner',
] as const;
export type TabId = (typeof TAB_IDS)[number];

export const SETTINGS_TABS = [
  'sections',
  'general',
  'ai',
  'smart',
  'connections',
  'keys',
  'personality',
  'appearance',
  'voice',
  'gaming',
  'hotkeys',
  'privacy',
  'advanced',
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

interface UiState {
  /** A suggested mod to open in Browse mods. */
  openMod: { gameKey: string; card: import('@shared/mod-sources').ModCard } | null;
  tab: TabId;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  setTab(tab: TabId): void;
  /** Open Settings (on a page, optionally already searching for something). */
  openSettings(tab?: SettingsTab, query?: string): void;
  closeSettings(): void;
  setSettingsTab(tab: SettingsTab): void;
  /** The settings search box's text. */
  settingsQuery: string;
  setSettingsQuery(q: string): void;
  /** The Ctrl+K search. */
  paletteOpen: boolean;
  setPaletteOpen(open: boolean): void;
}

export const useUiStore = create<UiState>((set) => ({
  tab: 'overview',
  settingsOpen: false,
  settingsTab: 'general',
  settingsQuery: '',
  paletteOpen: false,
  openMod: null,
  setTab: (tab) => set({ tab }),
  openSettings: (tab, query) => {
    void import('@renderer/voice/sfx').then((m) => m.playSfx('open'));
    set((s) => ({
      settingsOpen: true,
      settingsTab: tab ?? s.settingsTab,
      settingsQuery: query ?? '',
      paletteOpen: false,
    }));
  },
  closeSettings: () => set({ settingsOpen: false }),
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  setSettingsQuery: (settingsQuery) => set({ settingsQuery }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));
