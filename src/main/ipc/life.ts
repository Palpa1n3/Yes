/** The Life screen's channels (EXPANSION-PLAN.md, Stage D2b). Edits become sync v2 records in
 *  the LifeStore, so the phone picks them up on its next sync (newer change wins on both sides);
 *  shifts go into the ShiftStore, which the phone already merges from. */
import { IPC } from '@shared/ipc';
import {
  EDITABLE,
  REMOVABLE,
  editRecords,
  removeRecord,
  shiftFrom,
  type LifeResult,
  type LifeState,
} from '@shared/life-edit';
import { COLLECTIONS, type Collection } from '@shared/life-sync';
import type { MainContext } from '../context';
import { handle } from './handle';

export function registerLifeIpc(ctx: MainContext): void {
  handle(IPC.life.state, (): LifeState => {
    const out = Object.fromEntries(COLLECTIONS.map((c) => [c, ctx.life.items(c)])) as Omit<
      LifeState,
      'shifts'
    >;
    return { ...out, shifts: ctx.shifts.upcoming() };
  });

  handle(IPC.life.save, (collection, item, previousKey): LifeResult => {
    if (!EDITABLE.includes(collection)) return { ok: false, message: 'That can’t be edited here.' };
    const prev = typeof previousKey === 'string' ? previousKey.slice(0, 200) : undefined;
    const r = editRecords(collection, item, prev, Date.now());
    if ('error' in r) return { ok: false, message: r.error };
    ctx.life.merge(r.records);
    ctx.audit.add('action', `Life (${collection}) changed on the PC`);
    return { ok: true, message: 'Saved. Your phone gets it next time it syncs.' };
  });

  handle(IPC.life.remove, (collection: Collection, key): LifeResult => {
    if (!REMOVABLE.includes(collection) || typeof key !== 'string' || !key || key.length > 200)
      return { ok: false, message: 'That can’t be removed here.' };
    ctx.life.merge([removeRecord(collection, key, Date.now())]);
    ctx.audit.add('action', `Life (${collection}) item removed on the PC`);
    return { ok: true, message: 'Removed. Your phone removes it too next time it syncs.' };
  });

  handle(IPC.life.addShift, (day, from, to, title, location): LifeResult => {
    const s = shiftFrom(
      String(day ?? ''),
      String(from ?? ''),
      String(to ?? ''),
      String(title ?? ''),
      String(location ?? ''),
    );
    if ('error' in s) return { ok: false, message: s.error };
    if (new Date(s.end).getTime() <= Date.now())
      return { ok: false, message: 'That shift has already finished.' };
    ctx.shifts.merge([s]);
    ctx.audit.add('action', `Shift added on the PC: ${s.start}`);
    return { ok: true, message: 'Shift added. Your phone gets it next time it syncs.' };
  });
}
