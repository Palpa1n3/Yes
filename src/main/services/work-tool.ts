/** Work in Alton's PC chat (1.55): the rota, pay per shift, and changes to shifts and at-work
 *  notes. Changes go into the Life records, so the phone gets them on its next sync; changing or
 *  removing a shift asks the user first. Only once the phone keeps its rota there (1.55+). */
import { editRecords, putRecord, removeRecord, shiftFrom } from '@shared/life-edit';
import {
  cleanShifts,
  describeShift,
  paidHours,
  shiftKey,
  tooOld,
  weekPay,
  withWas,
  type Shift,
} from '@shared/shifts';
import type { MainContext } from '../context';

type Ctx = Pick<MainContext, 'life' | 'shifts' | 'audit' | 'askApproval'>;

const money = (n: number): string => `£${n.toFixed(2)}`;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ALARM =
  'The phone already set a wake-up alarm for this shift; apps can’t take alarms back, so tell the user to turn the old one off in their Clock app.';

const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The rota between two days (default: today and the next 4 weeks), with pay per shift. */
export function shiftsInfo(
  ctx: Pick<Ctx, 'life' | 'shifts'>,
  raw: unknown,
  now = new Date(),
): unknown {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const from = typeof o.from === 'string' && DATE.test(o.from) ? o.from : localDay(now);
  const later = new Date(now);
  later.setDate(later.getDate() + 28);
  const to = typeof o.to === 'string' && DATE.test(o.to) ? o.to : localDay(later);
  const pay = ctx.life.items('pay')[0];
  const shifts = ctx.shifts
    .all()
    .filter((s) => s.start.slice(0, 10) >= from && s.start.slice(0, 10) <= to);
  const rate = pay?.payRate ?? 0;
  const brk = pay?.unpaidBreak ?? 0;
  const over = pay?.breakAll ? 0 : 6;
  const list = shifts.map((s) => {
    const h = paidHours(s, brk, over);
    return {
      shift: describeShift(s),
      start: s.start,
      job: s.title,
      ...(s.location ? { where: s.location } : {}),
      paidHours: Math.round(h * 100) / 100,
      ...(rate > 0 ? { payBeforeTax: money(h * rate) } : {}),
      ...(s.alarm ? { alarmSetOnPhone: true } : {}),
    };
  });
  const hours = list.reduce((n, s) => n + s.paidHours, 0);
  return {
    from,
    to,
    shifts: list,
    totalPaidHours: Math.round(hours * 100) / 100,
    ...(rate > 0
      ? {
          totalBeforeTax: money(hours * rate),
          thisWeekBeforeTax: money(weekPay(ctx.shifts.all(), rate, brk, now, over)),
        }
      : { pay: 'Pay isn’t set up yet (Life → Shifts & pay).' }),
    canChange: ctx.shifts.synced()
      ? true
      : 'Only adding: the phone app needs updating (1.55 or later) before shifts can be changed or removed from the PC.',
  };
}

/** At-work notes and the work settings. */
export function workInfo(ctx: Pick<Ctx, 'life'>): unknown {
  const w = ctx.life.items('work')[0];
  return {
    atWorkNotes: ctx.life
      .items('workNotes')
      .sort((a, b) => b.at - a.at)
      .map((n) => n.text),
    workplace: w ? w.workName : null,
    workplaceSetOnPhone: w?.workSet ?? false,
    wakeUpAlarmMinutesBeforeShift: w?.shiftLead ?? null,
    listsShownAtWork: w?.workLists ?? [],
  };
}

function findShift(ctx: Ctx, start: unknown): Shift | string {
  if (typeof start !== 'string' || !start)
    return 'Say which shift (its start, like 2026-12-10T07:00).';
  const all = ctx.shifts.all();
  const exact = all.filter((s) => s.start === start.slice(0, 16));
  const day = all.filter((s) => s.start.slice(0, 10) === start.slice(0, 10));
  const hit = exact.length === 1 ? exact : day.length === 1 ? day : [];
  if (hit[0]) return hit[0];
  return day.length
    ? `More than one shift that day: ${day.map((s) => s.start).join(', ')}. Say which start.`
    : `No shift found at ${start}.`;
}

