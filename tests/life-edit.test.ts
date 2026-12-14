import { describe, expect, it } from 'vitest';
import { cleanItem, editRecords, removeRecord, shiftFrom } from '@shared/life-edit';
import { applyRecords, mergeRecords, type LifeData } from '@shared/life-sync';

const empty: LifeData = {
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
};

describe('Life edits on the PC', () => {
  it('checks people, reminders, pay and sleep before they can reach the phone', () => {
    expect(cleanItem('people', { name: '  Mum ', phone: '07700 900123', email: 'x' })).toEqual({
      error: 'That email address doesn’t look right.',
    });
    expect(cleanItem('people', { name: 'Mum', phone: '07700 900123<script>' })).toEqual({
      item: { name: 'Mum', phone: '07700 900123' },
    });
    expect('error' in cleanItem('people', { name: '' })).toBe(true);
    expect('error' in cleanItem('reminders', { what: 'Bins', at: 'soon' })).toBe(true);
    expect('error' in cleanItem('pay', { payRate: 12, unpaidBreak: 30, payCycle: 21 })).toBe(true);
    const pay = cleanItem('pay', {
      payRate: '12.21',
      unpaidBreak: 30,
      payCycle: 28,
      payNext: '2026-12-11',
    });
    expect(pay).toEqual({
      item: {
        payRate: 12.21,
        unpaidBreak: 30,
        breakAll: false,
        payNext: '2026-12-11',
        payCycle: 28,
        payLag: 0,
        payWeekOff: true,
        travel: 0,
      },
    });
    expect('error' in cleanItem('sleep', { sleepOn: true, sleepHours: 20 })).toBe(true);
  });

  it('renaming someone replaces them instead of leaving a duplicate, and the phone agrees', () => {
    const r = editRecords('people', { name: 'Mother', phone: '1' }, 'mum', 1000);
    if ('error' in r) throw new Error(r.error);
    expect(r.records.map((x) => [x.id, !!x.deleted])).toEqual([
      ['people:mother', false],
      ['people:mum', true],
    ]);
    // The phone had "Mum" from before; after taking the PC's records it has only "Mother".
    const phone = applyRecords(
      { ...empty, people: [{ name: 'Mum' }] },
      { 'people:mum': { h: 'x', at: 10 } },
      r.records,
    );
    expect(phone.data.people).toEqual([{ name: 'Mother', phone: '1' }]);
  });

  it('a removal wins over the older copy and carries to the phone', () => {
    const store = mergeRecords({}, [
      { id: 'reminders:5|bins', updatedAt: 1, data: { what: 'Bins', at: 5 } },
    ]).store;
    const gone = mergeRecords(store, [removeRecord('reminders', '5|bins', 2)]).store;
    expect(gone['reminders:5|bins']?.deleted).toBe(true);
  });

  it('builds shifts from the day and times, overnight included', () => {
    expect(shiftFrom('2026-12-01', '07:00', '15:00', '', 'Tesco')).toEqual({
      title: 'Work',
      start: '2026-12-01T07:00',
      end: '2026-12-01T15:00',
      location: 'Tesco',
    });
    expect(shiftFrom('2026-12-31', '22:00', '06:00', 'Nights', '')).toMatchObject({
      start: '2026-12-31T22:00',
      end: '2027-01-01T06:00',
    });
    expect('error' in shiftFrom('2026-12-01', '7am', '15:00', '', '')).toBe(true);
    expect('error' in shiftFrom('2026-12-01', '07:00', '07:00', '', '')).toBe(true);
  });
});
