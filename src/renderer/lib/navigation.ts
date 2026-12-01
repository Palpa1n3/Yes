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
  { id: 'work', label: 'Alton’s work', items: ['agents', 'routines'] },
  { id: 'life', label: 'Life', items: ['life', 'notes'] },
  {
    id: 'pc',
    label: 'PC',
    items: ['system', 'tasks', 'apps', 'network', 'storage', 'hardware', 'lights'],
  },
  { id: 'games', label: 'Games', items: ['mods', 'rdr2', 'skyrim', 'sotf', 'minecraft'] },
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
  { label: 'Connections', pages: ['connections'] },
  { label: 'Games', pages: ['gaming'] },
  { label: 'Safety', pages: ['privacy'] },
  { label: 'More', pages: ['hotkeys', 'advanced', 'sections'] },
];
export const SETTINGS_ORDER: SettingsTab[] = SETTINGS_GROUPS.flatMap((g) => g.pages);

/* ── Ctrl+K search ─────────────────────────────────────────────────────────────────────── */

export interface SearchEntry {
  id: string;
  kind: 'section' | 'settings' | 'action';
  label: string;
  /** Where it is ("PC", "Settings › Look") or what it does. */
  hint: string;
  keywords: string;
}

const norm = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** How well an entry matches (0 = not at all). Label matches beat keyword matches; whole-word
 *  starts beat matches inside a word; every typed word must match somewhere. */
export function matchScore(query: string, e: SearchEntry): number {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return 0;
  const label = norm(e.label);
  const hay = `${label} ${norm(e.keywords)} ${norm(e.hint)}`;
  let score = 0;
  for (const w of words) {
    if (label.startsWith(w)) score += 30;
    else if (` ${label}`.includes(` ${w}`)) score += 20;
    else if (label.includes(w)) score += 10;
    else if (` ${hay}`.includes(` ${w}`)) score += 6;
    else if (hay.includes(w)) score += 2;
    else return 0;
  }
  if (label === norm(query)) score += 50;
  return score;
}

/** The best matches, best first (ties keep the given order). */
export function search(query: string, entries: SearchEntry[], limit = 12): SearchEntry[] {
  return entries
    .map((e, i) => ({ e, i, s: matchScore(query, e) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}
