/** Editing Life data on the PC (EXPANSION-PLAN.md, Stage D2b). Everything the Life screen
 *  changes is checked here and turned into sync v2 records, so the phone only ever receives
 *  well-formed items (it puts them straight into its own lists). Pure; tested in
 *  tests/life-edit.test.ts. */
import { itemKey, type Collection, type LifeData, type LifeRecord } from './life-sync';
import type { Shift } from './shifts';

/** What the Life screen can add or change (payslips, price watches and the payday working-out
 *  come from the phone; the PC can only remove those). */
export type EditableCollection = 'people' | 'reminders' | 'pay' | 'sleep';
export const EDITABLE: EditableCollection[] = ['people', 'reminders', 'pay', 'sleep'];
export const REMOVABLE: Collection[] = ['people', 'reminders', 'payslips', 'priceWatches'];

export interface LifeState extends LifeData {
  /** Upcoming shifts (the phone owns the rota; the PC can add shifts). */
  shifts: Shift[];
}

export interface LifeResult {
  ok: boolean;
  message: string;
}

const str = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? Array.from(v, (ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch))
        .join('')
        .trim()
        .slice(0, max)
    : '';
const num = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A checked copy of an item, or an error in plain words. */
export function cleanItem(
  c: EditableCollection,
  raw: unknown,
): { item: unknown } | { error: string } {
  const o = (raw ?? {}) as Record<string, unknown>;
  switch (c) {
    case 'people': {
      const name = str(o.name, 80);
      if (!name) return { error: 'Give them a name.' };
      const phone = str(o.phone, 32).replace(/[^\d+()\s-]/g, '');
      const email = str(o.email, 120);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return { error: 'That email address doesn’t look right.' };
      const snap = str(o.snap, 60);
      return {
        item: {
          name,
          ...(phone ? { phone } : {}),
          ...(email ? { email } : {}),
          ...(snap ? { snap } : {}),
        },
      };
    }
    case 'reminders': {
      const what = str(o.what, 200);
      const at = num(o.at, 0, 8.64e15);
      if (!what) return { error: 'Say what to remind you about.' };
      if (at === null) return { error: 'Pick when.' };
      return { item: { what, at: Math.round(at) } };
    }
    case 'pay': {
      const payRate = num(o.payRate, 0, 1000);
      const unpaidBreak = num(o.unpaidBreak, 0, 240);
      const travel = num(o.travel, 0, 1000) ?? 0;
      const payLag = num(o.payLag, 0, 60) ?? 0;
      const cycle = num(o.payCycle, 0, 28);
      const payNext = str(o.payNext, 10);
      if (payRate === null) return { error: 'The hourly rate needs to be a number.' };
      if (unpaidBreak === null) return { error: 'The unpaid break needs to be minutes.' };
      if (cycle === null || ![0, 7, 14, 28].includes(cycle))
        return { error: 'Pay comes weekly, every 2 weeks or every 4 weeks.' };
      if (payNext && !DATE.test(payNext)) return { error: 'Pick the next payday.' };
      return {
        item: {
          payRate,
          unpaidBreak,
          breakAll: o.breakAll === true,
          payNext,
          payCycle: cycle as 0 | 7 | 14 | 28,
          payLag,
          payWeekOff: o.payWeekOff !== false,
          travel,
        },
      };
    }
    case 'sleep': {
      const hours = num(o.sleepHours, 4, 12);
      if (hours === null) return { error: 'Sleep is between 4 and 12 hours.' };
      return { item: { sleepOn: o.sleepOn === true, sleepHours: hours } };
    }
  }
}

/** A changed or new item as a record (newer than anything before it, so it wins everywhere). */
export function putRecord(c: Collection, item: unknown, now: number): LifeRecord {
  return { id: `${c}:${itemKey(c, item)}`, updatedAt: now, data: item };
}

/** Removing an item: a deletion record, which the phone also takes. */
export function removeRecord(c: Collection, key: string, now: number): LifeRecord {
  return { id: `${c}:${key}`, updatedAt: now, deleted: true };
}

/** Records for saving an edit. If the edit changed what identifies the item (a person's
 *  name, a reminder's time), the old one is removed so it isn't left behind as a duplicate. */
export function editRecords(
  c: EditableCollection,
  raw: unknown,
  previousKey: string | undefined,
  now: number,
): { records: LifeRecord[] } | { error: string } {
  const r = cleanItem(c, raw);
  if ('error' in r) return r;
  const rec = putRecord(c, r.item, now);
  const out = [rec];
  if (previousKey && `${c}:${previousKey}` !== rec.id) out.push(removeRecord(c, previousKey, now));
  return { records: out };
}

/** A shift added on the PC, checked ("2026-12-01", "07:00", "15:00"; overnight is fine). */
export function shiftFrom(
  day: string,
  from: string,
  to: string,
  title: string,
  location: string,
): Shift | { error: string } {
  if (!DATE.test(day)) return { error: 'Pick the day.' };
  const T = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!T.test(from) || !T.test(to)) return { error: 'Times look like 07:00.' };
  if (from === to) return { error: 'The shift needs to end after it starts.' };
  let endDay = day;
  if (to < from) {
    const d = new Date(`${day}T12:00`);
    d.setDate(d.getDate() + 1);
    endDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const loc = str(location, 80);
  return {
    title: str(title, 80) || 'Work',
    start: `${day}T${from}`,
    end: `${endDay}T${to}`,
    ...(loc ? { location: loc } : {}),
  };
}
