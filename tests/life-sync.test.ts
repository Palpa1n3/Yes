import { describe, expect, it } from 'vitest';
import {
  applyRecords,
  detectChanges,
  fingerprint,
  itemKey,
  liveItems,
  mergeRecords,
  type LifeData,
  type LifeRecord,
} from '@shared/life-sync';

const empty = (): LifeData => ({
  people: [],
  payslips: [],
  priceWatches: [],
  reminders: [],
  pay: [],
  sleep: [],
  payday: [],
  shifts: [],
  commitments: [], practice: [],
  workNotes: [],
  work: [],
});
const pay = {
  payRate: 12.5,
  unpaidBreak: 30,
  breakAll: false,
  payNext: '2026-12-11',
  payCycle: 28 as const,
  payLag: 0,
  payWeekOff: true,
  travel: 0,
};

describe('life sync: keys and fingerprints', () => {
  it('keys things that have no id by what identifies them', () => {
    expect(itemKey('people', { name: '  Mum ' })).toBe('mum');
    expect(itemKey('payslips', { payDate: '2026-11-27', periodStart: '2026-10-26' })).toBe(
      '2026-11-27|2026-10-26',
    );
    expect(itemKey('reminders', { what: 'Bins', at: 5 })).toBe('5|bins');
    expect(itemKey('pay', pay)).toBe('settings');
  });
  it('fingerprints ignore key order', () => {
    expect(fingerprint({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(
      fingerprint({ b: [1, { d: 3, c: 2 }], a: 1 }),
    );
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
  });
});

describe('life sync: the phone notices its own changes', () => {
  it('new, unchanged, changed and deleted items', () => {
    const d = { ...empty(), people: [{ name: 'Mum', phone: '07700 900001' }], pay: [pay] };
    const first = detectChanges(d, {}, 100);
    expect(first.records.map((r) => [r.id, r.updatedAt])).toEqual([
      ['people:mum', 100],
      ['pay:settings', 100],
    ]);
    // Nothing changed: the old times stay.
    const same = detectChanges(d, first.meta, 200);
    expect(same.records.map((r) => r.updatedAt)).toEqual([100, 100]);
    // Pay changed, Mum removed.
    const d2 = { ...empty(), pay: [{ ...pay, payRate: 13 }] };
    const after = detectChanges(d2, same.meta, 300);
    expect(after.records).toEqual([
      { id: 'pay:settings', updatedAt: 300, data: { ...pay, payRate: 13 } },
      { id: 'people:mum', updatedAt: 300, deleted: true },
    ]);
    // The deletion keeps its time on later syncs.
    expect(detectChanges(d2, after.meta, 400).records[1]).toEqual({
      id: 'people:mum',
      updatedAt: 300,
      deleted: true,
    });
  });
});

describe('life sync: merging on the PC', () => {
  it('the later change wins; ties and older changes are ignored; junk is refused', () => {
    const a: LifeRecord = { id: 'people:mum', updatedAt: 100, data: { name: 'Mum' } };
    const b: LifeRecord = { id: 'people:mum', updatedAt: 200, data: { name: 'Mum', phone: '1' } };
    let { store, changed } = mergeRecords({}, [a]);
    expect(changed).toBe(1);
    ({ store, changed } = mergeRecords(store, [b, a]));
    expect(changed).toBe(1);
    expect(store['people:mum']).toEqual(b);
    ({ store, changed } = mergeRecords(store, [
      { id: 'people:mum', updatedAt: 200, data: { name: 'Other' } },
      { id: 'secrets:key', updatedAt: 999, data: 'x' } as LifeRecord,
      { id: 'people:x', updatedAt: Number.NaN } as LifeRecord,
    ]));
    expect(changed).toBe(0);
    ({ store } = mergeRecords(store, [{ id: 'people:mum', updatedAt: 300, deleted: true }]));
    expect(liveItems(store, 'people')).toEqual([]);
    expect(store['people:mum']).toEqual({ id: 'people:mum', updatedAt: 300, deleted: true });
  });
});

describe('life sync: round trips between phone and PC', () => {
  it('edits on both sides end up the same on both, with no duplicates', () => {
    // Phone has Mum and pay; sends.
    let phone = { ...empty(), people: [{ name: 'Mum' }], pay: [pay] };
    let sent = detectChanges(phone, {}, 100);
    let pc = mergeRecords({}, sent.records).store;
    // PC edits pay later (e.g. from the Life screen); phone adds Dad meanwhile.
    pc = mergeRecords(pc, [
      { id: 'pay:settings', updatedAt: 150, data: { ...pay, payRate: 14 } },
    ]).store;
    phone = { ...phone, people: [...phone.people, { name: 'Dad' }] };
    sent = detectChanges(phone, sent.meta, 160);
    pc = mergeRecords(pc, sent.records).store;
    // PC's pay edit (150) is older than nothing the phone changed in pay (still 100): PC's wins.
    expect(liveItems(pc, 'pay')).toEqual([{ ...pay, payRate: 14 }]);
    // Phone takes the PC's state back.
    const back = applyRecords(phone, sent.meta, Object.values(pc));
    expect(back.data.pay).toEqual([{ ...pay, payRate: 14 }]);
    expect(back.data.people.map((p) => p.name).sort()).toEqual(['Dad', 'Mum']);
    // Next sync from the phone sees no changes of its own (nothing echoes back).
    const again = detectChanges(back.data, back.meta, 999);
    expect(again.records.every((r) => r.updatedAt < 999)).toBe(true);
  });

  it('a deletion on the PC removes it on the phone, and a newer phone edit beats an older PC one', () => {
    const phone = { ...empty(), people: [{ name: 'Mum' }, { name: 'Sam' }] };
    const s = detectChanges(phone, {}, 100);
    const back = applyRecords(phone, s.meta, [
      { id: 'people:sam', updatedAt: 200, deleted: true },
      { id: 'people:mum', updatedAt: 50, data: { name: 'Mum', phone: 'old' } },
    ]);
    expect(back.data.people).toEqual([{ name: 'Mum' }]);
    expect(back.changed).toBe(1);
  });
});

describe('long entries', () => {
  it('keeps a reminder as long as the form allows, on both sides', () => {
    const what = 'x'.repeat(200);
    const phone = { ...empty(), reminders: [{ what, at: 1_797_000_000_000 }] };
    const sent = detectChanges(phone, {}, 100);
    const pc = mergeRecords({}, sent.records).store;
    expect(liveItems(pc, 'reminders')).toEqual(phone.reminders);
    expect(applyRecords(empty(), {}, Object.values(pc)).data.reminders).toEqual(phone.reminders);
  });
});
