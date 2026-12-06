import {
  ArrowRight,
  Bot,
  Brain,
  CheckSquare,
  FolderKanban,
  Gamepad2,
  List,
  MessageSquare,
  Puzzle,
  Search,
  Settings2,
  StickyNote,
  Target,
  Zap,
} from 'lucide-react';
import { DATA_KIND_LABEL, type DataHit } from '@shared/search';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PAGES } from '@renderer/components/settings/SettingsPanel';
import { TABS } from '@renderer/components/tabs/registry';
import {
  NAV_GROUPS,
  SETTINGS_GROUPS,
  SETTINGS_ORDER,
  TAB_KEYWORDS,
  navLabel,
  search,
  type SearchEntry,
} from '@renderer/lib/navigation';
import { useConversationStore } from '@renderer/stores/conversationStore';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { useUiStore, type SettingsTab, type TabId } from '@renderer/stores/uiStore';

/** Quick actions: only safe, instant ones (anything bigger opens its section instead). */
const ACTIONS: Array<SearchEntry & { run(): Promise<unknown> }> = [
  {
    id: 'a:new-chat',
    kind: 'action',
    label: 'New chat',
    hint: 'Start a fresh conversation',
    keywords: 'chat talk start new conversation',
    run: async () => {
      useUiStore.getState().setTab('chat');
      await useConversationStore.getState().newChat(false);
    },
  },
  {
    id: 'a:research',
    kind: 'action',
    label: 'New research chat',
    hint: 'Look something up properly, with sources',
    keywords: 'research search web sources look up',
    run: async () => {
      useUiStore.getState().setTab('chat');
      await useConversationStore.getState().newChat(true);
    },
  },
  {
    id: 'a:lights-off',
    kind: 'action',
    label: 'Lights off',
    hint: 'Turn off the PC’s RGB lights',
    keywords: 'lights rgb leds off dark',
    run: () => window.arc.lights.act({ action: 'off' }),
  },
  {
    id: 'a:lights-on',
    kind: 'action',
    label: 'Lights on',
    hint: 'Your lighting back on',
    keywords: 'lights rgb leds on',
    run: () => window.arc.lights.act({ action: 'on' }),
  },
  {
    id: 'a:timer-5',
    kind: 'action',
    label: '5-minute timer',
    hint: 'Start a timer',
    keywords: 'timer 5 five minutes countdown',
    run: () => window.arc.timers.add(5, 'Timer'),
  },
  {
    id: 'a:focus-25',
    kind: 'action',
    label: '25-minute focus session',
    hint: 'Quiet suggestions while you focus',
    keywords: 'focus pomodoro timer 25 work',
    run: () => window.arc.timers.add(25, 'Focus', 'focus'),
  },
  {
    id: 'a:light-mode',
    kind: 'action',
    label: 'Light mode',
    hint: 'Appearance',
    keywords: 'theme light bright day appearance',
    run: () => useSettingsStore.getState().update({ themeMode: 'light' }),
  },
  {
    id: 'a:dark-mode',
    kind: 'action',
    label: 'Dark mode',
    hint: 'Appearance',
    keywords: 'theme dark night appearance',
    run: () => useSettingsStore.getState().update({ themeMode: 'dark' }),
  },
];

function entries(): SearchEntry[] {
  const groupOf = new Map(NAV_GROUPS.flatMap((g) => g.items.map((id) => [id, g.label] as const)));
  const sections: SearchEntry[] = TABS.map((t) => ({
    id: `s:${t.id}`,
    kind: 'section',
    label: navLabel(t.id, t.label),
    hint: groupOf.get(t.id) ?? '',
    keywords: `${t.label} ${TAB_KEYWORDS[t.id]}`,
  }));
  const settings: SearchEntry[] = SETTINGS_ORDER.map((p) => ({
    id: `p:${p}`,
    kind: 'settings',
    label: `${PAGES[p].label} settings`,
    hint: `Settings › ${SETTINGS_GROUPS.find((g) => g.pages.includes(p))?.label ?? ''}`,
    keywords: `settings ${PAGES[p].blurb}`,
  }));
  return [...sections, ...settings, ...ACTIONS];
}

const ICON = {
  section: ArrowRight,
  settings: Settings2,
  action: Zap,
  note: StickyNote,
  list: List,
  item: CheckSquare,
  goal: Target,
  memory: Brain,
  task: Bot,
  project: FolderKanban,
  chat: MessageSquare,
  game: Gamepad2,
  mod: Puzzle,
} as const;

type Row = SearchEntry | DataHit;
const isData = (e: Row): e is DataHit => 'open' in e;

