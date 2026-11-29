/* The orbit layout (EXPANSION-PLAN.md, stage X: the owner's pick, "Mix" in LAYOUT-OPTIONS.md).
 *  - Home: the live core with sections as moons on an orbit; point at one and it locks on.
 *  - Inside a section: a strip of sections along the top (Q/E or arrows slide, Esc goes home),
 *    the core keeps watch in the corner with Alton's last words.
 *  - Readouts float as annotations; the voice input waits at the bottom.
 * It follows Alton's normal section state (useUiStore.tab), so voice, Ctrl+K, Ctrl+number and
 * every other way of changing section keep working. Home ('overview') is the orbit; the old
 * Home panels live on as "Today". */
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Gamepad2,
  Gauge,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  MessagesSquare,
  NotebookPen,
  Settings2,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from 'react';
import { CoreDisplay } from '@renderer/components/core/CoreDisplay';
import { useApprovalStore } from '@renderer/components/hud/ApprovalCards';
import { DownloadChip } from '@renderer/components/hud/DownloadChip';
import { GamingChip } from '@renderer/components/hud/GamingChip';
import { OpenMicChip } from '@renderer/components/hud/OpenMicChip';
import { Palette } from '@renderer/components/hud/Palette';
import { SpendChip } from '@renderer/components/hud/SpendChip';
import { StatusBar } from '@renderer/components/hud/StatusBar';
import { useSectionShortcuts } from '@renderer/components/hud/TabBar';
import { TimerChip } from '@renderer/components/hud/TimerChip';
import { UpdateChip } from '@renderer/components/hud/UpdateChip';
import { WindowControls } from '@renderer/components/hud/WindowControls';
import { CommandInput } from '@renderer/components/input/CommandInput';
import { TABS } from '@renderer/components/tabs/registry';
import { WeatherChip } from '@renderer/components/weather/WeatherChip';
import { useClock } from '@renderer/hooks/useClock';
import { fmtClock } from '@renderer/lib/format';
import { NAV_GROUPS, navLabel } from '@renderer/lib/navigation';
import { readAudioLevel, useAssistantStore } from '@renderer/stores/assistantStore';
import { useConversationStore } from '@renderer/stores/conversationStore';
import { useMediaStore } from '@renderer/stores/mediaStore';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { useSystemStore } from '@renderer/stores/systemStore';
import { useUiStore, type TabId } from '@renderer/stores/uiStore';
import { useWeatherStore } from '@renderer/stores/weatherStore';
import { describeWeather } from '@shared/weather';
import { workSummary, type WorkState } from '@shared/work';

/** Keeps labels readable over bright backgrounds (Event Horizon's disc and so on). */
const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_12px_rgb(0_0_0/.9)]';

/** 'today' is Home's panels (tab 'overview' while the orbit isn't showing). */
type Place = TabId | 'today';

interface Moon {
  id: string;
  to: Place | 'settings';
  label: string;
  Icon: LucideIcon;
}
const MOONS: Moon[] = [
  { id: 'today', to: 'today', label: 'Today', Icon: LayoutDashboard },
  { id: 'chat', to: 'chat', label: 'Chat', Icon: MessagesSquare },
  { id: 'work', to: 'agents', label: 'Work', Icon: Bot },
  { id: 'life', to: 'notes', label: 'Life', Icon: NotebookPen },
  { id: 'pc', to: 'system', label: 'PC', Icon: Gauge },
  { id: 'lights', to: 'lights', label: 'Lights', Icon: Lightbulb },
  { id: 'games', to: 'mods', label: 'Games', Icon: Gamepad2 },
  { id: 'tasks', to: 'tasks', label: 'Tasks', Icon: ListChecks },
  { id: 'settings', to: 'settings', label: 'Settings', Icon: Settings2 },
];

/** The strip's groups (the sidebar's, with Home as "Today"). */
const GROUPS = NAV_GROUPS.map((g) => ({
  id: g.id,
  label:
    g.id === 'home' ? 'Today' : g.id === 'assistant' ? 'Chat' : g.id === 'work' ? 'Work' : g.label,
  items: g.items.map((t): Place => (t === 'overview' ? 'today' : t)),
}));
/** Every place in strip order (Q/E walks through these). */
export const ORBIT_ORDER: Place[] = GROUPS.flatMap((g) => g.items);

