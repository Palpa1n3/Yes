/* Life on the PC (EXPANSION-PLAN.md, Stage D2b), in the orbit look: no boxes, big glances at the
 * top (payday, next shift, sleep), then one area at a time. Everything here is shared with the
 * phone: edits reach it on its next sync, and the later change wins on either side. */
import { Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { useClock } from '@renderer/hooks/useClock';
import { itemKey } from '@shared/life-sync';
import type { LifeResult, LifeState } from '@shared/life-edit';
import type { Collection } from '@shared/life-sync';
import type { Payslip, PriceWatch } from '@shared/money';
import type { Person } from '@shared/phone';
import { describeShift, type Shift } from '@shared/shifts';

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
};

type Area = 'work' | 'payslips' | 'people' | 'reminders' | 'money' | 'sleep';
const AREAS: Array<{ id: Area; label: string }> = [
  { id: 'work', label: 'Shifts & pay' },
  { id: 'payslips', label: 'Payslips' },
  { id: 'people', label: 'People' },
  { id: 'reminders', label: 'Reminders' },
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
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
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

function WorkArea({ s, done }: AreaProps) {
  const [day, setDay] = useState(today());
  const [from, setFrom] = useState('07:00');
  const [to, setTo] = useState('15:00');
  const [title, setTitle] = useState('');
  const [where, setWhere] = useState('');
  const pay = s.pay[0];
  const [edit, setEdit] = useState(false);
  return (
    <div className="grid gap-10 md:grid-cols-2">
      <div>
        <Label>Upcoming shifts</Label>
        <ul className="mt-2">
          {s.shifts.slice(0, 12).map((x: Shift) => (
            <Row key={x.start}>
              <div className="text-[14px] text-ice">{describeShift(x)}</div>
              <div className="text-[12px] text-ice/60">
                {[x.title, x.location].filter(Boolean).join(' · ')}
              </div>
            </Row>
          ))}
        </ul>
        {!s.shifts.length && <Empty>No upcoming shifts. Add one below, or from the phone.</Empty>}
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void window.arc.life.addShift(day, from, to, title, where).then(done);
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
            <Plus size={12} /> Add shift
          </button>
        </form>
        <p className="mt-2 text-[12px] text-ice/50">
          Changing or removing shifts is done on the phone, which keeps your rota.
        </p>
      </div>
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
    <div className="grid gap-10 md:grid-cols-[1fr_320px]">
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
    <div className="grid gap-10 md:grid-cols-[1fr_320px]">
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
        {area === 'money' && <MoneyArea {...props} />}
        {area === 'sleep' && <SleepArea {...props} />}
      </div>
    </div>
  );
}
