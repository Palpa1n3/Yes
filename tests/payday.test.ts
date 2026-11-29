import { describe, expect, it } from 'vitest';
import { nextPayday, paydays, payPeriod, periodPay, ukTakeHome } from '../src/shared/shifts';

describe('paydays', () => {
  it('counts every 4 weeks both ways from a known payday', () => {
    expect(paydays('2026-12-11', 28, new Date(2026, 10, 1), new Date(2027, 1, 28))).toEqual([
      '2026-11-13',
      '2026-12-11',
      '2027-01-08',
      '2027-02-05',
    ]);
    expect(nextPayday('2026-12-11', 28, new Date(2026, 10, 21))).toBe('2026-12-11');
    expect(nextPayday('2026-12-11', 28, new Date(2026, 11, 12))).toBe('2027-01-08');
  });

  it('monthly paydays keep the date (or the month end)', () => {
    expect(paydays('2026-01-31', 0, new Date(2026, 1, 1), new Date(2026, 3, 30))).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('works out the pay period and what it pays', () => {
    const p = payPeriod('2026-12-11', 28, 7);
    expect(p).toEqual({ start: '2026-11-06', end: '2026-12-04' });
    const sh = (d: string) => ({ title: 'Tesco', start: `${d}T09:00`, end: `${d}T17:00` });
    const pay = periodPay(
      [sh('2026-11-05'), sh('2026-11-10'), sh('2026-12-03'), sh('2026-12-04')],
      p!,
      12.5,
      30,
    );
    expect(pay).toEqual({ hours: 15, gross: 187.5, shifts: 2 });
  });

  it('estimates UK take-home', () => {
    expect(ukTakeHome(800, 28)).toBe(800); // under the tax-free amount
    expect(ukTakeHome(1500, 28)).toBeCloseTo(1500 - (1500 - 12570 / 13) * 0.28, 2);
  });
});

describe('the payday’s own week isn’t paid (owner’s pay, 29 Nov 2026)', () => {
  it('pays the 4 weeks before the payday’s week', () => {
    // Paid on Friday 11 Dec 2026: that week (Mon 7 Dec) isn't paid, so 9 Nov to Sun 6 Dec.
    expect(payPeriod('2026-12-11', 28, 0, true)).toEqual({
      start: '2026-11-09',
      end: '2026-12-07',
    });
    // A Monday payday: its week starts that day.
    expect(payPeriod('2026-12-07', 28, 0, true)).toEqual({
      start: '2026-11-09',
      end: '2026-12-07',
    });
    // A Sunday payday is the end of its week (Mon 30 Nov to Sun 6 Dec isn't paid).
    expect(payPeriod('2026-12-06', 28, 0, true)).toEqual({
      start: '2026-11-02',
      end: '2026-11-30',
    });
    // The days setting is ignored with this on.
    expect(payPeriod('2026-12-11', 28, 3, true)).toEqual(payPeriod('2026-12-11', 28, 0, true));
  });

  it('back-to-back paydays cover every day once', () => {
    const a = payPeriod('2026-12-11', 28, 0, true);
    const b = payPeriod('2027-01-08', 28, 0, true);
    expect(a?.end).toBe(b?.start);
  });

  it('a shift in the pay week goes to the next payday', () => {
    const sh = (d: string) => ({ title: 'Work', start: `${d}T09:00`, end: `${d}T17:00` });
    const shifts = [sh('2026-12-04'), sh('2026-12-08'), sh('2026-12-10')];
    const now = payPeriod('2026-12-11', 28, 0, true);
    expect(now && periodPay(shifts, now, 10, 0).shifts).toBe(1); // only 4 Dec
    const next = payPeriod('2027-01-08', 28, 0, true);
    expect(next && periodPay(shifts, next, 10, 0).shifts).toBe(2); // 8 and 10 Dec
  });
});
