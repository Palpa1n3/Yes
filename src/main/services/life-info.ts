/** The life_info tool (EXPANSION-PLAN.md, Stage D2a): the phone's Life data on the PC,
 *  read-only. Payday figures are the phone's own working-out (it has every shift). */
import type { MainContext } from '../context';
import { shiftsInfo, workInfo } from './work-tool';

const money = (n: number | null | undefined): string | null =>
  typeof n === 'number' && Number.isFinite(n) ? `£${n.toFixed(2)}` : null;

export function lifeInfo(ctx: Pick<MainContext, 'life' | 'shifts'>, raw: unknown): unknown {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const what = typeof o.what === 'string' ? o.what : 'all';
  const l = ctx.life;
  const out: Record<string, unknown> = {};
  const want = (k: string): boolean => what === 'all' || what === k;
  if (want('shifts')) out.shifts = shiftsInfo(ctx, o);
  if (want('work')) out.work = workInfo(ctx);

  if (want('payday')) {
    const p = l.items('payday')[0];
    out.payday = p
      ? {
          day: p.day,
          paysFor: `${p.periodStart} to the day before ${p.periodEnd}`,
          hours: p.hours,
          shifts: p.shifts,
          gross: money(p.gross),
          estimatedTakeHome: money(p.net),
          workedOutOnPhone: new Date(p.at).toLocaleString('en-GB'),
        }
      : 'Not synced yet: open the phone app once (paired with this PC) so it can send its payday.';
  }
  if (want('payslips'))
    out.payslips = l
      .items('payslips')
      .sort((a, b) => b.payDate.localeCompare(a.payDate))
      .slice(0, what === 'payslips' ? 6 : 2)
      .map((s) => ({
        payDate: s.payDate,
        period: `${s.periodStart} to ${s.periodEnd}`,
        hours: s.hours,
        gross: money(s.gross),
        tax: money(s.tax),
        ni: money(s.ni),
        pension: money(s.pension),
        net: money(s.net),
      }));
  if (want('pay')) {
    const p = l.items('pay')[0];
    out.pay = p
      ? {
          hourlyRate: money(p.payRate),
          unpaidBreakMinutes: p.unpaidBreak,
          breakOn: p.breakAll ? 'every shift' : 'shifts over 6 hours',
          paidEvery: p.payCycle === 0 ? 'month' : `${p.payCycle / 7} week(s)`,
          paydayWeekPaid: !p.payWeekOff,
          knownPayday: p.payNext,
        }
      : null;
  }
  if (want('people'))
    out.people = l
      .items('people')
      .map((p) => p.name)
      .sort();
  if (want('watches'))
    out.priceWatches = l.items('priceWatches').map((w) => ({
      item: w.name,
      price: money(w.price),
      lowest: money(w.lowest),
      checked: w.checked ? new Date(w.checked).toLocaleDateString('en-GB') : null,
    }));
  if (want('reminders'))
    out.reminders = l
      .items('reminders')
      .filter((r) => r.at > Date.now())
      .sort((a, b) => a.at - b.at)
      .slice(0, 10)
      .map((r) => ({ what: r.what, at: new Date(r.at).toLocaleString('en-GB') }));
  if (want('sleep')) {
    const s = l.items('sleep')[0];
    out.sleep = s ? { on: s.sleepOn, hoursWanted: s.sleepHours } : null;
  }
  return out;
}
