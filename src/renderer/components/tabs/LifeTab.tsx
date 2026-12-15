/* Life on the PC (EXPANSION-PLAN.md, Stage D2b), in the orbit look: no boxes, big glances at the
 * top (payday, next shift, sleep), then one area at a time. Everything here is shared with the
 * phone: edits reach it on its next sync, and the later change wins on either side. */
import {
  AlarmClock,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { useClock } from '@renderer/hooks/useClock';
import { openCommitments, parseDue, type Commitment } from '@shared/commitments';
import { itemKey } from '@shared/life-sync';
import { shiftFrom, type LifeResult, type LifeState } from '@shared/life-edit';
import type { Collection } from '@shared/life-sync';
import type { Payslip, PriceWatch } from '@shared/money';
import type { Person } from '@shared/phone';
import { describeShift, shiftKey, type Shift, withWas } from '@shared/shifts';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const money = (n: number | null | undefined): string =>
  n == null
    ? '—'
    : `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayName = (iso: string): string =>
  new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const EMPTY: LifeState = {
  people: [],
  payslips: [],
  priceWatches: [],
  reminders: [],
  pay: [],
  sleep: [],
  payday: [],
  shifts: [],
  workNotes: [],
  work: [],
  commitments: [],
  practice: [],
  shiftSync: false,
};

type Area = 'work' | 'payslips' | 'people' | 'reminders' | 'promises' | 'money' | 'sleep';
const AREAS: Array<{ id: Area; label: string }> = [
  { id: 'work', label: 'Shifts & pay' },
  { id: 'payslips', label: 'Payslips' },
  { id: 'people', label: 'People' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'promises', label: 'Promises' },
  { id: 'money', label: 'Price watches' },
  { id: 'sleep', label: 'Sleep' },
];

/* ── Small pieces in the floating style ─────────────────────────────────────────────────── */

const field =
  'rounded-[8px] border border-line/70 bg-void/50 px-2.5 py-1.5 text-[13px] text-ice outline-none focus:border-accent';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';

function Label({ children }: { children: ReactNode }) {
  return (
    <h2 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h2>
  );
}

function Glance({ label, big, sub }: { label: string; big: ReactNode; sub?: ReactNode }) {
  return (
    <section aria-label={label} className={`min-w-0 text-center ${HALO}`}>
      <Label>{label}</Label>
      <div className="mt-2 font-alt text-[40px] font-light leading-none text-ice">{big}</div>
      {sub ? <div className="mt-2 text-[14px] text-ice/70">{sub}</div> : null}
    </section>
  );
}

function Row({
  children,
  onRemove,
  label,
}: {
  children: ReactNode;
  onRemove?(): void;
  label?: string;
}) {
  return (
    <li className={`flex items-center gap-4 border-b border-line/30 py-2.5 ${HALO}`}>
      <div className="min-w-0 flex-1">{children}</div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={label ? `Remove ${label}` : 'Remove'}
          className="rounded-full p-1.5 text-text-muted hover:bg-accent/10 hover:text-accent"
        >
          <Trash2 size={14} />
        </button>
      )}
    </li>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className={`py-3 text-[14px] text-ice/60 ${HALO}`}>{children}</p>;
}

/* ── Areas ─────────────────────────────────────────────────────────────────────────────── */

interface AreaProps {
  s: LifeState;
  done(r: LifeResult): void;
}

const UPDATE_PHONE =
  'Update Alton on your phone (1.55 or later) to change shifts, at-work notes and work settings from here.';
const ALARM_NOTE =
  'Your phone already set a wake-up alarm for this shift. Phones don’t let apps take alarms back, so turn the old one off in the Clock app.';
const isoDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A month of the rota, Monday first; days with shifts show the start time. */
function MonthRota({
  shifts,
  picked,
  onPick,
}: {
  shifts: Shift[];
  picked: string | null;
  onPick(day: string | null): void;
}) {
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const first = new Date(`${month}-01T12:00`);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const byDay = new Map<string, Shift[]>();
  for (const x of shifts) {
    const k = x.start.slice(0, 10);
    byDay.set(k, [...(byDay.get(k) ?? []), x]);
  }
  const move = (n: number): void => {
    const d = new Date(first.getFullYear(), first.getMonth() + n, 1, 12);
    setMonth(isoDay(d).slice(0, 7));
  };
  const now = today();
  const cells: Array<string | null> = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  return (
    <div className={HALO}>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          className="rounded-full p-1 text-accent hover:bg-accent/10"
          onClick={() => move(-1)}
        >
          <ChevronLeft size={16} />
        </button>
        <span className="text-[14px] text-ice">
          {first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          aria-label="Next month"
          className="rounded-full p-1 text-accent hover:bg-accent/10"
          onClick={() => move(1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="font-mono text-[10px] text-ice/50">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const on = byDay.get(d) ?? [];
          const sel = picked === d;
          return (
            <button
              key={d}
              type="button"
              aria-label={`${dayName(d)}${on.length ? `, ${on.length} shift${on.length === 1 ? '' : 's'}` : ''}`}
              aria-pressed={sel}
              onClick={() => onPick(sel ? null : d)}
              className={`min-h-[40px] rounded-[6px] border px-0.5 py-1 text-[12px] transition ${
                sel
                  ? 'border-accent bg-accent/20'
                  : on.length
                    ? 'border-accent/40 bg-accent/10 hover:border-accent'
                    : 'border-line/30 hover:border-accent/50'
              } ${d < now ? 'opacity-50' : ''} ${d === now ? 'ring-1 ring-ice/60' : ''}`}
            >
              <div className="text-ice">{Number(d.slice(8))}</div>
              {on[0] && (
                <div className="font-mono text-[10px] text-accent">{on[0].start.slice(11, 16)}</div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Add a shift, or change one (editing). */
function ShiftForm({
  editing,
  day: startDay,
  done,
  onClose,
}: {
  editing: Shift | null;
  day: string;
  done(r: LifeResult): void;
  onClose?(): void;
}) {
  const [day, setDay] = useState(editing?.start.slice(0, 10) ?? startDay);
  const [from, setFrom] = useState(editing?.start.slice(11, 16) ?? '07:00');
  const [to, setTo] = useState(editing?.end.slice(11, 16) ?? '15:00');
  const [title, setTitle] = useState(editing && editing.title !== 'Work' ? editing.title : '');
  const [where, setWhere] = useState(editing?.location ?? '');
  useEffect(() => {
    if (!editing) setDay(startDay);
  }, [startDay, editing]);
  return (
    <form
      aria-label={editing ? 'Change shift' : 'Add shift'}
      className="mt-4 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!editing) {
          void window.arc.life.addShift(day, from, to, title, where).then(done);
          return;
        }
        const s = shiftFrom(day, from, to, title, where);
        if ('error' in s) {
          done({ ok: false, message: s.error });
          return;
        }
        void window.arc.life
          .save('shifts', withWas(editing, { ...s, by: editing.by }), shiftKey(editing))
          .then((r) => {
            done(
              r.ok && editing.alarm && shiftKey(s) !== shiftKey(editing)
                ? { ...r, message: `${r.message} ${ALARM_NOTE}` }
                : r,
            );
            if (r.ok) onClose?.();
          });
      }}
    >
      <input
        aria-label="Day"
        type="date"
        value={day}
        onChange={(e) => setDay(e.target.value)}
        className={field}
      />
      <input
        aria-label="Starts"
        type="time"
        value={from}
        onChange={(e) => setFrom(e.target.value)}
        className={field}
      />
      <input
        aria-label="Ends"
        type="time"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        className={field}
      />
      <input
        aria-label="Job"
        placeholder="Job (optional)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className={`${field} w-32`}
      />
      <input
        aria-label="Where"
        placeholder="Where (optional)"
        value={where}
        onChange={(e) => setWhere(e.target.value)}
        className={`${field} w-36`}
      />
      <button type="submit" className={pill}>
        {editing ? (
          'Save shift'
        ) : (
          <>
            <Plus size={12} /> Add shift
          </>
        )}
      </button>
      {onClose && (
        <button type="button" className={pill} onClick={onClose}>
          Cancel
        </button>
      )}
    </form>
  );
}

async function removeShift(x: Shift, done: (r: LifeResult) => void): Promise<void> {
  const yes = await askConfirm({
    title: `Remove ${describeShift(x)}?`,
    body: `It’s removed from your phone too, next time it syncs.${x.alarm ? ` ${ALARM_NOTE}` : ''}`,
    confirm: 'Remove',
    danger: true,
  });
  if (yes) done(await window.arc.life.remove('shifts', shiftKey(x)));
}

/** Read shifts from rota pictures, check them, then add them (shifts already there stay). */
function RotaPictures({ done }: { done(r: LifeResult): void }) {
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState<Shift[] | null>(null);
  if (read)
    return (
      <div className="mt-4" aria-label="Shifts read from your rota">
        <h4 className={`text-[13px] text-ice/70 ${HALO}`}>
          Check these against your app before adding
        </h4>
        <ul className="mt-1">
          {read.map((x) => (
            <Row
              key={shiftKey(x)}
              label={describeShift(x)}
              onRemove={() => setRead(read.filter((y) => shiftKey(y) !== shiftKey(x)))}
            >
              <div className="text-[14px] text-ice">{describeShift(x)}</div>
              <div className="text-[12px] text-ice/60">
                {[x.title, x.location].filter(Boolean).join(' · ')}
              </div>
            </Row>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            className={pill}
            disabled={!read.length}
            onClick={() =>
              void window.arc.life.addShifts(read).then((r) => {
                done(r);
                setRead(null);
              })
            }
          >
            <Plus size={12} /> Add {read.length} shift{read.length === 1 ? '' : 's'}
          </button>
          <button type="button" className={pill} onClick={() => setRead(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  return (
    <button
      type="button"
      className={`${pill} mt-3`}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void window.arc.life
          .readRota()
          .then((r) => {
            if (r.message) done(r);
            if (r.ok) setRead(r.shifts);
          })
          .finally(() => setBusy(false));
      }}
    >
      <ImageIcon size={12} /> {busy ? 'Reading your rota…' : 'Read rota from screenshots'}
    </button>
  );
}

function WorkArea({ s, done }: AreaProps) {
  const pay = s.pay[0];
  const [edit, setEdit] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [changing, setChanging] = useState<Shift | null>(null);
  const now = today();
  const list = picked
    ? s.shifts.filter((x) => x.start.slice(0, 10) === picked)
    : s.shifts.filter((x) => x.end.slice(0, 10) >= now).slice(0, 12);
  return (
    <div className="grid gap-10 md:grid-cols-2">
      <div>
        <Label>Rota</Label>
        <div className="mt-3">
          <MonthRota shifts={s.shifts} picked={picked} onPick={setPicked} />
        </div>
        <h3 className={`mt-5 text-[13px] text-ice/70 ${HALO}`}>
          {picked ? `Shifts on ${dayName(picked)}` : 'Upcoming shifts'}
        </h3>
        <ul className="mt-1">
          {list.map((x: Shift) => (
            <Row
              key={shiftKey(x)}
              label={describeShift(x)}
              onRemove={s.shiftSync ? () => void removeShift(x, done) : undefined}
            >
              <div className="flex items-center gap-2">
                <span className="text-[14px] text-ice">{describeShift(x)}</span>
                {x.alarm && (
                  <span title={ALARM_NOTE} aria-label="Alarm set on your phone">
                    <AlarmClock size={13} className="text-accent" />
                  </span>
                )}
                {s.shiftSync && (
                  <button
                    type="button"
                    className="ml-auto font-mono text-[11px] uppercase tracking-[0.15em] text-accent hover:underline"
                    aria-label={`Change ${describeShift(x)}`}
                    onClick={() => setChanging(x)}
                  >
                    Change
                  </button>
                )}
              </div>
              <div className="text-[12px] text-ice/60">
                {[x.title, x.location].filter(Boolean).join(' · ')}
              </div>
              {changing && shiftKey(changing) === shiftKey(x) && (
                <ShiftForm
                  key={shiftKey(x)}
                  editing={x}
                  day={x.start.slice(0, 10)}
                  done={done}
                  onClose={() => setChanging(null)}
                />
              )}
            </Row>
          ))}
        </ul>
        {!list.length && (
          <Empty>
            {picked
              ? 'No shifts that day.'
              : 'No upcoming shifts. Add one below, or from the phone.'}
          </Empty>
        )}
        <ShiftForm editing={null} day={picked && picked >= now ? picked : now} done={done} />
        <RotaPictures done={done} />
        {!s.shiftSync && <p className="mt-2 text-[12px] text-ice/50">{UPDATE_PHONE}</p>}
      </div>
      <div className="space-y-10">
        <div>
          <Label>How you're paid</Label>
          {edit ? (
            <PayForm
              pay={pay}
              onDone={(r) => {
                done(r);
                if (r.ok) setEdit(false);
              }}
              onCancel={() => setEdit(false)}
            />
          ) : (
            <div className={`mt-2 space-y-1 text-[14px] text-ice/85 ${HALO}`}>
              {pay ? (
                <>
                  <p>
                    {money(pay.payRate)} an hour, paid{' '}
                    {pay.payCycle === 7
                      ? 'weekly'
                      : pay.payCycle === 14
                        ? 'every 2 weeks'
                        : pay.payCycle === 28
                          ? 'every 4 weeks'
                          : 'monthly'}
                    {pay.payNext ? `, next on ${dayName(pay.payNext)}` : ''}.
                  </p>
                  <p>
                    {pay.payWeekOff
                      ? 'Each payday pays for the shifts before its week (the payday week isn’t included).'
                      : `Each payday pays up to ${pay.payLag} day${pay.payLag === 1 ? '' : 's'} before it.`}
                  </p>
                  <p>
                    {pay.unpaidBreak} min unpaid break{' '}
                    {pay.breakAll ? 'on every shift' : 'on shifts over 6 hours'}
                    {pay.travel ? ` · ${pay.travel} min to work` : ''}.
                  </p>
                </>
              ) : (
                <p className="text-ice/60">Not set yet.</p>
              )}
              <button type="button" className={`${pill} mt-3`} onClick={() => setEdit(true)}>
                {pay ? 'Change' : 'Set up pay'}
              </button>
            </div>
          )}
        </div>
        <AtWork s={s} done={done} />
      </div>
    </div>
  );
}

/** At-work notes (shown on the phone when you arrive) and the work settings. */
function AtWork({ s, done }: AreaProps) {
  const w = s.work[0];
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [lead, setLead] = useState('60');
  const [lists, setLists] = useState('');
  const open = (): void => {
    setName(w?.workName ?? 'work');
    setLead(String(w?.shiftLead ?? 60));
    setLists((w?.workLists ?? []).join(', '));
    setEditing(true);
  };
  const notes = [...s.workNotes].sort((a, b) => b.at - a.at);
  return (
    <div>
      <Label>At work</Label>
      {!s.shiftSync ? (
        <Empty>{UPDATE_PHONE}</Empty>
      ) : (
        <>
          <ul className="mt-2">
            {notes.map((n) => (
              <Row key={`${n.at}${n.text}`}>
                <div className="text-[14px] text-ice">{n.text}</div>
              </Row>
            ))}
          </ul>
          {!notes.length && <Empty>No at-work notes.</Empty>}
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void window.arc.life.save('workNotes', { text: note, at: Date.now() }).then((r) => {
                done(r);
                if (r.ok) setNote('');
              });
            }}
          >
            <input
              aria-label="At-work note"
              placeholder="Remind me at work to…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={`${field} min-w-0 flex-1`}
            />
            <button type="submit" className={pill} disabled={!note.trim()}>
              <Plus size={12} /> Add
            </button>
          </form>
          <p className="mt-2 text-[12px] text-ice/50">
            {w?.workSet
              ? 'Your phone shows these when you get to work. Clear them on the phone once done.'
              : 'Set your workplace on the phone so these show when you get there.'}
          </p>
          {editing ? (
            <form
              aria-label="Work settings"
              className="mt-4 grid gap-2 text-[13px] text-ice/80"
              onSubmit={(e) => {
                e.preventDefault();
                void window.arc.life
                  .save('work', {
                    workName: name,
                    workSet: w?.workSet ?? false,
                    shiftLead: Number(lead),
                    workLists: lists
                      .split(',')
                      .map((x) => x.trim())
                      .filter(Boolean),
                  })
                  .then((r) => {
                    done(r);
                    if (r.ok) setEditing(false);
                  });
              }}
            >
              <label className="flex items-center gap-2">
                Workplace name
                <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
              </label>
              <label className="flex items-center gap-2">
                Wake-up alarm
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={lead}
                  onChange={(e) => setLead(e.target.value)}
                  className={`${field} w-20`}
                />
                minutes before a shift
              </label>
              <label className="flex items-center gap-2">
                Lists to show at work
                <input
                  value={lists}
                  placeholder="Shopping"
                  onChange={(e) => setLists(e.target.value)}
                  className={`${field} flex-1`}
                />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={pill}>
                  Save
                </button>
                <button type="button" className={pill} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className={`mt-4 space-y-1 text-[14px] text-ice/85 ${HALO}`}>
              {w ? (
                <>
                  <p>
                    Workplace: {w.workName || 'work'}
                    {w.workSet ? '' : ' (not set on the phone yet)'}.
                  </p>
                  <p>Wake-up alarm {w.shiftLead} minutes before a shift.</p>
                  <p>Lists shown at work: {w.workLists.join(', ') || 'Shopping'}.</p>
                </>
              ) : (
                <p className="text-ice/60">Your phone sends these on its next sync.</p>
              )}
              <button type="button" className={`${pill} mt-3`} onClick={open} disabled={!w}>
                Change
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PayForm({
  pay,
  onDone,
  onCancel,
}: {
  pay: LifeState['pay'][number] | undefined;
  onDone(r: LifeResult): void;
  onCancel(): void;
}) {
  const [v, setV] = useState({
    payRate: String(pay?.payRate ?? ''),
    unpaidBreak: String(pay?.unpaidBreak ?? 30),
    breakAll: pay?.breakAll ?? false,
    payNext: pay?.payNext ?? '',
    payCycle: String(pay?.payCycle ?? 28),
    payWeekOff: pay?.payWeekOff ?? true,
    payLag: String(pay?.payLag ?? 0),
    travel: String(pay?.travel ?? 0),
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((o) => ({ ...o, [k]: e.target.value }));
  return (
    <form
      className="mt-3 grid grid-cols-2 gap-3 text-[12px] text-ice/70"
      onSubmit={(e) => {
        e.preventDefault();
        void window.arc.life
          .save('pay', {
            ...v,
            payRate: Number(v.payRate),
            unpaidBreak: Number(v.unpaidBreak),
            payCycle: Number(v.payCycle),
            payLag: Number(v.payLag),
            travel: Number(v.travel),
          })
          .then(onDone);
      }}
    >
      <label className="flex flex-col gap-1">
        Pay per hour (£)
        <input className={field} inputMode="decimal" value={v.payRate} onChange={set('payRate')} />
      </label>
      <label className="flex flex-col gap-1">
        Unpaid break (min)
        <input
          className={field}
          inputMode="numeric"
          value={v.unpaidBreak}
          onChange={set('unpaidBreak')}
        />
      </label>
      <label className="flex flex-col gap-1">
        The break comes off
        <select
          className={field}
          value={v.breakAll ? '1' : '0'}
          onChange={(e) => setV((o) => ({ ...o, breakAll: e.target.value === '1' }))}
        >
          <option value="0">Shifts over 6 hours only</option>
          <option value="1">Every shift</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Travel to work (min)
        <input className={field} inputMode="numeric" value={v.travel} onChange={set('travel')} />
      </label>
      <label className="flex flex-col gap-1">
        Next payday
        <input className={field} type="date" value={v.payNext} onChange={set('payNext')} />
      </label>
      <label className="flex flex-col gap-1">
        Paid every
        <select className={field} value={v.payCycle} onChange={set('payCycle')}>
          <option value="7">Week</option>
          <option value="14">2 weeks</option>
          <option value="28">4 weeks</option>
          <option value="0">Month</option>
        </select>
      </label>
      <label className="col-span-2 flex flex-col gap-1">
        Each payday pays for
        <select
          className={field}
          value={v.payWeekOff ? '1' : '0'}
          onChange={(e) => setV((o) => ({ ...o, payWeekOff: e.target.value === '1' }))}
        >
          <option value="1">Shifts before the payday’s week (that week isn’t paid yet)</option>
          <option value="0">Shifts up to a set number of days before payday</option>
        </select>
      </label>
      {!v.payWeekOff && (
        <label className="flex flex-col gap-1">
          Days before payday the pay stops
          <input className={field} inputMode="numeric" value={v.payLag} onChange={set('payLag')} />
        </label>
      )}
      <div className="col-span-2 flex gap-2">
        <button type="submit" className={pill}>
          Save
        </button>
        <button type="button" className={pill} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function PayslipsArea({ s, done }: AreaProps) {
  const list = [...s.payslips].sort((a, b) => b.payDate.localeCompare(a.payDate));
  return (
    <div>
      <Label>Payslips</Label>
      {!list.length && (
        <Empty>No payslips yet. Snap one with the phone and it shows up here.</Empty>
      )}
      <ul className="mt-2">
        {list.map((p: Payslip) => (
          <Row
            key={`${p.payDate}|${p.periodStart}`}
            label={`the payslip for ${dayName(p.payDate)}`}
            onRemove={() =>
              void remove(
                'payslips',
                itemKey('payslips', p),
                `the payslip paid ${dayName(p.payDate)}`,
                done,
              )
            }
          >
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <span className="font-alt text-[20px] text-ice">{money(p.net)}</span>
              <span className="text-[13px] text-ice/80">paid {dayName(p.payDate)}</span>
              <span className="text-[12px] text-ice/60">
                {dayName(p.periodStart)} – {dayName(p.periodEnd)}
                {p.hours != null ? ` · ${p.hours} h` : ''}
              </span>
            </div>
            <div className="mt-0.5 text-[12px] text-ice/60">
              Gross {money(p.gross)} · Tax {money(p.tax)} · NI {money(p.ni)} · Pension{' '}
              {money(p.pension)}
              {p.holidayHours != null ? ` · Holiday ${p.holidayHours} h` : ''}
            </div>
          </Row>
        ))}
      </ul>
    </div>
  );
}

function PeopleArea({ s, done }: AreaProps) {
  const [editing, setEditing] = useState<Person | null>(null);
  const [v, setV] = useState({ name: '', phone: '', email: '' });
  const start = (p: Person | null): void => {
    setEditing(p);
    setV({ name: p?.name ?? '', phone: p?.phone ?? '', email: p?.email ?? '' });
  };
  const list = [...s.people].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_320px]">
      <div>
        <Label>People</Label>
        {!list.length && <Empty>Nobody saved yet.</Empty>}
        <ul className="mt-2">
          {list.map((p) => (
            <Row
              key={p.name}
              label={p.name}
              onRemove={() => void remove('people', itemKey('people', p), p.name, done)}
            >
              <button type="button" className="text-left" onClick={() => start(p)}>
                <div className="text-[15px] text-ice hover:text-accent">{p.name}</div>
                <div className="text-[12px] text-ice/60">
                  {[p.phone, p.email].filter(Boolean).join(' · ') || 'No details'}
                </div>
              </button>
            </Row>
          ))}
        </ul>
      </div>
      <form
        className="flex flex-col gap-2 text-[12px] text-ice/70"
        onSubmit={(e) => {
          e.preventDefault();
          void window.arc.life
            .save('people', { ...editing, ...v }, editing ? itemKey('people', editing) : undefined)
            .then((r) => {
              done(r);
              if (r.ok) start(null);
            });
        }}
      >
        <Label>{editing ? `Change ${editing.name}` : 'Add someone'}</Label>
        <input
          className={field}
          aria-label="Name"
          placeholder="Name"
          value={v.name}
          onChange={(e) => setV({ ...v, name: e.target.value })}
        />
        <input
          className={field}
          aria-label="Phone"
          placeholder="Phone (optional)"
          value={v.phone}
          onChange={(e) => setV({ ...v, phone: e.target.value })}
        />
        <input
          className={field}
          aria-label="Email"
          placeholder="Email (optional)"
          value={v.email}
          onChange={(e) => setV({ ...v, email: e.target.value })}
        />
        <div className="flex gap-2">
          <button type="submit" className={pill}>
            {editing ? (
              'Save'
            ) : (
              <>
                <Plus size={12} /> Add
              </>
            )}
          </button>
          {editing && (
            <button type="button" className={pill} onClick={() => start(null)}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function RemindersArea({ s, done }: AreaProps) {
  const now = useClock(60_000).getTime();
  const [what, setWhat] = useState('');
  const [day, setDay] = useState(today());
  const [time, setTime] = useState('18:00');
  const list = s.reminders.filter((r) => r.at > now - 3600_000).sort((a, b) => a.at - b.at);
  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_320px]">
      <div>
        <Label>Reminders</Label>
        {!list.length && <Empty>No reminders coming up.</Empty>}
        <ul className="mt-2">
          {list.map((r) => (
            <Row
              key={`${r.at}|${r.what}`}
              label={r.what}
              onRemove={() =>
                void remove('reminders', itemKey('reminders', r), `“${r.what}”`, done)
              }
            >
              <div className="text-[15px] text-ice">{r.what}</div>
              <div className="text-[12px] text-ice/60">
                {new Date(r.at).toLocaleString('en-GB', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            </Row>
          ))}
        </ul>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const at = new Date(`${day}T${time}`).getTime();
          void window.arc.life.save('reminders', { what, at }).then((r) => {
            done(r);
            if (r.ok) setWhat('');
          });
        }}
      >
        <Label>Add a reminder</Label>
        <input
          className={field}
          aria-label="What"
          placeholder="What to remind you about"
          value={what}
          onChange={(e) => setWhat(e.target.value)}
        />
        <div className="flex gap-2">
          <input
            className={field}
            aria-label="Day"
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
          <input
            className={field}
            aria-label="Time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
        <p className="text-[12px] text-ice/50">Your phone does the reminding.</p>
        <div>
          <button type="submit" className={pill}>
            <Plus size={12} /> Add
          </button>
        </div>
      </form>
    </div>
  );
}

function MoneyArea({ s, done }: AreaProps) {
  return (
    <div>
      <Label>Price watches</Label>
      {!s.priceWatches.length && (
        <Empty>Nothing watched. Ask Alton on the phone to watch a price.</Empty>
      )}
      <ul className="mt-2">
        {s.priceWatches.map((w: PriceWatch) => (
          <Row
            key={w.id}
            label={w.name}
            onRemove={() => void remove('priceWatches', itemKey('priceWatches', w), w.name, done)}
          >
            <div className="flex flex-wrap items-baseline gap-x-6">
              <button
                type="button"
                className="text-left text-[15px] text-ice hover:text-accent"
                onClick={() => void window.arc.app.openUrl(w.url)}
              >
                {w.name}
              </button>
              <span className="font-alt text-[18px] text-ice">{money(w.price)}</span>
              <span className="text-[12px] text-ice/60">lowest {money(w.lowest)}</span>
            </div>
          </Row>
        ))}
      </ul>
      <p className="mt-3 text-[12px] text-ice/50">
        Spending from your bank notifications stays on the phone.
      </p>
    </div>
  );
}

function SleepArea({ s, done }: AreaProps) {
  const sl = s.sleep[0];
  const [hours, setHours] = useState(String(sl?.sleepHours ?? 8));
  useEffect(() => setHours(String(sl?.sleepHours ?? 8)), [sl?.sleepHours]);
  const save = (on: boolean, h: string): void =>
    void window.arc.life.save('sleep', { sleepOn: on, sleepHours: Number(h) }).then(done);
  return (
    <div className={`max-w-[520px] space-y-4 text-[14px] text-ice/85 ${HALO}`}>
      <Label>Sleep</Label>
      <p>
        When it's on, Alton works out a wind-down time before your early shifts so you get enough
        sleep, and your phone nudges you.
      </p>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={sl?.sleepOn ?? false}
          onChange={(e) => save(e.target.checked, hours)}
        />
        Sleep reminders
      </label>
      <label className="flex items-center gap-3">
        Hours of sleep you want
        <input
          className={`${field} w-20`}
          inputMode="decimal"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          onBlur={() => save(sl?.sleepOn ?? false, hours)}
        />
      </label>
    </div>
  );
}

function PromisesArea({ s, done }: AreaProps) {
  const now = useClock(60_000).getTime();
  const [what, setWhat] = useState('');
  const [who, setWho] = useState('');
  const [day, setDay] = useState('');
  const list = openCommitments(s.commitments);
  const tick = (c: Commitment): void =>
    void window.arc.life.save('commitments', { ...c, doneAt: Date.now() }, c.id).then(done);
  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_320px]">
      <div>
        <Label>Promises</Label>
        {!list.length && <Empty>Nothing promised. Add one here, or just tell Alton.</Empty>}
        <ul className="mt-2">
          {list.map((c) => (
            <Row
              key={c.id}
              label={c.what}
              onRemove={() => void remove('commitments', c.id, `“${c.what}”`, done)}
            >
              <div className="text-[15px] text-ice">{c.what}</div>
              <div className="flex items-center gap-3 text-[12px] text-ice/60">
                <span className={c.due !== undefined && c.due < now ? 'text-amber' : ''}>
                  {[
                    c.who ? `For ${c.who}` : '',
                    c.due === undefined
                      ? 'No date'
                      : `${c.due < now ? 'Overdue since' : 'By'} ${new Date(c.due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <button type="button" className={pill} onClick={() => tick(c)}>
                  Done
                  <span className="sr-only">: {c.what}</span>
                </button>
              </div>
            </Row>
          ))}
        </ul>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const due = parseDue(day);
          void window.arc.life
            .save('commitments', { what, who, ...(due === undefined ? {} : { due }) })
            .then((r) => {
              done(r);
              if (!r.ok) return;
              setWhat('');
              setWho('');
              setDay('');
            });
        }}
      >
        <Label>Add a promise</Label>
        <input
          className={field}
          aria-label="Promise"
          placeholder="What you said you’d do"
          value={what}
          onChange={(e) => setWhat(e.target.value)}
        />
        <input
          className={field}
          aria-label="Who it’s for"
          placeholder="Who it’s for (optional)"
          value={who}
          onChange={(e) => setWho(e.target.value)}
        />
        <input
          className={field}
          aria-label="Due"
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
        <p className="text-[12px] text-ice/50">
          Alton mentions overdue and due-tomorrow ones once a day on this PC.
        </p>
        <div>
          <button type="submit" className={pill}>
            <Plus size={12} /> Add
          </button>
        </div>
      </form>
    </div>
  );
}

