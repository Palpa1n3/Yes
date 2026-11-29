/* Layout lab (EXPANSION-PLAN.md, Stage X): three layout prototypes built from Alton's real
 * parts (its backdrop, its live core, its real screens and data), so the owner can judge the
 * layout, not a mock-up. Dev copy only: switched on by a hidden localStorage key
 * ("altonLayoutLab"); the installed app never sets it, so it's untouched. */
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Gamepad2,
  Gauge,
  Lightbulb,
  ListChecks,
  MessagesSquare,
  NotebookPen,
  Settings2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { CoreDisplay } from '@renderer/components/core/CoreDisplay';
import { useApprovalStore } from '@renderer/components/hud/ApprovalCards';
import { WindowControls } from '@renderer/components/hud/WindowControls';
import { CommandInput } from '@renderer/components/input/CommandInput';
import { useClock } from '@renderer/hooks/useClock';
import { fmtClock } from '@renderer/lib/format';
import { readAudioLevel, useAssistantStore } from '@renderer/stores/assistantStore';
import { useConversationStore } from '@renderer/stores/conversationStore';
import { useMediaStore } from '@renderer/stores/mediaStore';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { useSystemStore } from '@renderer/stores/systemStore';
import { useUiStore, type TabId } from '@renderer/stores/uiStore';
import { useWeatherStore } from '@renderer/stores/weatherStore';
import { describeWeather } from '@shared/weather';
import { workSummary, type WorkState } from '@shared/work';
import { Mix } from './MixLayout';

export type LabKind = 'mix' | 'orbit' | 'horizon' | 'presence';
const KEY = 'altonLayoutLab';

/** Which prototype is switched on (null: the normal app). */
export function labLayout(): LabKind | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'mix' || v === 'orbit' || v === 'horizon' || v === 'presence' ? v : null;
  } catch {
    return null;
  }
}
function setLab(v: LabKind | null): void {
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  location.reload();
}

/* ── Live data the layouts share ───────────────────────────────────────────────────────── */

function useWork(): WorkState | null {
  const [w, setW] = useState<WorkState | null>(null);
  useEffect(() => {
    const load = (): void =>
      void window.arc.work
        .state()
        .then(setW)
        .catch(() => undefined);
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  return w;
}
function useNextShift(): string {
  const [s, setS] = useState('');
  useEffect(() => {
    void window.arc.notes
      .shifts()
      .then((list) => {
        const n = list.find((x) => new Date(x.start).getTime() > Date.now());
        if (n)
          setS(
            `${new Date(n.start).toLocaleDateString([], { weekday: 'short' })} ${n.start.slice(11, 16)}`,
          );
      })
      .catch(() => undefined);
  }, []);
  return s;
}

export interface Section {
  id: string;
  tab: TabId | null;
  label: string;
  Icon: LucideIcon;
}
/** The sections every layout offers (each opens Alton's real screen). */
export const SECTIONS: Section[] = [
  { id: 'chat', tab: 'chat', label: 'Chat', Icon: MessagesSquare },
  { id: 'work', tab: 'agents', label: 'Work', Icon: Bot },
  { id: 'life', tab: 'notes', label: 'Life', Icon: NotebookPen },
  { id: 'pc', tab: 'system', label: 'PC', Icon: Gauge },
  { id: 'lights', tab: 'lights', label: 'Lights', Icon: Lightbulb },
  { id: 'games', tab: 'mods', label: 'Games', Icon: Gamepad2 },
  { id: 'tasks', tab: 'tasks', label: 'Tasks', Icon: ListChecks },
];

export function useReadouts(): Record<string, string> {
  const stats = useSystemStore((s) => s.stats);
  const work = useWork();
  const shift = useNextShift();
  const sum = work ? workSummary(work) : null;
  return {
    chat: 'Ask anything',
    work: sum
      ? sum.running
        ? `${sum.running} running`
        : sum.queued
          ? `${sum.queued} queued`
          : 'All quiet'
      : '…',
    life: shift ? `Shift ${shift}` : 'Notes & lists',
    pc: stats ? `${Math.round(stats.cpu.load)}% CPU` : '…',
    lights: 'Colour & effects',
    games: 'Mods & library',
    tasks: 'What’s running',
  };
}

/* ── Shared pieces ────────────────────────────────────────────────────────────────────── */

export function LiveCore({ compact = false }: { compact?: boolean }) {
  const stats = useSystemStore((s) => s.stats);
  const { state, stateDetail } = useAssistantStore();
  const theme = useSettingsStore((s) => s.settings.theme);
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
      ringText="ALTON // "
      compact={compact}
    />
  );
}

/** Alton's last words as film subtitles (and what you said, smaller, above). */
export function Subtitles({ max = 2 }: { max?: number }) {
  const msgs = useConversationStore((s) => s.messages);
  const last = msgs.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-max);
  return (
    <div className="pointer-events-none space-y-1 text-center" aria-live="polite">
      {last.map((m) => (
        <p
          key={m.id}
          className={
            m.role === 'user'
              ? 'text-[13px] text-text-muted'
              : 'mx-auto max-w-[760px] font-alt text-[19px] leading-snug text-ice [text-shadow:0_1px_12px_rgb(0_0_0/.9)]'
          }
        >
          {m.role === 'user' ? `You: ${m.text}` : m.text.slice(0, 260)}
        </p>
      ))}
    </div>
  );
}