/** The work_rota tool. */
export async function workRota(ctx: Ctx, raw: unknown, now = Date.now()): Promise<unknown> {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const s = (k: string): string => (typeof o[k] === 'string' ? (o[k] as string) : '');
  const action = s('action');
  const synced = ctx.shifts.synced();

  if (action === 'add_shift') {
    const sh = shiftFrom(s('day'), s('from'), s('to'), s('job'), s('where'));
    if ('error' in sh) return { ok: false, error: sh.error };
    // A shift already worked goes in too: it counts towards pay.
    if (tooOld(sh, now))
      return { ok: false, error: 'That’s more than 10 weeks ago, which the rota doesn’t keep.' };
    if (synced) ctx.life.merge([putRecord('shifts', { ...sh, by: 'pc' }, now)]);
    else ctx.shifts.merge([sh]);
    ctx.audit.add('action', `Shift added from chat: ${sh.start}`);
    return { ok: true, added: describeShift(sh), note: 'The phone gets it on its next sync.' };
  }

  if (action === 'add_shifts') {
    const r = addShiftsToRota(ctx, o.shifts, now);
    return {
      ok: r.added.length > 0,
      added: r.added.map(describeShift),
      ...(r.already ? { alreadyOnRota: r.already } : {}),
      ...(r.finished ? { skippedFinished: r.finished } : {}),
      ...(r.clashes.length
        ? { overlaps: r.clashes, note: 'Ask whether to remove the old shifts that overlap.' }
        : {}),
      tell: 'List the added shifts back so the user can check them against their app.',
    };
  }

  if (!synced)
    return {
      ok: false,
      error:
        'The phone app needs updating (1.55 or later) before shifts, at-work notes and work settings can be changed from the PC. Adding a shift works now.',
    };

  if (action === 'add_note') {
    const r = editRecords('workNotes', { text: s('text'), at: now }, undefined, now);
    if ('error' in r) return { ok: false, error: r.error };
    ctx.life.merge(r.records);
    ctx.audit.add('action', 'At-work note added from chat');
    const set = ctx.life.items('work')[0]?.workSet;
    return {
      ok: true,
      note: set
        ? 'The phone shows it when the user gets to work.'
        : 'Saved, but the workplace isn’t set on the phone yet, so it can’t show on arrival until it is.',
    };
  }

  if (action === 'change_shift' || action === 'remove_shift') {
    const old = findShift(ctx, o.start);
    if (typeof old === 'string') return { ok: false, error: old };
    if (action === 'remove_shift') {
      const yes = await ctx.askApproval?.(
        `Remove your shift ${describeShift(old)}?`,
        'It’s removed from your phone too, next time it syncs.',
      );
      if (!yes) return { ok: false, error: 'The user said no; nothing was removed.' };
      ctx.life.merge([removeRecord('shifts', shiftKey(old), now)]);
      ctx.audit.add('action', `Shift removed from chat: ${old.start}`);
      return { ok: true, removed: describeShift(old), ...(old.alarm ? { alarm: ALARM } : {}) };
    }
    const sh = shiftFrom(
      s('day') || old.start.slice(0, 10),
      s('from') || old.start.slice(11, 16),
      s('to') || old.end.slice(11, 16),
      s('job') || old.title,
      typeof o.where === 'string' ? s('where') : (old.location ?? ''),
    );
    if ('error' in sh) return { ok: false, error: sh.error };
    const yes = await ctx.askApproval?.(
      `Change your shift ${describeShift(old)}?`,
      `To ${describeShift(sh)}${sh.title !== old.title ? ` (${sh.title})` : ''}. Your phone gets it next time it syncs.`,
    );
    if (!yes) return { ok: false, error: 'The user said no; nothing was changed.' };
    const r = editRecords(
      'shifts',
      withWas(old, { ...sh, by: old.by ?? 'pc' }),
      shiftKey(old),
      now,
    );
    if ('error' in r) return { ok: false, error: r.error };
    ctx.life.merge(r.records);
    ctx.audit.add('action', `Shift changed from chat: ${old.start} → ${sh.start}`);
    const moved = shiftKey(sh) !== shiftKey(old);
    return { ok: true, now: describeShift(sh), ...(old.alarm && moved ? { alarm: ALARM } : {}) };
  }

  return { ok: false, error: 'Unknown action.' };
}

/** Add shifts read from a rota (pictures, chat): each goes in on its own, so shifts already on
 *  the rota stay; ones that have already finished, or are there already, are skipped. */
export function addShiftsToRota(
  ctx: Pick<Ctx, 'life' | 'shifts' | 'audit'>,
  raw: unknown,
  now = Date.now(),
): { added: Shift[]; already: number; finished: number; clashes: string[] } {
  const incoming = cleanShifts(raw);
  const have = ctx.shifts.all();
  // A shift the user changed still counts as its rota times being there already.
  const keys = new Set(have.flatMap((h) => (h.was ? [shiftKey(h), h.was] : [shiftKey(h)])));
  const added: Shift[] = [];
  const clashes: string[] = [];
  let already = 0;
  let finished = 0;
  for (const s of incoming) {
    if (new Date(s.end).getTime() <= now) finished++;
    else if (keys.has(shiftKey(s))) already++;
    else {
      added.push(s);
      for (const h of have)
        if (h.start < s.end && s.start < h.end)
          clashes.push(`${describeShift(s)} overlaps ${describeShift(h)}`);
    }
  }
  if (added.length) {
    if (ctx.shifts.synced())
      ctx.life.merge(added.map((s) => putRecord('shifts', { ...s, by: 'pc' }, now)));
    else ctx.shifts.merge(added);
    ctx.audit.add('action', `${added.length} shift(s) added from a rota on the PC`);
  }
  return { added, already, finished, clashes };
}
