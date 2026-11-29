/* Today in the orbit layout: a glance, not a dashboard (owner's pick: "few big things").
 * Three things in large type (what's next, timers, weather) and a music line. Everything else
 * Home had is one click away under "All panels", so nothing is lost. */
import { BellOff, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { useApprovalStore } from '@renderer/components/hud/ApprovalCards';
import { untilText } from '@renderer/components/panels/AgendaPanel';
import { WeatherIcon } from '@renderer/components/weather/WeatherIcon';
import { useClock } from '@renderer/hooks/useClock';
import { useGreeting } from '@renderer/hooks/useGreeting';
import { usePersona } from '@renderer/hooks/usePersona';
import { useCalendarStore } from '@renderer/stores/calendarStore';
import { useEmailStore } from '@renderer/stores/emailStore';
import { useMediaStore } from '@renderer/stores/mediaStore';
import { fmtRemaining, timerTitle, useTimersStore } from '@renderer/stores/timersStore';
import { useUiStore } from '@renderer/stores/uiStore';
import { useWeatherStore } from '@renderer/stores/weatherStore';
import { dayLabel, fmtTime, nextEvent } from '@shared/calendar';
import { toCommand } from '@shared/commands';
import type { Shift } from '@shared/shifts';
import { describeWeather, tempSymbol } from '@shared/weather';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const at = (iso: string): number => new Date(iso).getTime();

const press = (target: 'play_pause' | 'next' | 'previous'): void =>
  void window.arc.commands
    .execute(toCommand({ action: 'media_control', target }, `media-${Date.now()}`))
    .catch(() => undefined);

/** A small text button that fits the floating look (no boxes). */
function Pill({
  children,
  onClick,
  label,
}: {
  children: ReactNode;
  onClick(): void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="rounded-full border border-accent/35 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent backdrop-blur-sm transition hover:border-accent hover:bg-accent/15"
    >
      {children}
    </button>
  );
}

/** One of the three big things. */
function Glance({
  label,
  big,
  sub,
  children,
}: {
  label: string;
  big: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={`flex min-w-0 flex-col items-center text-center ${HALO}`}
    >
      <h3 className="font-mono text-[11px] uppercase tracking-[0.3em] text-accent">{label}</h3>
      <div className="mt-2 font-alt text-[52px] font-light leading-none text-ice">{big}</div>
      {sub ? <div className="mt-2 max-w-[280px] text-[15px] text-ice/75">{sub}</div> : null}
      {children ? <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div> : null}
    </section>
  );
}

function useShifts(): Shift[] {
  const [s, setS] = useState<Shift[]>([]);
  useEffect(() => {
    const load = (): void =>
      void window.arc.notes
        ?.shifts()
        .then(setS)
        .catch(() => undefined);
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  return s;
}

function Next() {
  const now = useClock(30_000).getTime();
  const shifts = useShifts();
  const cal = useCalendarStore();
  const shift = shifts.find((s) => at(s.end) > now);
  const ev = cal.configured ? nextEvent(cal.events, now) : undefined;
  const shiftFirst = shift && (!ev || at(shift.start) <= ev.start);

  if (shift && shiftFirst) {
    const live = at(shift.start) <= now;
    return (
      <Glance
        label={live ? 'At work' : 'Next shift'}
        big={live ? `until ${shift.end.slice(11, 16)}` : shift.start.slice(11, 16)}
        sub={
          live
            ? untilText(at(shift.end) - now).replace(/^in /, '') + ' to go'
            : `${dayLabel(at(shift.start), now)} · ${untilText(at(shift.start) - now)}`
        }
      />
    );
  }
  if (ev)
    return (
      <Glance
        label="Next up"
        big={fmtTime(ev.start)}
        sub={`${ev.title} · ${dayLabel(ev.start, now)}`}
      />
    );
  return (
    <Glance label="Next up" big="Clear" sub="Nothing planned">
      {!cal.configured && (
        <Pill onClick={() => useUiStore.getState().openSettings('connections')}>
          Connect calendar
        </Pill>
      )}
    </Glance>
  );
}

function Timers() {
  const { timers, add, cancel, snooze } = useTimersStore();
  const now = useClock(1000).getTime();
  const first = [...timers].sort((a, b) =>
    a.status === 'ringing' ? -1 : b.status === 'ringing' ? 1 : a.dueAt - b.dueAt,
  )[0];
  const start = (m: number, l = ''): void => void add(m, l).catch(() => undefined);
  if (first) {
    const ringing = first.status === 'ringing';
    return (
      <Glance
        label={ringing ? "Time's up" : 'Timer'}
        big={
          <span className={ringing ? 'animate-pulse text-amber' : ''}>
            {ringing ? '0:00' : fmtRemaining(first.dueAt - now)}
          </span>
        }
        sub={`${timerTitle(first)}${timers.length > 1 ? ` · +${timers.length - 1} more` : ''}`}
      >
        <Pill onClick={() => snooze(first.id, 5)} label="Snooze 5 minutes">
          +5 min
        </Pill>
        <Pill onClick={() => cancel(first.id)} label={ringing ? 'Dismiss' : 'Cancel timer'}>
          {ringing ? <BellOff size={12} className="inline" /> : <X size={12} className="inline" />}{' '}
          {ringing ? 'Dismiss' : 'Cancel'}
        </Pill>
      </Glance>
    );
  }
  return (
    <Glance label="Timers" big="—" sub="Or say “remind me in 20 minutes”">
      <Pill onClick={() => start(5)}>5 min</Pill>
      <Pill onClick={() => start(10)}>10 min</Pill>
      <Pill onClick={() => start(25, 'Focus')}>Focus 25</Pill>
    </Glance>
  );
}

function Weather() {
  const data = useWeatherStore((s) => s.data);
  if (!data)
    return (
      <Glance label="Weather" big="—" sub="Tell me your town">
        <Pill onClick={() => useUiStore.getState().openSettings('general', 'weather')}>
          Set your town
        </Pill>
      </Glance>
    );
  const d = describeWeather(data.current.code, data.current.isDay);
  return (
    <Glance
      label={data.place.name}
      big={
        <span className="inline-flex items-center gap-3">
          <WeatherIcon code={data.current.code} isDay={data.current.isDay} size={40} />
          {Math.round(data.current.temp)}
          <span className="text-[24px] text-ice/70">{tempSymbol(data.units.temp)}</span>
        </span>
      }
      sub={d.label}
    />
  );
}

function Music() {
  const now = useMediaStore((s) => s.now);
  if (!now) return null;
  const btn =
    'grid h-9 w-9 place-items-center rounded-full border border-accent/35 text-ice/80 transition hover:border-accent hover:text-accent';
  return (
    <div className={`mx-auto flex max-w-[640px] items-center justify-center gap-5 ${HALO}`}>
      <div className="min-w-0 max-w-[380px] text-left">
        <div className="truncate font-alt text-[18px] text-ice">{now.title}</div>
        <div className="truncate text-[12px] text-ice/60">{now.artist || now.app}</div>
      </div>
      <div className="flex shrink-0 gap-2" role="group" aria-label="Music controls">
        <button
          type="button"
          className={btn}
          aria-label="Previous track"
          onClick={() => press('previous')}
        >
          <SkipBack size={14} />
        </button>
        <button
          type="button"
          className={`${btn} !text-accent`}
          aria-label={now.playing ? 'Pause' : 'Play'}
          onClick={() => press('play_pause')}
        >
          {now.playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button type="button" className={btn} aria-label="Next track" onClick={() => press('next')}>
          <SkipForward size={14} />
        </button>
      </div>
    </div>
  );
}

/** Small notes under the glance: only when there's something to say. */
function Notes({ onAll }: { onAll(): void }) {
  const waiting = useApprovalStore((s) => s.items.length);
  const { configured, unread, webmail } = useEmailStore();
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-5 text-[13px] text-ice/70 ${HALO}`}
    >
      {waiting > 0 && (
        <button
          type="button"
          className="text-amber hover:underline"
          onClick={() => useUiStore.getState().setTab('agents')}
        >
          {waiting} waiting for your OK
        </button>
      )}
      {configured && unread > 0 && (
        <button
          type="button"
          className="hover:text-accent"
          onClick={() => window.arc.app.openUrl(webmail || 'https://mail.google.com/')}
        >
          {unread} unread email{unread === 1 ? '' : 's'}
        </button>
      )}
      <button type="button" onClick={onAll} className="text-accent/80 hover:text-accent">
        All panels →
      </button>
    </div>
  );
}

export function TodayGlance({ allPanels: All }: { allPanels: ComponentType }) {
  const [all, setAll] = useState(false);
  const { salutation, part } = useGreeting();
  const { title } = usePersona();
  if (all)
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 pb-2 text-right">
          <button
            type="button"
            onClick={() => setAll(false)}
            className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent/80 hover:text-accent"
          >
            ← Back to the glance
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <All />
        </div>
      </div>
    );
  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center gap-12 overflow-y-auto py-6">
      <h2 className={`text-center font-alt text-[40px] font-light text-ice ${HALO}`}>
        {salutation}
        {title && (
          <>
            , <span className="text-accent">{title}</span>
          </>
        )}
        {part === 'lateNight' ? '?' : '.'}
      </h2>
      <div className="grid w-full max-w-[1100px] grid-cols-1 gap-12 sm:grid-cols-3">
        <Next />
        <Timers />
        <Weather />
      </div>
      <Music />
      <Notes onAll={() => setAll(true)} />
    </div>
  );
}