/** A real Alton screen, shown as a hologram (glass, no boxed panels around it). */
function Hologram({
  views,
  tab,
  title,
  onClose,
  className = '',
}: {
  views: Record<TabId, ComponentType>;
  tab: TabId;
  title: string;
  onClose(): void;
  className?: string;
}) {
  const View = views[tab];
  useEffect(() => {
    useUiStore.getState().setTab(tab);
    const k = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [tab, onClose]);
  return (
    <motion.section
      initial={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }}
      animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, scale: 0.98, filter: 'blur(4px)' }}
      transition={{ duration: 0.25 }}
      aria-label={title}
      className={`no-drag flex min-h-0 flex-col rounded-[18px] border-t border-accent/40 bg-void/55 shadow-[0_0_60px_rgb(var(--accent)/0.12)] backdrop-blur-md ${className}`}
    >
      <header className="flex items-center gap-3 px-6 pb-2 pt-4">
        <h2 className="font-display text-[13px] uppercase tracking-[0.3em] text-accent">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="ml-auto rounded-full p-1.5 text-text-muted hover:bg-accent/10 hover:text-accent"
        >
          <X size={16} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
        <View />
      </div>
    </motion.section>
  );
}

export function TopStrip({ children }: { children?: ReactNode }) {
  const maximized = false;
  return (
    <div className="drag relative z-20 flex h-10 shrink-0 items-center px-5">
      {children}
      <div className="ml-auto self-start">
        <WindowControls maximized={maximized} />
      </div>
    </div>
  );
}