async function remove(
  c: Collection,
  key: string,
  what: string,
  done: (r: LifeResult) => void,
): Promise<void> {
  const yes = await askConfirm({
    title: `Remove ${what}?`,
    body: 'It’s removed from your phone too, next time it syncs.',
    confirm: 'Remove',
    danger: true,
  });
  if (yes) done(await window.arc.life.remove(c, key));
}

/* ── The screen ────────────────────────────────────────────────────────────────────────── */

export function LifeTab() {
  const [s, setS] = useState<LifeState>(EMPTY);
  const [area, setArea] = useState<Area>('work');
  const [msg, setMsg] = useState<LifeResult | null>(null);
  const now = useClock(60_000).getTime();
  const load = useCallback(
    () =>
      void window.arc.life
        .state()
        .then(setS)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);
  const done = useCallback(
    (r: LifeResult) => {
      setMsg(r);
      load();
    },
    [load],
  );

  const pd = s.payday[0];
  const next = s.shifts.find((x) => new Date(x.end).getTime() > now);
  const sl = s.sleep[0];
  const props: AreaProps = { s, done };

  return (
    <div className="flex h-full min-h-0 flex-col gap-8 overflow-y-auto px-2 pb-4 pt-2">
      <div className="grid shrink-0 grid-cols-1 gap-8 sm:grid-cols-3">
        <Glance
          label="Next payday"
          big={pd ? money(pd.net) : '—'}
          sub={
            pd
              ? `${dayName(pd.day)} · ${pd.hours} h over ${pd.shifts} shift${pd.shifts === 1 ? '' : 's'} (${money(pd.gross)} before tax)`
              : 'Set up pay below; your phone works it out'
          }
        />
        <Glance
          label={next && new Date(next.start).getTime() <= now ? 'At work' : 'Next shift'}
          big={next ? next.start.slice(11, 16) : 'None'}
          sub={
            next
              ? `${dayName(next.start)}${next.location ? ` · ${next.location}` : ''}`
              : 'No shifts coming up'
          }
        />
        <Glance
          label="Sleep"
          big={sl?.sleepOn ? `${sl.sleepHours} h` : 'Off'}
          sub={sl?.sleepOn ? 'Wind-down reminders are on' : 'Turn on in Sleep below'}
        />
      </div>

      <nav aria-label="Life areas" className="flex shrink-0 flex-wrap justify-center gap-1">
        {AREAS.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-current={area === a.id ? 'page' : undefined}
            onClick={() => {
              setArea(a.id);
              setMsg(null);
            }}
            className={`rounded-full px-4 py-1 text-[13px] transition ${
              area === a.id ? 'bg-accent/15 text-ice' : `text-text-muted hover:text-ice ${HALO}`
            }`}
          >
            {a.label}
          </button>
        ))}
      </nav>

      {msg && (
        <p
          role="status"
          className={`text-center text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'} ${HALO}`}
        >
          {msg.message}
        </p>
      )}

      <div className="mx-auto w-full max-w-[1100px]">
        {area === 'work' && <WorkArea {...props} />}
        {area === 'payslips' && <PayslipsArea {...props} />}
        {area === 'people' && <PeopleArea {...props} />}
        {area === 'reminders' && <RemindersArea {...props} />}
        {area === 'promises' && <PromisesArea {...props} />}
        {area === 'money' && <MoneyArea {...props} />}
        {area === 'sleep' && <SleepArea {...props} />}
      </div>
    </div>
  );
}