/** Ctrl+K (EXPANSION-PLAN.md, Stage C): go to any section or settings page, run a quick action,
 *  or search every setting. Arrow keys to choose, Enter to go, Esc to close. */
export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const all = useMemo(entries, []);
  // Your data (notes, lists, goals, memories, work, chats, games, mods), from the index in main.
  const [data, setData] = useState<{ q: string; hits: DataHit[] }>({ q: '', hits: [] });
  const asked = useRef(0);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setSel(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const trimmed = q.trim();
  useEffect(() => {
    if (!open || trimmed.length < 2) return;
    const n = ++asked.current;
    const t = setTimeout(() => {
      void window.arc.search
        .query(trimmed)
        .then((hits) => {
          // Only the newest answer counts (an older, slower one must not replace it).
          if (n === asked.current) setData({ q: trimmed, hits: hits.slice(0, 8) });
        })
        .catch(() => undefined);
    }, 150);
    return () => clearTimeout(t);
  }, [open, trimmed]);
  const results: SearchEntry[] = trimmed
    ? search(trimmed, all, 10)
    : [
        ...all.filter((e) => e.kind === 'action').slice(0, 4),
        ...all.filter((e) => e.kind === 'section').slice(0, 6),
      ];
  // Always offer searching every setting for what was typed.
  const settingsSearch: SearchEntry | null =
    trimmed.length >= 2
      ? {
          id: 'q:settings',
          kind: 'settings',
          label: `Search all settings for “${trimmed}”`,
          hint: 'Settings',
          keywords: '',
        }
      : null;
  const found = trimmed.length >= 2 && data.q === trimmed ? data.hits : [];
  const list: Row[] = [...results, ...found, ...(settingsSearch ? [settingsSearch] : [])];

  if (!open) return null;
  const close = (): void => useUiStore.getState().setPaletteOpen(false);
  const run = (e: Row): void => {
    close();
    const ui = useUiStore.getState();
    // Opening a result only shows it; nothing is run or changed.
    if (isData(e)) {
      ui.setTab(e.open.tab as TabId);
      if (e.kind === 'chat' && e.open.ref)
        void useConversationStore.getState().openChat(e.open.ref);
    } else if (e.id === 'q:settings') ui.openSettings(undefined, trimmed);
    else if (e.id.startsWith('s:')) ui.setTab(e.id.slice(2) as TabId);
    else if (e.id.startsWith('p:')) ui.openSettings(e.id.slice(2) as SettingsTab);
    else void ACTIONS.find((a) => a.id === e.id)?.run();
  };
  const active = list[Math.min(sel, list.length - 1)];

  return (
    <div
      className="no-drag fixed inset-0 z-[90] flex justify-center bg-void/60 px-4 pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search Alton"
        className="hud-panel flex max-h-[60vh] w-full max-w-xl flex-col overflow-hidden"
      >
        <label className="flex items-center gap-2 border-b border-line/60 px-4">
          <Search size={15} className="shrink-0 text-text-muted" aria-hidden />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={active ? `pal-${active.id}` : undefined}
            aria-label="Search Alton and your data"
            value={q}
            placeholder="Search sections, settings, notes, lists, chats, mods…"
            spellCheck={false}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                close();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, list.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              } else if (e.key === 'Enter' && active) {
                e.preventDefault();
                run(active);
              }
            }}
            className="h-12 w-full bg-transparent text-[14px] text-text-primary placeholder:text-text-muted/70 focus:outline-none"
          />
          <kbd className="font-mono text-[10px] text-text-muted">Esc</kbd>
        </label>
        <ul id="palette-list" role="listbox" aria-label="Results" className="overflow-y-auto p-1.5">
          {list.map((e, i) => {
            const Icon = ICON[e.kind];
            const on = active?.id === e.id;
            return (
              <li
                key={e.id}
                id={`pal-${e.id}`}
                role="option"
                aria-selected={on}
                onMouseEnter={() => setSel(i)}
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  run(e);
                }}
                className={`flex cursor-pointer items-center gap-3 rounded-[7px] px-3 py-2 text-[13px] ${on ? 'bg-accent/[0.14] text-ice' : 'text-text-primary'}`}
              >
                <Icon size={14} className={on ? 'text-accent' : 'text-text-muted'} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{e.label}</span>
                <span className="max-w-[45%] shrink-0 truncate text-[11px] text-text-muted">
                  {isData(e) ? e.hint || DATA_KIND_LABEL[e.kind] : e.hint}
                </span>
              </li>
            );
          })}
          {!list.length && (
            <li className="px-3 py-6 text-center text-[13px] text-text-muted">
              Nothing matches. Try another word, like “lights”, “shopping” or a mod’s name.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
