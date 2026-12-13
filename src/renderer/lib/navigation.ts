/** Alton's navigation (EXPANSION-PLAN.md, Stage C): sidebar groups for every section, settings
 *  pages grouped under headings, and the Ctrl+K search over sections, settings and quick actions.
 *  Pure; tested in tests/navigation.test.ts. */
import type { SettingsTab, TabId } from '@renderer/stores/uiStore';

export interface NavGroup {
  id: string;
  label: string;
  items: TabId[];
}

/** Every section in exactly one group (more arrive with later stages: Alton's work, Life, Games). */
export const NAV_GROUPS: NavGroup[] = [
  { id: 'home', label: 'Home', items: ['overview'] },
  { id: 'assistant', label: 'Assistant', items: ['chat'] },
  { id: 'work', label: 'Alton’s work', items: ['agents', 'routines', 'new'] },
  { id: 'life', label: 'Life', items: ['life', 'notes', 'sorter', 'tuner'] },
  {
    id: 'pc',
    label: 'PC',
    items: ['system', 'tasks', 'apps', 'network', 'storage', 'hardware', 'lights'],
  },
  {
    id: 'games',
    label: 'Games',
    items: [
      'library',
      'browse',
      'installed',
      'clean',
      'mods',
      'rdr2',
      'skyrim',
      'sotf',
      'minecraft',
    ],
  },
];

/** Clearer names in the sidebar than the old tab labels. */
export const NAV_LABEL: Partial<Record<TabId, string>> = {
  overview: 'Home',
  agents: 'Work & projects',
  notes: 'Notes & lists',
  life: 'Pay, shifts & people',
  mods: 'Cyberpunk mods',
  minecraft: 'Minecraft mods',
  rdr2: 'Red Dead mods',
  skyrim: 'Skyrim mods',
  sotf: 'Sons of the Forest mods',
  system: 'System & performance',
  tasks: 'Tasks & processes',
};

/** Extra words people might type for each section. */
export const TAB_KEYWORDS: Record<TabId, string> = {
  overview: 'home dashboard overview start today',
  chat: 'chat talk ask conversation history research',
  notes: 'notes lists shopping to-do goals memories remember clipboard',
  system: 'system cpu gpu memory ram temperature performance vitals',
  tasks: 'tasks processes task manager end task apps running',
  apps: 'apps launcher programs open',
  network: 'network internet wifi speed latency ping',
  storage: 'storage disk drives space clean up downloads',
  routines: 'routines automation schedule morning briefing',
  mods: 'mods cyberpunk vortex nexus load order crashes',
  minecraft: 'minecraft mods lunar fabric modrinth',
  rdr2: 'red dead redemption 2 rdr2 mods script hook lml lenny asi online',
  skyrim:
    'skyrim special edition anniversary mods skse vortex load order plugins crash address library',
  sotf: 'sons of the forest sotf mods redloader redmod mod menu',
  library:
    'game library games installed steam epic gog xbox game pass ea ubisoft battle net rockstar',
  installed: 'installed mods my mods update mods switch off disable uninstall take out remove mod',
  clean:
    'clean mods quarantine leftovers remove old mods start fresh vanilla tidy game folder restore',
  new: 'new features try test what is new changes',
  tuner: 'guitar tuner tune strings microphone pitch note flat sharp chords practice',
  sorter:
    'playlist sorter spotify music songs tinder swipe keep skip new playlist suggestions liked songs',
  browse: 'browse mods find search nexus mods modrinth steam workshop download new mods',
  lights: 'lights rgb leds openrgb colour color',
  hardware: 'engine room performance mode turbo silent fans gpu power plan',
  agents: 'alton work background tasks projects research agent mode approvals queue results',
  life: 'life shifts rota pay payday wages payslips people contacts reminders sleep price watches money',
};

export const navLabel = (id: TabId, fallback: string): string => NAV_LABEL[id] ?? fallback;

/** Settings pages under headings (the page list shows them in this order). */
export const SETTINGS_GROUPS: Array<{ label: string; pages: SettingsTab[] }> = [
  { label: 'You & Alton', pages: ['general', 'personality', 'voice'] },
  { label: 'Look', pages: ['appearance'] },
  { label: 'Smarts', pages: ['ai', 'smart'] },
  { label: 'Connections', pages: ['connections', 'keys'] },
  { label: 'Games', pages: ['gaming'] },
  { label: 'Safety', pages: ['privacy'] },
  { label: 'More', pages: ['hotkeys', 'advanced', 'sections'] },
];
export const SETTINGS_ORDER: SettingsTab[] = SETTINGS_GROUPS.flatMap((g) => g.pages);

/* ── Ctrl+K search ─────────────────────────────────────────────────────────────────────── */

import type { SearchEntry as BaseEntry } from '@shared/search';
export { matchScore, search } from '@shared/search';

export interface SearchEntry extends BaseEntry {
  kind: 'section' | 'settings' | 'action';
}