const placeLabel = (p: Place): string => {
  if (p === 'today') return 'Today';
  return navLabel(p, TABS.find((t) => t.id === p)?.label ?? p);
};

/* ── Small hooks ───────────────────────────────────────────────────────────────────────── */

function useSize<T extends HTMLElement>(): [RefObject<T>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

function useNarrow(): boolean {
  const [n, setN] = useState(() => window.innerWidth < 640);
  useEffect(() => {
    const f = (): void => setN(window.innerWidth < 640);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return n;
}

function useWork(): WorkState | null {
  const [w, setW] = useState<WorkState | null>(null);
  useEffect(() => {
    const load = (): void =>
      void window.arc.work
        ?.state()
        .then(setW)
        .catch(() => undefined);
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  return w;
}

function useReadouts(): Record<string, string> {
  const stats = useSystemStore((s) => s.stats);
  const work = useWork();
  const sum = work ? workSummary(work) : null;
  return {
    today: 'Timers, agenda, inbox',
    chat: 'Ask anything',
    work: sum
      ? sum.running
        ? `${sum.running} running`
        : sum.queued
          ? `${sum.queued} queued`
          : 'All quiet'
      : '',
    life: 'Notes & lists',
    pc: stats ? `${Math.round(stats.cpu.load)}% CPU` : '',
    lights: 'Colour & effects',
    games: 'Mods & library',
    tasks: 'What’s running',
  };
}

interface Reading {
  label: string;
  value: string;
  sub?: string;
}
function useAmbient(): Reading[] {
  const stats = useSystemStore((s) => s.stats);
  const weather = useWeatherStore((s) => s.data);
  const media = useMediaStore((s) => s.now);
  const out: Reading[] = [];
  if (stats)
    out.push({
      label: 'PC',
      value: `${Math.round(stats.cpu.load)}%`,
      sub: `GPU ${stats.gpu?.load != null ? Math.round(stats.gpu.load) : '–'}% · RAM ${Math.round((stats.memory.used / Math.max(1, stats.memory.total)) * 100)}%`,
    });
  if (media?.title)
    out.push({ label: 'Playing', value: media.title.slice(0, 28), sub: media.artist });
  if (weather)
    out.push({
      label: weather.place.name,
      value: `${Math.round(weather.current.temp)}°`,
      sub: describeWeather(weather.current.code, weather.current.isDay).label,
    });
  return out;
}

const typing = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement | null;
  return (
    !!t &&
    (t.tagName === 'INPUT' ||
      t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' ||
      t.isContentEditable)
  );
};
/** A dialog, Settings or the Ctrl+K search is open: keys belong to it. */
const busy = (): boolean => {
  const ui = useUiStore.getState();
  return (
    ui.settingsOpen ||
    ui.paletteOpen ||
    !!document.querySelector('[role="dialog"],[role="alertdialog"],[aria-modal="true"]')
  );
};

/* ── Pieces ────────────────────────────────────────────────────────────────────────────── */

function LiveCore() {
  const stats = useSystemStore((s) => s.stats);
  const { state, stateDetail } = useAssistantStore();
  const theme = useSettingsStore((s) => s.settings.theme);
  const name = useSettingsStore((s) => s.settings.assistantName);
  return (
    <CoreDisplay
      state={state}
      stateDetail={stateDetail}
      getLevel={readAudioLevel}
      themeKey={theme}
      label="System load"
      value={stats?.cpu.load ?? 0}
      unit="%"
      sub=""
      ringText={`${name.toUpperCase()} // `}
      compact
    />
  );
}

/** Alton's last words as subtitles (what you said, smaller, above). */
function Subtitles({ max }: { max: number }) {
  const msgs = useConversationStore((s) => s.messages);
  const last = msgs.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-max);
  return (
    <div className="pointer-events-none space-y-1 text-center">
      {last.map((m) => (
        <p
          key={m.id}
          className={
            m.role === 'user'
              ? `line-clamp-1 text-[13px] text-text-muted ${HALO}`
              : `mx-auto line-clamp-3 max-w-[760px] font-alt text-[19px] leading-snug text-ice ${HALO}`
          }
        >
          {m.role === 'user' ? `You: ${m.text}` : m.text}
        </p>
      ))}
    </div>
  );
}

function Annotation({ label, value, sub, side }: Reading & { side: 'left' | 'right' }) {
  return (
    <div
      className={`pointer-events-none flex items-center gap-3 ${side === 'right' ? 'flex-row-reverse text-right' : ''}`}
    >
      <div>
        <div className={`font-mono text-[10px] uppercase tracking-[0.22em] text-accent ${HALO}`}>
          {label}
        </div>
        <div className={`font-alt text-[22px] font-light leading-tight text-ice ${HALO}`}>
          {value}
        </div>
        {sub ? (
          <div className={`max-w-[220px] truncate text-[12px] text-ice/70 ${HALO}`}>{sub}</div>
        ) : null}
      </div>
      <span className="flex items-center" aria-hidden>
        <span className="h-px w-12 bg-gradient-to-r from-accent/10 to-accent/50" />
        <span className="h-1.5 w-1.5 rounded-full bg-accent/70 shadow-[0_0_8px_rgb(var(--accent))]" />
      </span>
    </div>
  );
}

function TopStrip({ maximized, children }: { maximized: boolean; children?: ReactNode }) {
  const now = useClock();
  const name = useSettingsStore((s) => s.settings.assistantName);
  const narrow = useNarrow();
  return (
    <header
      className="drag relative z-20 flex h-11 shrink-0 items-center gap-5 pl-5"
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget) window.arc.window.toggleMaximize();
      }}
    >
      <span className={`font-display text-[13px] uppercase tracking-[0.4em] text-ice ${HALO}`}>
        {name}
      </span>
      <span
        className={`numeric whitespace-nowrap text-[15px] font-light text-ice ${HALO}`}
        aria-label="Current time"
      >
        {fmtClock(now)}
        {!narrow && (
          <span className="ml-2 text-[11px] text-text-muted">
            {now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
          </span>
        )}
      </span>
      {children}
      <div className="ml-auto flex items-center gap-5">
        <UpdateChip />
        {!narrow && (
          <>
            <OpenMicChip />
            <GamingChip />
            <DownloadChip />
            <WeatherChip />
            <TimerChip />
            <SpendChip />
            <Palette />
          </>
        )}
        <div className="self-start">
          <WindowControls maximized={maximized} />
        </div>
      </div>
    </header>
  );
}

/* ── Home: the orbit ───────────────────────────────────────────────────────────────────── */

function OrbitHome({ onMoon, narrow }: { onMoon(m: Moon): void; narrow: boolean }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const [focus, setFocus] = useState<number | null>(null);
  const read = useReadouts();
  const ambient = useAmbient();
  const waiting = useApprovalStore((s) => s.items.length);

  const side = Math.min(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const R = side * (narrow ? 0.4 : 0.41);
  const coreR = side * (narrow ? 0.2 : 0.25);
  const pos = (i: number): { x: number; y: number; a: number } => {
    const a = (-90 + (i * 360) / MOONS.length) * (Math.PI / 180);
    return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, a };
  };
  const focused = focus != null ? MOONS[focus] : undefined;
  const roomForNotes = !narrow && (w - side) / 2 > 230;

  return (
    <div ref={ref} className="absolute inset-0" data-testid="orbit-home">
      {side > 0 && (
        <>
          <svg className="pointer-events-none absolute inset-0" width={w} height={h} aria-hidden>
            <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgb(var(--accent) / 0.22)" />
            <g
              className="animate-[spin_160s_linear_infinite] motion-reduce:animate-none"
              style={{ transformOrigin: `${cx}px ${cy}px` }}
            >
              <circle
                cx={cx}
                cy={cy}
                r={R + 22}
                fill="none"
                stroke="rgb(var(--accent) / 0.16)"
                strokeDasharray="2 10"
              />
            </g>
            {Array.from({ length: 96 }, (_, t) => {
              const a = ((t * 360) / 96) * (Math.PI / 180);
              const r1 = R - 8;
              const r2 = R - (t % 8 === 0 ? 16 : 11);
              return (
                <line
                  key={t}
                  x1={cx + Math.cos(a) * r1}
                  y1={cy + Math.sin(a) * r1}
                  x2={cx + Math.cos(a) * r2}
                  y2={cy + Math.sin(a) * r2}
                  stroke="rgb(var(--accent) / 0.18)"
                />
              );
            })}
            {MOONS.map((m, i) => {
              const p = pos(i);
              const on = focus === i;
              return (
                <line
                  key={m.id}
                  x1={cx + Math.cos(p.a) * coreR}
                  y1={cy + Math.sin(p.a) * coreR}
                  x2={cx + Math.cos(p.a) * (R - 30)}
                  y2={cy + Math.sin(p.a) * (R - 30)}
                  stroke={`rgb(var(--accent) / ${on ? 0.8 : 0.08})`}
                  strokeWidth={on ? 1.5 : 1}
                  strokeDasharray={on ? undefined : '3 6'}
                  style={{ transition: 'stroke 200ms' }}
                />
              );
            })}
          </svg>

          <div
            className="absolute"
            style={{ left: cx - coreR, top: cy - coreR, width: coreR * 2, height: coreR * 2 }}
          >
            <LiveCore />
          </div>

          <div
            className="pointer-events-none absolute -translate-x-1/2 text-center"
            style={{ left: cx, top: cy + coreR + 6, width: R * 1.4 }}
            aria-hidden
          >
            {focused && (
              <span
                className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}
              >
                {focused.label}
                {read[focused.id] ? ` · ${read[focused.id]}` : ''}
              </span>
            )}
          </div>

          {MOONS.map((m, i) => {
            const p = pos(i);
            const badge = m.id === 'work' ? waiting : 0;
            const small = m.id === 'settings';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onMoon(m)}
                onMouseEnter={() => setFocus(i)}
                onMouseLeave={() => setFocus(null)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus(null)}
                aria-label={`${m.label}${read[m.id] ? `: ${read[m.id]}` : ''}${badge ? `, ${badge} waiting for your OK` : ''} (key ${i + 1})`}
                className="no-drag group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 outline-none"
                style={{ left: p.x, top: p.y }}
              >
                <span
                  className={`relative flex items-center justify-center rounded-full border bg-void/50 text-accent backdrop-blur-sm transition duration-200 group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transition-none ${
                    small ? 'h-9 w-9' : narrow ? 'h-11 w-11' : 'h-14 w-14'
                  } ${
                    focus === i
                      ? 'border-accent shadow-[0_0_32px_rgb(var(--accent)/0.55)]'
                      : 'border-accent/40 shadow-[0_0_20px_rgb(var(--accent)/0.2)]'
                  }`}
                >
                  <m.Icon size={small ? 16 : narrow ? 18 : 22} strokeWidth={1.5} aria-hidden />
                  {badge > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1 text-[11px] font-semibold text-void">
                      {badge}
                    </span>
                  )}
                  {focus === i && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -inset-2 rounded-full border border-dashed border-accent/60 motion-safe:animate-[spin_6s_linear_infinite]"
                    />
                  )}
                </span>
                {!small && (
                  <>
                    <span
                      className={`whitespace-nowrap font-display text-[11px] uppercase tracking-[0.25em] text-ice ${HALO}`}
                    >
                      {m.label}
                    </span>
                    {!narrow && read[m.id] && (
                      <span className={`whitespace-nowrap text-[11px] text-ice/70 ${HALO}`}>
                        {read[m.id]}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}

          {roomForNotes ? (
            <>
              <div
                className="absolute flex flex-col justify-center gap-8"
                style={{ right: cx + R + 46, top: 0, bottom: 0 }}
              >
                {ambient.slice(0, 2).map((a) => (
                  <Annotation key={a.label} {...a} side="left" />
                ))}
              </div>
              <div
                className="absolute flex flex-col justify-center gap-8"
                style={{ left: cx + R + 46, top: 0, bottom: 0 }}
              >
                {waiting > 0 && (
                  <Annotation
                    label="Needs you"
                    value={`${waiting} waiting`}
                    sub="Answer on the card"
                    side="right"
                  />
                )}
                {ambient.slice(2).map((a) => (
                  <Annotation key={a.label} {...a} side="right" />
                ))}
              </div>
            </>
          ) : (
            <div
              className={`pointer-events-none absolute inset-x-0 flex justify-center gap-6 text-center text-[12px] text-ice/80 ${HALO}`}
              style={{ top: Math.min(h - 20, cy + R + 44) }}
            >
              {waiting > 0 && <span className="text-amber">{waiting} need you</span>}
              {ambient.slice(0, 2).map((a) => (
                <span key={a.label}>
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
                    {a.label}
                  </span>{' '}
                  {a.value}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ── Inside: the strip ─────────────────────────────────────────────────────────────────── */

function SectionStrip({ place, go }: { place: Place; go(p: Place | null): void }) {
  const ref = useRef<HTMLElement>(null);
  const group = GROUPS.find((g) => g.items.includes(place)) ?? GROUPS[0];
  useEffect(() => {
    ref.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [place]);
  const fade =
    '[mask-image:linear-gradient(90deg,transparent,black_20px,black_calc(100%-20px),transparent)] [scrollbar-width:none]';
  return (
    <div className="min-w-0">
      <nav
        ref={ref}
        aria-label="Sections"
        className={`no-drag flex items-center gap-1 overflow-x-auto px-2 ${fade}`}
      >
        <button
          type="button"
          onClick={() => go(null)}
          className="whitespace-nowrap px-3 py-1 font-display text-[12px] uppercase tracking-[0.3em] text-text-muted hover:text-ice"
        >
          Orbit
        </button>
        <kbd
          className="mx-1 rounded border border-line px-1.5 font-mono text-[10px] text-text-muted"
          title="Q: previous section"
        >
          Q
        </kbd>
        {GROUPS.map((g) => {
          const on = g.id === group?.id;
          const first = g.items[0];
          return (
            <button
              key={g.id}
              type="button"
              aria-current={on ? 'page' : undefined}
              onClick={() => first && go(on ? place : first)}
              className={`relative whitespace-nowrap px-3 py-1 font-display text-[12px] uppercase tracking-[0.3em] transition ${
                on
                  ? `text-ice ${HALO} [text-shadow:0_0_14px_rgb(var(--accent)/.8)]`
                  : 'text-text-muted hover:text-ice'
              }`}
            >
              {g.label}
              {on && (
                <motion.span
                  layoutId="orbit-strip-bar"
                  className="absolute inset-x-3 -bottom-0.5 h-px bg-accent shadow-[0_0_8px_rgb(var(--accent))]"
                />
              )}
            </button>
          );
        })}
        <kbd
          className="mx-1 rounded border border-line px-1.5 font-mono text-[10px] text-text-muted"
          title="E: next section"
        >
          E
        </kbd>
      </nav>
      {group && group.items.length > 1 && (
        <nav
          aria-label={`${group.label} pages`}
          className={`no-drag mt-1 flex gap-1 overflow-x-auto px-2 ${fade}`}
        >
          {group.items.map((p) => (
            <button
              key={p}
              type="button"
              aria-current={p === place ? 'page' : undefined}
              onClick={() => go(p)}
              className={`whitespace-nowrap rounded-full px-3 py-0.5 text-[12px] transition ${
                p === place ? 'bg-accent/15 text-ice' : 'text-text-muted hover:text-ice'
              }`}
            >
              {placeLabel(p)}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/* ── The shell ─────────────────────────────────────────────────────────────────────────── */

export function OrbitShell({
  views,
  today: Today,
  maximized,
}: {
  views: Record<TabId, ComponentType>;
  /** Home's panels without the big core. */
  today: ComponentType;
  maximized: boolean;
}) {
  const tab = useUiStore((s) => s.tab);
  const [showToday, setShowToday] = useState(false);
  const [dir, setDir] = useState(1);
  const narrow = useNarrow();
  const name = useSettingsStore((s) => s.settings.assistantName);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  useSectionShortcuts();

  // Leaving Home by any route (voice, Ctrl+K…) closes Today.
  useEffect(() => {
    if (tab !== 'overview') setShowToday(false);
  }, [tab]);

  const place: Place | null = tab === 'overview' ? (showToday ? 'today' : null) : tab;

  const go = useCallback(
    (p: Place | null) => {
      const from = place == null ? -1 : ORBIT_ORDER.indexOf(place);
      const to = p == null ? -1 : ORBIT_ORDER.indexOf(p);
      setDir(to >= from ? 1 : -1);
      if (p == null) {
        setShowToday(false);
        useUiStore.getState().setTab('overview');
      } else if (p === 'today') {
        useUiStore.getState().setTab('overview');
        setShowToday(true);
      } else useUiStore.getState().setTab(p);
    },
    [place],
  );
  const onMoon = useCallback(
    (m: Moon) => (m.to === 'settings' ? useUiStore.getState().openSettings() : go(m.to)),
    [go],
  );
  const step = useCallback(
    (d: 1 | -1) => {
      if (place == null) return;
      const i = ORBIT_ORDER.indexOf(place);
      const next = ORBIT_ORDER[Math.max(0, Math.min(ORBIT_ORDER.length - 1, i + d))];
      if (next && next !== place) go(next);
    },
    [place, go],
  );

  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || typing(e) || busy()) return;
      if (place == null) {
        const n = Number(e.key);
        const m = n >= 1 ? MOONS[n - 1] : undefined;
        if (m) {
          e.preventDefault();
          onMoon(m);
        }
        return;
      }
      if (e.key === 'Escape') return go(null);
      const key = e.key.toLowerCase();
      if (key === 'e' || e.key === 'ArrowRight') step(1);
      if (key === 'q' || e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [place, go, step, onMoon]);

  const View: ComponentType | null =
    place == null ? null : place === 'today' ? Today : (views[place] ?? null);

  return (
    <div className="relative z-10 flex min-h-0 flex-1 flex-col">
      <TopStrip maximized={maximized} />
      <h1 className="sr-only">
        {name}: {place == null ? 'Orbit' : placeLabel(place)}
      </h1>

      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          {place == null || !View ? (
            <motion.div
              key="home"
              className="absolute inset-0"
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.25 }}
            >
              <OrbitHome onMoon={onMoon} narrow={narrow} />
            </motion.div>
          ) : (
            <motion.div
              key="inside"
              className={`absolute inset-0 flex ${narrow ? 'flex-col' : ''}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div
                className={`relative shrink-0 ${narrow ? 'flex h-16 items-center gap-2 px-2' : 'flex w-[220px] flex-col items-center pt-1'}`}
              >
                <button
                  type="button"
                  onClick={() => go(null)}
                  aria-label="Back to the orbit (Esc)"
                  title="Back to the orbit (Esc)"
                  className={`no-drag relative shrink-0 ${narrow ? 'h-14 w-14' : 'h-[180px] w-[180px]'}`}
                >
                  <LiveCore />
                </button>
                {narrow ? (
                  <div className="min-w-0 flex-1">
                    <SectionStrip place={place} go={go} />
                  </div>
                ) : (
                  <div className="mt-3 w-full px-5">
                    <Subtitles max={1} />
                  </div>
                )}
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col pb-1 pr-4">
                {!narrow && (
                  <div className="flex items-start pb-2">
                    <SectionStrip place={place} go={go} />
                    <button
                      type="button"
                      onClick={() => go(null)}
                      aria-label="Close section (Esc)"
                      className="no-drag ml-auto mt-0.5 shrink-0 rounded-full p-1.5 text-text-muted hover:bg-accent/10 hover:text-accent"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
                <div
                  id="tab-panel"
                  className={`relative min-h-0 flex-1 ${narrow ? 'px-1' : ''}`}
                  onTouchStart={(e) => {
                    const t = e.touches[0];
                    if (t) swipe.current = { x: t.clientX, y: t.clientY };
                  }}
                  onTouchEnd={(e) => {
                    const t = e.changedTouches[0];
                    const s0 = swipe.current;
                    swipe.current = null;
                    if (!t || !s0) return;
                    const dx = t.clientX - s0.x;
                    if (Math.abs(dx) < 70 || Math.abs(t.clientY - s0.y) > 50) return;
                    step(dx < 0 ? 1 : -1);
                  }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.section
                      key={place}
                      aria-label={placeLabel(place)}
                      className={`no-drag flex h-full min-h-0 flex-col ${
                        // Today floats straight on the background; other sections sit on glass.
                        place === 'today'
                          ? ''
                          : 'rounded-[18px] border-t border-accent/40 bg-void/45 shadow-[0_0_60px_rgb(var(--accent)/0.12)] backdrop-blur-md'
                      }`}
                      initial={{ opacity: 0, x: 50 * dir }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -50 * dir }}
                      transition={{ duration: 0.2 }}
                    >
                      <div className="min-h-0 flex-1 overflow-auto p-4">
                        <View />
                      </div>
                    </motion.section>
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="no-drag relative z-10 mx-auto w-[min(720px,92%)] pb-3 pt-2">
        {(place == null || narrow) && <Subtitles max={narrow ? 1 : 2} />}
        {/* Chat has its own input */}
        {place !== 'chat' && (
          <div className="mt-2 opacity-80 transition focus-within:opacity-100 hover:opacity-100">
            <CommandInput assistantName={name} compact />
          </div>
        )}
      </div>
      {place != null && !narrow && <StatusBar />}
    </div>
  );
}
