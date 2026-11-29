/* Layout lab, option 4 "Mix" (the owner liked Orbit and asked for a mix):
 *  - Home is Orbit: the live core with sections as moons on a true circular orbit, faint
 *    tracks and spokes, a "target lock" line to the moon you point at, badges for what needs you.
 *  - Moving between sections is Horizon: a scene strip along the top, Q/E or arrows to slide,
 *    number keys 1-8 to jump.
 *  - The feel is Presence: unboxed "moment" annotations, Alton's words as subtitles, a quiet
 *    voice dock that brightens when used.
 * Dev copy only (see LayoutLab.tsx). */
import { AnimatePresence, motion } from 'framer-motion';
import { Settings2, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type RefObject,
} from 'react';
import { useApprovalStore } from '@renderer/components/hud/ApprovalCards';
import { CommandInput } from '@renderer/components/input/CommandInput';
import { useSettingsStore } from '@renderer/stores/settingsStore';
import { useUiStore, type TabId } from '@renderer/stores/uiStore';
import {
  Clock,
  LiveCore,
  SECTIONS,
  Subtitles,
  TopStrip,
  useAmbient,
  useNarrow,
  useReadouts,
  type Section,
} from './LayoutLab';

const SETTINGS: Section = { id: 'settings', tab: null, label: 'Settings', Icon: Settings2 };
/* A function, not a constant: LayoutLab imports this file, so SECTIONS isn't ready at load. */
const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_12px_rgb(0_0_0/.9)]';
const moons = (): Section[] => [...SECTIONS, SETTINGS];

function useSize<T extends HTMLElement>(): [RefObject<T>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return (
    !!t &&
    (t.tagName === 'INPUT' ||
      t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' ||
      t.isContentEditable)
  );
}

/** A readout that points at the orbit with a thin leader line (film HUD annotation). */
function Annotation({
  label,
  value,
  sub,
  side,
}: {
  label: string;
  value: string;
  sub?: string;
  side: 'left' | 'right';
}) {
  return (
    <div
      className={`pointer-events-none flex items-center gap-3 ${side === 'right' ? 'flex-row-reverse text-right' : ''}`}
    >
      <div>
        <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-accent/80">
          {label}
        </div>
        <div className="font-alt text-[22px] font-light leading-tight text-ice [text-shadow:0_1px_10px_rgb(0_0_0/.8)]">
          {value}
        </div>
        {sub ? (
          <div className="max-w-[200px] truncate text-[12px] text-ice/70 [text-shadow:0_0_4px_rgb(0_0_0),0_0_12px_rgb(0_0_0/.9)]">
            {sub}
          </div>
        ) : null}
      </div>
      <span className="flex items-center" aria-hidden>
        <span className="h-px w-12 bg-gradient-to-r from-accent/10 to-accent/50" />
        <span className="h-1.5 w-1.5 rounded-full bg-accent/70 shadow-[0_0_8px_rgb(var(--accent))]" />
      </span>
    </div>
  );
}

/* ── Home: the orbit ───────────────────────────────────────────────────────────────────── */

