import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LifeRecord } from '@shared/life-sync';
import { LifeStore } from '../../src/main/services/life-store';
import { ShiftStore } from '../../src/main/services/shift-store';
import { lifeInfo } from '../../src/main/services/life-info';
import { recoveries } from '../../src/main/services/safe-json';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'alton-life-'));
  recoveries.length = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const slip = (payDate: string, net: number): LifeRecord => ({
  id: `payslips:${payDate}|x`,
  updatedAt: 100,
  data: {
    periodStart: 'x',
    periodEnd: 'y',
    payDate,
    hours: 120,
    rate: 12.5,
    gross: 1500,
    tax: 100,
    ni: 50,
    pension: 40,
    net,
  },
});

describe('the PC’s Life store', () => {
  it('merges, saves, reloads, and keeps deletions', () => {
    const f = join(dir, 'life.json');
    const a = new LifeStore(f);
    expect(
      a.merge([
        { id: 'people:mum', updatedAt: 10, data: { name: 'Mum' } },
        slip('2026-11-27', 1310),
        { id: 'junk', updatedAt: 1 },
      ]),
    ).toBe(2);
    expect(a.merge([{ id: 'people:mum', updatedAt: 20, deleted: true }])).toBe(1);
    expect(a.merge('nonsense')).toBe(0);
    const b = new LifeStore(f);
    expect(b.items('people')).toEqual([]);
    expect(b.items('payslips')).toHaveLength(1);
    expect(b.records().find((r) => r.id === 'people:mum')).toEqual({
      id: 'people:mum',
      updatedAt: 20,
      deleted: true,
    });
  });

  it('a damaged file is set aside and the last good copy used', () => {
    const f = join(dir, 'life.json');
    const a = new LifeStore(f);
    a.merge([slip('2026-11-27', 1310)]);
    new LifeStore(f); // a good load keeps the copy
    writeFileSync(f, '{"payslips:');
    const b = new LifeStore(f);
    expect(b.items('payslips')).toHaveLength(1);
    expect(readdirSync(dir).some((n) => n.startsWith('life.json.damaged-'))).toBe(true);
  });
});

describe('life_info (what Alton on the PC can answer)', () => {
  it('payday as the phone worked it out, latest payslips first, pay settings', () => {
    const life = new LifeStore();
    life.merge([
      slip('2026-10-30', 1200),
      slip('2026-11-27', 1310),
      {
        id: 'payday:next',
        updatedAt: 5,
        data: {
          day: '2026-12-11',
          periodStart: '2026-11-09',
          periodEnd: '2026-12-07',
          hours: 98.5,
          gross: 1231.25,
          net: 1104.2,
          shifts: 13,
          at: 0,
        },
      },
      {
        id: 'pay:settings',
        updatedAt: 5,
        data: {
          payRate: 12.5,
          unpaidBreak: 30,
          breakAll: false,
          payNext: '2026-12-11',
          payCycle: 28,
          payLag: 0,
          payWeekOff: true,
          travel: 0,
        },
      },
    ]);
    const all = lifeInfo({ life, shifts: new ShiftStore() }, { what: 'all' }) as {
      payday: unknown;
      payslips: Array<{ payDate: string }>;
      pay: unknown;
    };
    expect(all.payday).toMatchObject({
      day: '2026-12-11',
      paysFor: '2026-11-09 to the day before 2026-12-07',
      gross: '£1231.25',
      estimatedTakeHome: '£1104.20',
    });
    expect(all.payslips.map((s) => s.payDate)).toEqual(['2026-11-27', '2026-10-30']);
    expect(all.pay).toMatchObject({ paidEvery: '4 week(s)', paydayWeekPaid: false });
    const only = lifeInfo({ life, shifts: new ShiftStore() }, { what: 'people' }) as Record<
      string,
      unknown
    >;
    expect(Object.keys(only)).toEqual(['people']);
  });

  it('says plainly when nothing has synced yet', () => {
    const r = lifeInfo({ life: new LifeStore(), shifts: new ShiftStore() }, { what: 'payday' }) as {
      payday: string;
    };
    expect(r.payday).toMatch(/Not synced yet/);
  });
});
