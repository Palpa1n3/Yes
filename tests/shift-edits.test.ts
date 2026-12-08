import { describe, expect, it } from 'vitest';
import { runPhoneTool } from '../phone/src/tools';
import { editRecords } from '@shared/life-edit';
import {
  cleanShifts,
  replaceRota,
  rotaChanges,
  shiftKey,
  tooOld,
  withWas,
  type Shift,
} from '@shared/shifts';

const now = new Date(2026, 11, 6, 12, 0);
const rota: Shift = { title: 'Work', start: '2026-12-06T11:00', end: '2026-12-06T15:00' };
const longer: Shift = { ...rota, end: '2026-12-06T17:00', by: 'pc' };

describe('a changed shift is remembered', () => {
  const edited = withWas(rota, longer);

  it('keeps what the rota said, also through the PC’s records', () => {
    expect(edited.was).toBe(shiftKey(rota));
    const r = editRecords('shifts', edited, shiftKey(rota), now.getTime());
    expect(JSON.stringify(r)).toContain(shiftKey(rota));
    expect(cleanShifts([edited])[0]?.was).toBe(shiftKey(rota));
  });

  it('is not undone when the rota is read again with the old times', () => {
    expect(replaceRota([edited], [rota], now)).toEqual([edited]);
    expect(rotaChanges([edited], [rota])).toEqual({ added: [], removed: [], changed: [] });
  });

  it('gives way when work really changes the rota', () => {
    const moved: Shift = { title: 'Work', start: '2026-12-06T12:00', end: '2026-12-06T18:00' };
    expect(replaceRota([edited], [moved], now)).toEqual([moved]);
  });

  it('still remembers the rota after a second change', () => {
    const again = withWas(edited, { ...edited, end: '2026-12-06T17:30' });
    expect(again.was).toBe(shiftKey(rota));
  });
});

describe('changing shifts in the phone chat', () => {
  const st = { people: [], memories: [], lists: [], country: 'GB', android: true, shifts: [rota] };

  it('asks before changing, with only the finish changed', () => {
    const out = runPhoneTool('change_shift', { start: '2026-12-06', to: '17:00' }, st);
    expect(out.shiftEdit?.next).toMatchObject({
      start: rota.start,
      end: '2026-12-06T17:00',
      was: shiftKey(rota),
    });
    expect(out.shiftEdit?.question).toContain('11:00–17:00');
  });

  it('removes only a shift it can pick out', () => {
    expect(runPhoneTool('remove_shift', { start: '2026-12-07' }, st).shiftEdit).toBeUndefined();
    expect(runPhoneTool('remove_shift', { start: rota.start }, st).shiftEdit?.old).toBe(rota);
  });
});

describe('a shift already worked', () => {
  it('can be added for pay, up to ten weeks back', () => {
    const at = now.getTime();
    expect(tooOld({ ...rota, end: '2026-12-05T15:00' }, at)).toBe(false);
    expect(tooOld({ ...rota, end: '2026-09-01T15:00' }, at)).toBe(true);
  });
});
