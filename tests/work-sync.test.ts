/* Shifts kept in the Life records (1.55): several sync rounds between a pretend phone and PC,
 * through the same pure functions both sides use. */
import { describe, expect, it } from 'vitest';
import {
  applyRecords,
  detectChanges,
  liveItems,
  mergeRecords,
  pruneOldShifts,
  type LifeData,
  type LifeMeta,
  type LifeRecord,
} from '@shared/life-sync';
import { editRecords, removeRecord } from '@shared/life-edit';
import { replaceRota, shiftKey, shiftsFromPc, type Shift } from '@shared/shifts';

const sh = (day: string, from = '09:00', to = '17:00', extra: Partial<Shift> = {}): Shift => ({
  title: 'Work',
  start: `${day}T${from}`,
  end: `${day}T${to}`,
  ...extra,
});

const empty = (): LifeData => ({
  people: [],
  payslips: [],
  priceWatches: [],
  reminders: [],
  pay: [],
  sleep: [],
  payday: [],
  shifts: [],
  commitments: [], practice: [], workNotes: [],
  work: [],
});

/** A pretend phone and PC; time moves on by a second per step. */
function world(phoneShifts: Shift[]) {
  let t = Date.UTC(2026, 11, 1);
  const tick = (): number => (t += 1000);
  const phone = { data: { ...empty(), shifts: phoneShifts }, meta: {} as LifeMeta, sentAt: 0 };
  let pc: Record<string, LifeRecord> = {};
  return {
    phone,
    pcShifts: (): Shift[] => liveItems(pc, 'shifts').sort((a, b) => a.start.localeCompare(b.start)),
    phoneShifts: (): Shift[] =>
      [...phone.data.shifts].sort((a, b) => a.start.localeCompare(b.start)),
    /** One sync: the phone sends its changes, then takes the PC's records. */
    sync(): void {
      const since = tick();
      phone.meta = pruneOldShifts(phone.meta, since);
      const d = detectChanges(phone.data, phone.meta, since);
      if (d.records.some((r) => r.updatedAt > phone.sentAt) || !phone.sentAt) {
        pc = pruneOldShifts(mergeRecords(pc, d.records).store, since);
        phone.meta = d.meta;
        phone.sentAt = since;
      }
      const a = applyRecords(phone.data, phone.meta, Object.values(pc));
      phone.data = a.data;
      phone.meta = a.meta;
    },
    pcEdit(item: Shift, previousKey?: string): void {
      const r = editRecords('shifts', item, previousKey, tick());
      if ('error' in r) throw new Error(r.error);
      pc = mergeRecords(pc, r.records).store;
    },
    pcRemove(s: Shift): void {
      pc = mergeRecords(pc, [removeRecord('shifts', shiftKey(s), tick())]).store;
    },
    tick,
  };
}

describe('work sync (shifts as Life records)', () => {
  it('a first sync fills the PC from the phone and brings nothing back', () => {
    const w = world([sh('2026-12-10'), sh('2026-12-11')]);
    w.sync();
    expect(w.pcShifts().map((s) => s.start)).toEqual(['2026-12-10T09:00', '2026-12-11T09:00']);
    expect(w.phoneShifts()).toHaveLength(2);
  });

  it('a removal on the phone reaches the PC and stays removed', () => {
    const w = world([sh('2026-12-10'), sh('2026-12-11')]);
    w.sync();
    w.phone.data = { ...w.phone.data, shifts: [sh('2026-12-10')] };
    w.sync();
    w.sync();
    expect(w.pcShifts().map((s) => s.start)).toEqual(['2026-12-10T09:00']);
    expect(w.phoneShifts()).toHaveLength(1);
  });

  it('a removal and a change on the PC reach the phone and stay', () => {
    const a = sh('2026-12-10');
    const b = sh('2026-12-11');
    const w = world([a, b]);
    w.sync();
    w.pcRemove(a);
    w.pcEdit({ ...b, start: '2026-12-11T10:00' }, shiftKey(b));
    w.sync();
    w.sync();
    expect(w.phoneShifts().map((s) => [s.start, s.by])).toEqual([['2026-12-11T10:00', 'pc']]);
    expect(w.pcShifts().map((s) => s.start)).toEqual(['2026-12-11T10:00']);
  });

  it('a rota read keeps a PC-added shift unless the rota has one at the same time', () => {
    const w = world([sh('2026-12-10')]);
    w.sync();
    w.pcEdit(sh('2026-12-12', '18:00', '22:00'));
    w.pcEdit(sh('2026-12-13', '09:00', '13:00'));
    w.sync();
    // The rota for the 10th–13th: a morning shift on the 13th overlaps the PC one.
    const rota = [sh('2026-12-10'), sh('2026-12-13', '08:00', '12:00')];
    w.phone.data = { ...w.phone.data, shifts: replaceRota(w.phone.data.shifts, rota) };
    w.sync();
    expect(w.pcShifts().map((s) => s.start)).toEqual([
      '2026-12-10T09:00',
      '2026-12-12T18:00', // kept: the rota has nothing then
      '2026-12-13T08:00', // the rota's shift replaced the overlapping PC one
    ]);
  });

  it('the same shift changed on both sides: the later change wins everywhere', () => {
    const a = sh('2026-12-10');
    const w = world([a]);
    w.sync();
    w.pcEdit({ ...a, title: 'From the PC' });
    w.tick();
    w.phone.data = { ...w.phone.data, shifts: [{ ...a, title: 'From the phone' }] };
    w.sync();
    w.sync();
    expect(w.phoneShifts()[0]?.title).toBe('From the phone');
    expect(w.pcShifts()[0]?.title).toBe('From the phone');
  });

  it('forgets shifts that ended over 70 days ago on both sides', () => {
    const old = sh('2026-08-01');
    const w = world([old, sh('2026-12-10')]);
    w.sync();
    expect(w.pcShifts().map((s) => s.start)).toEqual(['2026-12-10T09:00']);
    expect(Object.keys(w.phone.meta).filter((k) => k.startsWith('shifts:'))).toHaveLength(1);
  });

  it('an older phone (no shift records) sends nothing the PC would treat as the rota', () => {
    const d = detectChanges({ ...empty() }, {}, 1);
    expect(d.records.filter((r) => r.id.startsWith('shifts:'))).toEqual([]);
  });

  it('a shift added on the PC the old way survives the phone updating', () => {
    const a = sh('2026-12-10');
    const b = sh('2026-12-12'); // only in the PC's old shifts.json
    const w = world([a]);
    // The first sync with a 1.55 PC: the phone hasn't sent records yet, so it takes the old list.
    w.phone.data = {
      ...w.phone.data,
      shifts: shiftsFromPc(w.phone.data.shifts, [a, b], true, false),
    };
    w.sync();
    expect(w.pcShifts().map((s) => s.start)).toEqual(['2026-12-10T09:00', '2026-12-12T09:00']);
    // After that the old list is ignored (it would bring back removed shifts).
    expect(shiftsFromPc([a], [a, b], true, true)).toEqual([a]);
    // An older PC's list is still merged.
    expect(shiftsFromPc([a], [b], false, true).map((s) => s.start)).toEqual([a.start, b.start]);
  });
});