export function Clock() {
  const now = useClock();
  return (
    <span className="numeric whitespace-nowrap text-[15px] font-light text-ice">
      {fmtClock(now)}{' '}
      <span className="hidden text-[11px] text-text-muted sm:inline">
        {now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
      </span>
    </span>
  );
}

/** True on a phone-width window (the layouts re-arrange themselves). */
export function useNarrow(): boolean {
  const [n, setN] = useState(() => window.innerWidth < 640);
  useEffect(() => {
    const f = (): void => setN(window.innerWidth < 640);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return n;
}

/** Small unboxed readouts floating in space (like a film's HUD annotations). */
function Floating({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="pointer-events-none">
      <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent/80">{label}</div>
      <div className="font-alt text-[22px] font-light leading-tight text-ice [text-shadow:0_1px_10px_rgb(0_0_0/.8)]">
        {value}
      </div>
      {sub ? <div className="text-[12px] text-text-muted">{sub}</div> : null}
    </div>
  );
}

export function useAmbient(): Array<{ label: string; value: string; sub?: string }> {
  const stats = useSystemStore((s) => s.stats);
  const weather = useWeatherStore((s) => s.data);
  const media = useMediaStore((s) => s.now);
  const out: Array<{ label: string; value: string; sub?: string }> = [];
  if (weather)
    out.push({
      label: weather.place.name,
      value: `${Math.round(weather.current.temp)}°`,
      sub: describeWeather(weather.current.code, weather.current.isDay).label,
    });
  if (stats)
    out.push({
      label: 'PC',
      value: `${Math.round(stats.cpu.load)}%`,
      sub: `GPU ${stats.gpu?.load != null ? Math.round(stats.gpu.load) : '–'}% · RAM ${Math.round((stats.memory.used / stats.memory.total) * 100)}%`,
    });
  if (media?.title)
    out.push({ label: 'Playing', value: media.title.slice(0, 26), sub: media.artist });
  return out;
}

function WaitingChip() {
  const n = useApprovalStore((s) => s.items.length);
  if (!n) return null;
  return (
    <span className="rounded-full border border-amber/60 px-3 py-1 text-[12px] text-amber">
      {n} waiting for your OK
    </span>
  );
}

/* ── 1 · Orbit ──────────────────────────────────────────────────────────────────────────── */

function Orbit({ views }: { views: Record<TabId, ComponentType> }) {
  const [open, setOpen] = useState<Section | null>(null);
  const read = useReadouts();
  const ambient = useAmbient();
  const name = useSettingsStore((s) => s.settings.assistantName);
  const narrow = useNarrow();
  return (
    <div className="relative flex h-full flex-col">
      <TopStrip>
        <span className="font-display text-[13px] tracking-[0.4em] text-ice">{name}</span>
        <span className="ml-6">
          <Clock />
        </span>
      </TopStrip>
      <div className="relative min-h-0 flex-1">
        {/* The core and its moons; when a section is open the core moves aside, still alive */}
        <div
          className="absolute transition-all duration-500 ease-in-out motion-reduce:transition-none"
          style={
            open
              ? narrow
                ? { left: '0%', top: '0%', width: '30%', height: '17%' }
                : { left: '2%', top: '2%', width: '26%', height: '42%' }
              : narrow
                ? { left: '6%', top: '2%', width: '88%', height: '88%' }
                : { left: '22%', top: '4%', width: '56%', height: '78%' }
          }
        >
          {narrow && !open ? (
            <div className="absolute inset-[30%]">
              <LiveCore compact />
            </div>
          ) : (
            <LiveCore compact={!!open} />
          )}
          {!open &&
            SECTIONS.map((s, i) => {
              const a = (-90 + (i * 360) / SECTIONS.length) * (Math.PI / 180);
              const x = 50 + Math.cos(a) * (narrow ? 40 : 52);
              const y = 50 + Math.sin(a) * (narrow ? 40 : 47);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setOpen(s)}
                  className="no-drag group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                  style={{ left: `${x}%`, top: `${y}%` }}
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-accent/40 bg-void/40 text-accent shadow-[0_0_24px_rgb(var(--accent)/0.25)] backdrop-blur-sm transition group-hover:scale-110 group-hover:border-accent group-focus-visible:scale-110 motion-reduce:transition-none">
                    <s.Icon size={20} strokeWidth={1.5} aria-hidden />
                  </span>
                  <span className="whitespace-nowrap font-display text-[11px] uppercase tracking-[0.25em] text-ice">
                    {s.label}
                  </span>
                  <span className="whitespace-nowrap text-[11px] text-text-muted">
                    {read[s.id]}
                  </span>
                </button>
              );
            })}
        </div>
        {/* Ambient readouts, unboxed, in the corners */}
        {!open && !narrow && (
          <>
            <div className="absolute left-8 top-6 space-y-6">
              {ambient.slice(0, 2).map((a) => (
                <Floating key={a.label} {...a} />
              ))}
            </div>
            <div className="absolute right-8 top-6 space-y-6 text-right">
              {ambient.slice(2).map((a) => (
                <Floating key={a.label} {...a} />
              ))}
              <WaitingChip />
            </div>
          </>
        )}
        <AnimatePresence>
          {open?.tab && (
            <Hologram
              key={open.id}
              views={views}
              tab={open.tab}
              title={open.label}
              onClose={() => setOpen(null)}
              className={
                narrow
                  ? 'absolute inset-x-1 bottom-2 top-[18%]'
                  : 'absolute bottom-24 left-[29%] right-6 top-2'
              }
            />
          )}
        </AnimatePresence>
      </div>
      <div className="no-drag relative z-10 mx-auto w-[min(760px,92%)] pb-5">
        <Subtitles />
        <div className="mt-3">
          <CommandInput assistantName={name} compact />
        </div>
      </div>
    </div>
  );
}

/* ── 2 · Horizon ────────────────────────────────────────────────────────────────────────── */

function Horizon({ views }: { views: Record<TabId, ComponentType> }) {
  const scenes: Array<{ id: string; label: string; tab: TabId | null }> = [
    { id: 'home', label: 'Home', tab: null },
    ...SECTIONS.map((s) => ({ id: s.id, label: s.label, tab: s.tab })),
  ];
  const [i, setI] = useState(0);
  const read = useReadouts();
  const ambient = useAmbient();
  const name = useSettingsStore((s) => s.settings.assistantName);
  const scene = scenes[i] ?? { id: 'home', label: 'Home', tab: null };
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (
        (e.target as HTMLElement)?.tagName === 'INPUT' ||
        (e.target as HTMLElement)?.tagName === 'TEXTAREA'
      )
        return;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'e')
        setI((x) => Math.min(scenes.length - 1, x + 1));
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'q') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [scenes.length]);
  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <TopStrip>
        <Clock />
      </TopStrip>
      {/* Scene titles, console style */}
      <nav
        aria-label="Scenes"
        className="no-drag relative z-10 flex items-center gap-1 overflow-x-auto px-4 pt-1 [scrollbar-width:none] sm:justify-center"
      >
        <kbd className="mr-3 rounded border border-line px-1.5 font-mono text-[10px] text-text-muted">
          Q
        </kbd>
        {scenes.map((s, n) => (
          <button
            key={s.id}
            type="button"
            aria-current={n === i ? 'page' : undefined}
            onClick={() => setI(n)}
            className={`px-4 py-1 font-display text-[13px] uppercase tracking-[0.3em] transition ${n === i ? 'text-ice [text-shadow:0_0_16px_rgb(var(--accent)/.8)]' : 'text-text-muted hover:text-ice'}`}
          >
            {s.label}
          </button>
        ))}
        <kbd className="ml-3 rounded border border-line px-1.5 font-mono text-[10px] text-text-muted">
          E
        </kbd>
      </nav>
      {/* The scene */}
      <div className="relative z-10 min-h-0 flex-1 px-10 pb-[24vh] pt-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={scene.id}
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -40 }}
            transition={{ duration: 0.22 }}
            className="h-full"
          >
            {scene.tab ? (
              <Hologram
                views={views}
                tab={scene.tab}
                title={scene.label}
                onClose={() => setI(0)}
                className="h-full"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-8">
                <h1 className="font-alt text-[40px] font-light text-ice">
                  Good evening,{' '}
                  <span className="text-accent">
                    {useSettingsStore.getState().settings.userName || 'sir'}
                  </span>
                  .
                </h1>
                <div className="grid w-full max-w-[1100px] grid-cols-2 gap-5 lg:grid-cols-4">
                  {SECTIONS.slice(0, 4).map((s, n) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setI(n + 1)}
                      className="no-drag group flex aspect-[4/3] flex-col justify-between rounded-[22px] border border-accent/25 bg-void/40 p-6 text-left shadow-[0_0_40px_rgb(var(--accent)/0.08)] backdrop-blur-md transition hover:-translate-y-1 hover:border-accent/70 motion-reduce:transition-none"
                    >
                      <s.Icon size={28} strokeWidth={1.25} className="text-accent" aria-hidden />
                      <span>
                        <span className="block font-display text-[14px] uppercase tracking-[0.25em] text-ice">
                          {s.label}
                        </span>
                        <span className="text-[14px] text-text-muted">{read[s.id]}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex gap-14">
                  {ambient.map((a) => (
                    <Floating key={a.label} {...a} />
                  ))}
                </div>
                <WaitingChip />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      {/* The core rises from the bottom like a sun; the voice dock sits on it */}
      <div className="pointer-events-none absolute -bottom-[38vh] left-1/2 h-[70vh] w-[70vh] -translate-x-1/2 opacity-90">
        <LiveCore />
      </div>
      <div className="no-drag absolute bottom-6 left-1/2 z-10 w-[min(640px,90%)] -translate-x-1/2">
        <Subtitles max={1} />
        <div className="mt-2">
          <CommandInput assistantName={name} compact />
        </div>
      </div>
    </div>
  );
}

/* ── 3 · Presence ───────────────────────────────────────────────────────────────────────── */

function Presence({ views }: { views: Record<TabId, ComponentType> }) {
  const [open, setOpen] = useState<Section | null>(null);
  const [railOpen, setRailOpen] = useState(false);
  const read = useReadouts();
  const ambient = useAmbient();
  const name = useSettingsStore((s) => s.settings.assistantName);
  const waiting = useApprovalStore((s) => s.items.length);
  const narrow = useNarrow();
  return (
    <div className="relative flex h-full">
      {/* A thin rail of glyphs that opens when you need it */}
      <nav
        aria-label="Sections"
        onMouseEnter={() => setRailOpen(true)}
        onMouseLeave={() => setRailOpen(false)}
        onFocus={() => setRailOpen(true)}
        onBlur={() => setRailOpen(false)}
        className={`no-drag relative z-20 flex shrink-0 flex-col justify-center gap-2 pl-3 transition-[width] duration-200 motion-reduce:transition-none ${railOpen ? 'w-44' : 'w-14'}`}
      >
        {[...SECTIONS, { id: 'settings', tab: null, label: 'Settings', Icon: Settings2 }].map(
          (s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => (s.tab ? setOpen(s as Section) : useUiStore.getState().openSettings())}
              aria-current={open?.id === s.id ? 'page' : undefined}
              className={`flex items-center gap-3 rounded-full py-2 pl-2.5 pr-3 text-left ${open?.id === s.id ? 'text-accent' : 'text-text-muted hover:text-ice'}`}
            >
              <s.Icon size={18} strokeWidth={1.5} aria-hidden className="shrink-0" />
              <span className={`whitespace-nowrap text-[13px] ${railOpen ? '' : 'sr-only'}`}>
                {s.label}
                <span className="block text-[11px] text-text-muted">{read[s.id] ?? ''}</span>
              </span>
            </button>
          ),
        )}
      </nav>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <TopStrip>
          <span className="opacity-70">
            <Clock />
          </span>
        </TopStrip>
        <div className="relative min-h-0 flex-1">
          <div
            className="absolute transition-all duration-500 ease-in-out motion-reduce:transition-none"
            style={
              open
                ? narrow
                  ? { left: '0%', top: '0%', width: '34%', height: '16%' }
                  : { left: '0%', top: '8%', width: '34%', height: '64%' }
                : narrow
                  ? { left: '2%', top: '0%', width: '96%', height: '52%' }
                  : { left: '18%', top: '0%', width: '64%', height: '78%' }
            }
          >
            {narrow ? (
              <div className="absolute inset-x-[12%] inset-y-[6%]">
                <LiveCore compact />
              </div>
            ) : (
              <LiveCore compact={!!open} />
            )}
          </div>
          {/* "Moments": only what matters right now, materialising near the core */}
          {!open && (
            <div
              className={`pointer-events-none absolute space-y-7 ${narrow ? 'left-[6%] top-[54%] space-y-4' : 'right-[8%] top-[18%]'}`}
            >
              {waiting ? (
                <Floating
                  label="Needs you"
                  value={`${waiting} waiting`}
                  sub="Answer on the card below"
                />
              ) : null}
              {ambient.slice(0, 2).map((a) => (
                <Floating key={a.label} {...a} />
              ))}
            </div>
          )}
          <AnimatePresence>
            {open?.tab && (
              <Hologram
                key={open.id}
                views={views}
                tab={open.tab}
                title={open.label}
                onClose={() => setOpen(null)}
                className={
                  narrow
                    ? 'absolute inset-x-1 bottom-2 top-[17%]'
                    : 'absolute bottom-28 left-[33%] right-6 top-2'
                }
              />
            )}
          </AnimatePresence>
        </div>
        <div className="no-drag relative z-10 mx-auto w-[min(720px,90%)] pb-6">
          <Subtitles />
          <div className="mt-3 opacity-80 transition focus-within:opacity-100 hover:opacity-100">
            <CommandInput assistantName={name} compact />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── The lab ────────────────────────────────────────────────────────────────────────────── */

export function LayoutLab({ kind, views }: { kind: LabKind; views: Record<TabId, ComponentType> }) {
  const Shell =
    kind === 'mix' ? Mix : kind === 'orbit' ? Orbit : kind === 'horizon' ? Horizon : Presence;
  return (
    <div className="relative z-10 h-full">
      <Shell views={views} />
      {/* Switch between the prototypes (dev copy only) */}
      <div className="no-drag fixed bottom-2 left-2 z-[80] flex items-center gap-1 rounded-full border border-line/60 bg-void/70 px-2 py-1 text-[11px] backdrop-blur">
        <span className="px-1 text-text-muted">Layout lab</span>
        {(['mix', 'orbit', 'horizon', 'presence'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setLab(k)}
            className={`rounded-full px-2 py-0.5 capitalize ${k === kind ? 'bg-accent/20 text-accent' : 'text-text-primary hover:text-accent'}`}
          >
            {k}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setLab(null)}
          className="rounded-full px-2 py-0.5 text-text-muted hover:text-accent"
        >
          Current
        </button>
      </div>
    </div>
  );
}