function OrbitHome({ onChoose, narrow }: { onChoose(s: Section): void; narrow: boolean }) {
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
    const a = (-90 + (i * 360) / moons().length) * (Math.PI / 180);
    return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, a };
  };
  const focused = focus != null ? moons()[focus] : null;
  const roomForNotes = !narrow && (w - side) / 2 > 230;

  return (
    <div ref={ref} className="absolute inset-0">
      {side > 0 && (
        <>
          {/* Tracks, ticks and spokes */}
          <svg className="pointer-events-none absolute inset-0" width={w} height={h} aria-hidden>
            <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgb(var(--accent) / 0.22)" />
            <g
              className="origin-center animate-[spin_160s_linear_infinite] motion-reduce:animate-none"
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
            {moons().map((m, i) => {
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

          {/* The live core */}
          <div
            className="absolute"
            style={{ left: cx - coreR, top: cy - coreR, width: coreR * 2, height: coreR * 2 }}
          >
            <LiveCore compact />
          </div>

          {/* What you're pointing at, under the core */}
          <div
            className="pointer-events-none absolute -translate-x-1/2 text-center"
            style={{ left: cx, top: cy + coreR + 6, width: R * 1.4 }}
            aria-hidden
          >
            {focused && (
              <span className="font-mono text-[11px] uppercase tracking-[0.3em] text-accent [text-shadow:0_0_4px_rgb(0_0_0),0_0_12px_rgb(0_0_0/.9)]">
                {focused.label}
                {read[focused.id] ? ` · ${read[focused.id]}` : ''}
              </span>
            )}
          </div>

          {/* Moons */}
          {moons().map((m, i) => {
            const p = pos(i);
            const badge = m.id === 'work' ? waiting : 0;
            const small = m.id === 'settings';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChoose(m)}
                onMouseEnter={() => setFocus(i)}
                onMouseLeave={() => setFocus(null)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus(null)}
                aria-label={`${m.label}${read[m.id] ? `: ${read[m.id]}` : ''}${i < 8 ? ` (key ${i + 1})` : ''}`}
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
                  {/* targeting brackets on focus */}
                  {focus === i && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -inset-2 rounded-full border border-dashed border-accent/60 motion-safe:animate-[spin_6s_linear_infinite]"
                    />
                  )}
                </span>
                {!small && (
                  <>
                    <span className="whitespace-nowrap font-display text-[11px] uppercase tracking-[0.25em] text-ice [text-shadow:0_0_4px_rgb(0_0_0),0_0_12px_rgb(0_0_0/.9)]">
                      {m.label}
                    </span>
                    {!narrow && (
                      <span className="whitespace-nowrap text-[11px] text-ice/70 [text-shadow:0_0_4px_rgb(0_0_0),0_0_12px_rgb(0_0_0/.9)]">
                        {read[m.id]}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}

          {/* Moments: unboxed annotations pointing at the orbit */}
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
            !narrow && (
              <div className="absolute left-6 top-2 space-y-4">
                {ambient.slice(0, 2).map((a) => (
                  <Annotation key={a.label} {...a} side="left" />
                ))}
              </div>
            )
          )}
          {narrow && (
            <div
              className={`pointer-events-none absolute inset-x-0 flex justify-center gap-6 text-center text-[12px] text-ice/80 ${HALO}`}
              style={{ top: cy + R + 44 }}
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

/* ── Inside a section: Horizon's scene strip, the core keeps watch in the corner ───────── */

function SceneStrip({
  current,
  onPick,
  onHome,
}: {
  current: number;
  onPick(i: number): void;
  onHome(): void;
}) {
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [current]);
  return (
    <nav
      ref={strip}
      aria-label="Sections"
      className="no-drag flex items-center gap-1 overflow-x-auto [mask-image:linear-gradient(90deg,transparent,black_24px,black_calc(100%-24px),transparent)] [scrollbar-width:none]"
    >
      <button
        type="button"
        onClick={onHome}
        className="px-3 py-1 font-display text-[12px] uppercase tracking-[0.3em] text-text-muted hover:text-ice"
      >
        Orbit
      </button>
      <kbd className="mx-1 rounded border border-line px-1.5 font-mono text-[10px] text-text-muted">
        Q
      </kbd>
      {SECTIONS.map((s, n) => (
        <button
          key={s.id}
          type="button"
          aria-current={n === current ? 'page' : undefined}
          onClick={() => onPick(n)}
          className={`relative whitespace-nowrap px-3 py-1 font-display text-[12px] uppercase tracking-[0.3em] transition ${
            n === current
              ? 'text-ice [text-shadow:0_0_14px_rgb(var(--accent)/.8)]'
              : 'text-text-muted hover:text-ice'
          }`}
        >
          {s.label}
          {n === current && (
            <motion.span
              layoutId="mix-scene-bar"
              className="absolute inset-x-3 -bottom-0.5 h-px bg-accent shadow-[0_0_8px_rgb(var(--accent))]"
            />
          )}
        </button>
      ))}
      <kbd className="mx-1 rounded border border-line px-1.5 font-mono text-[10px] text-text-muted">
        E
      </kbd>
    </nav>
  );
}

function Scene({ views, section }: { views: Record<TabId, ComponentType>; section: Section }) {
  const tab = section.tab;
  useEffect(() => {
    if (tab) useUiStore.getState().setTab(tab);
  }, [tab]);
  if (!tab) return null;
  const View = views[tab];
  return (
    <section
      aria-label={section.label}
      className="no-drag flex h-full min-h-0 flex-col rounded-[18px] border-t border-accent/40 bg-void/55 shadow-[0_0_60px_rgb(var(--accent)/0.12)] backdrop-blur-md"
    >
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <View />
      </div>
    </section>
  );
}

/* ── The Mix layout ────────────────────────────────────────────────────────────────────── */

export function Mix({ views }: { views: Record<TabId, ComponentType> }) {
  const [open, setOpen] = useState<number | null>(null);
  const [dir, setDir] = useState(1);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const narrow = useNarrow();
  const name = useSettingsStore((s) => s.settings.assistantName);

  const go = useCallback((n: number | null) => {
    setOpen((cur) => {
      setDir(n == null || cur == null ? 1 : n > cur ? 1 : -1);
      return n;
    });
  }, []);
  const choose = useCallback(
    (s: Section) => {
      if (!s.tab) return useUiStore.getState().openSettings();
      go(SECTIONS.findIndex((x) => x.id === s.id));
    },
    [go],
  );

  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Escape' && open != null) return go(null);
      if (typing(e)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= moons().length) {
        const m = moons()[n - 1];
        if (m) choose(m);
        return;
      }
      if (open == null) return;
      const k2 = e.key.toLowerCase();
      if (e.key === 'ArrowRight' || k2 === 'e') go(Math.min(SECTIONS.length - 1, open + 1));
      if (e.key === 'ArrowLeft' || k2 === 'q') go(Math.max(0, open - 1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, go, choose]);

  const section = open != null ? SECTIONS[open] : undefined;

  return (
    <div className="relative flex h-full flex-col">
      <TopStrip>
        <span className="font-display text-[13px] tracking-[0.4em] text-ice">{name}</span>
        <span className="ml-6">
          <Clock />
        </span>
      </TopStrip>

      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          {section == null ? (
            <motion.div
              key="home"
              className="absolute inset-0"
              initial={{ opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.25 }}
            >
              <OrbitHome onChoose={choose} narrow={narrow} />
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
              {/* The core keeps watch, with a way home */}
              <div
                className={`relative shrink-0 ${narrow ? 'flex h-16 items-center gap-2 px-2' : 'flex w-[230px] flex-col items-center pt-2'}`}
              >
                <button
                  type="button"
                  onClick={() => go(null)}
                  aria-label="Back to the orbit"
                  className={`no-drag relative ${narrow ? 'h-14 w-14' : 'h-[190px] w-[190px]'}`}
                >
                  <LiveCore compact />
                </button>
                {!narrow && (
                  <div className="mt-3 w-full px-6">
                    <Subtitles max={1} />
                  </div>
                )}
                {narrow && (
                  <div className="min-w-0 flex-1">
                    <SceneStrip current={open ?? 0} onPick={go} onHome={() => go(null)} />
                  </div>
                )}
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col pb-2 pr-4">
                {!narrow && (
                  <div className="flex items-center pb-2">
                    <SceneStrip current={open ?? 0} onPick={go} onHome={() => go(null)} />
                    <button
                      type="button"
                      onClick={() => go(null)}
                      aria-label="Close section"
                      className="no-drag ml-auto rounded-full p-1.5 text-text-muted hover:bg-accent/10 hover:text-accent"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
                <div
                  className={`relative min-h-0 flex-1 ${narrow ? 'px-1' : ''}`}
                  onTouchStart={(e) => {
                    const t = e.touches[0];
                    if (t) swipe.current = { x: t.clientX, y: t.clientY };
                  }}
                  onTouchEnd={(e) => {
                    const t = e.changedTouches[0];
                    const s0 = swipe.current;
                    swipe.current = null;
                    if (!t || !s0 || open == null) return;
                    const dx = t.clientX - s0.x;
                    if (Math.abs(dx) < 70 || Math.abs(t.clientY - s0.y) > 50) return;
                    go(dx < 0 ? Math.min(SECTIONS.length - 1, open + 1) : Math.max(0, open - 1));
                  }}
                >
                  <AnimatePresence mode="wait" custom={dir} initial={false}>
                    <motion.div
                      key={section.id}
                      className="h-full"
                      custom={dir}
                      initial={{ opacity: 0, x: 50 * dir }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -50 * dir }}
                      transition={{ duration: 0.2 }}
                    >
                      <Scene views={views} section={section} />
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Voice dock: subtitles on the orbit, quiet until used */}
      <div className="no-drag relative z-10 mx-auto w-[min(720px,92%)] pb-5 pt-2">
        {(section == null || narrow) && <Subtitles max={narrow ? 1 : 2} />}
        <div className="mt-3 opacity-80 transition focus-within:opacity-100 hover:opacity-100">
          <CommandInput assistantName={name} compact />
        </div>
      </div>
    </div>
  );
}
