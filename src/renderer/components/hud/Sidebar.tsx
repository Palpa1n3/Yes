import { ChevronsLeft, ChevronsRight, Search, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TABS } from '@renderer/components/tabs/registry';
import { NAV_GROUPS, navLabel } from '@renderer/lib/navigation';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { useUiStore } from '@renderer/stores/uiStore';

/** Below this width the sidebar shows icons only unless expanded. */
const NARROW = '(max-width: 1359px)';

/** The sidebar (EXPANSION-PLAN.md, Stage C): every section grouped (Home, Assistant, Alton's
 *  work, Life, PC, Games), collapsible to icons, with search and settings at the bottom.
 *  Arrow keys move between sections. */
export function Sidebar() {
  const tab = useUiStore((s) => s.tab);
  const saved = useSettingsStore((s) => s.settings.sidebarCollapsed);
  const update = useSettingsStore((s) => s.update);
  // Narrow windows get icons only, so the content keeps its room (the button still expands it).
  const [narrow, setNarrow] = useState(
    () => typeof matchMedia === 'function' && matchMedia(NARROW).matches,
  );
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(NARROW);
    const on = (): void => {
      setNarrow(mq.matches);
      setPeek(false);
    };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const collapsed = narrow ? !peek : saved;
  const byId = new Map(TABS.map((t) => [t.id, t]));
  const order = NAV_GROUPS.flatMap((g) => g.items);

  const go = (id: (typeof order)[number]): void => {
    useUiStore.getState().setTab(id);
  };

  return (
    <nav
      aria-label="Sections"
      className={`no-drag relative z-10 flex shrink-0 flex-col border-r border-line/60 bg-void/40 py-2 transition-[width] duration-200 motion-reduce:transition-none ${collapsed ? 'w-14' : 'w-52'}`}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const i = order.indexOf(tab);
        const next = order[(i + (e.key === 'ArrowDown' ? 1 : order.length - 1)) % order.length];
        if (!next) return;
        e.preventDefault();
        go(next);
        requestAnimationFrame(() => document.getElementById(`nav-${next}`)?.focus());
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2">
        {NAV_GROUPS.map((g) => (
          <div key={g.id} className="mb-1.5" role="group" aria-label={g.label}>
            {collapsed ? (
              <div className="mx-2 my-1.5 h-px bg-line/50" aria-hidden />
            ) : (
              <p className="micro-label px-2 pb-0.5 pt-2">{g.label}</p>
            )}
            {g.items.map((id) => {
              const t = byId.get(id);
              if (!t) return null;
              const Icon = t.icon;
              const label = navLabel(id, t.label);
              const active = tab === id;
              return (
                <button
                  key={id}
                  id={`nav-${id}`}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  title={collapsed ? label : undefined}
                  onClick={() => go(id)}
                  className={`group relative flex w-full items-center gap-2.5 rounded-[7px] px-2 py-1.5 text-left text-[13px] transition-colors ${
                    active
                      ? 'bg-accent/[0.14] text-ice'
                      : 'text-text-muted hover:bg-accent/[0.06] hover:text-text-primary'
                  } ${collapsed ? 'justify-center' : ''}`}
                >
                  {active && (
                    <span
                      className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-accent"
                      aria-hidden
                    />
                  )}
                  <Icon
                    size={16}
                    strokeWidth={1.5}
                    className={active ? 'shrink-0 text-accent' : 'shrink-0 group-hover:text-accent'}
                    aria-hidden
                  />
                  {collapsed ? (
                    <span className="sr-only">{label}</span>
                  ) : (
                    <span className="truncate">{label}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-1 space-y-0.5 border-t border-line/50 px-2 pt-2">
        {[
          {
            key: 'search',
            label: 'Search',
            hint: 'Ctrl+K',
            Icon: Search,
            onClick: () => useUiStore.getState().setPaletteOpen(true),
          },
          {
            key: 'settings',
            label: 'Settings',
            hint: 'Ctrl+,',
            Icon: Settings2,
            onClick: () => useUiStore.getState().openSettings(),
          },
          {
            key: 'collapse',
            label: collapsed ? 'Expand sidebar' : 'Collapse sidebar',
            hint: '',
            Icon: collapsed ? ChevronsRight : ChevronsLeft,
            onClick: () => (narrow ? setPeek(!peek) : void update({ sidebarCollapsed: !saved })),
          },
        ].map((b) => (
          <button
            key={b.key}
            type="button"
            title={collapsed ? `${b.label}${b.hint ? ` (${b.hint})` : ''}` : undefined}
            aria-label={b.label}
            onClick={b.onClick}
            className={`flex w-full items-center gap-2.5 rounded-[7px] px-2 py-1.5 text-[12px] text-text-muted transition-colors hover:bg-accent/[0.06] hover:text-text-primary ${collapsed ? 'justify-center' : ''}`}
          >
            <b.Icon size={15} strokeWidth={1.5} aria-hidden className="shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 truncate">{b.label}</span>
                {b.hint ? (
                  <kbd className="font-mono text-[10px] text-text-muted/80">{b.hint}</kbd>
                ) : null}
              </>
            )}
          </button>
        ))}
      </div>
    </nav>
  );
}
