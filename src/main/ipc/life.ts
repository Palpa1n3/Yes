/** The Life screen's channels (EXPANSION-PLAN.md, Stage D2b). Edits become sync v2 records in
 *  the LifeStore, so the phone picks them up on its next sync (newer change wins on both sides);
 *  shifts go into the ShiftStore, which the phone already merges from. */
import { tooOld } from '@shared/shifts';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { app, dialog, safeStorage } from 'electron';
import { IPC } from '@shared/ipc';
import {
  EDITABLE,
  NEEDS_SHIFT_SYNC,
  REMOVABLE,
  editRecords,
  putRecord,
  removeRecord,
  shiftFrom,
  type LifeResult,
  type LifeState,
  type RotaRead,
} from '@shared/life-edit';
import { COLLECTIONS, type Collection, newer } from '@shared/life-sync';
import type { MainContext } from '../context';
import { readRota, type RotaImage } from '../services/rota-reader';
import { SecretStore } from '../services/secret-store';
import { addShiftsToRota } from '../services/work-tool';
import { handle } from './handle';

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};
const MAX_PICS = 6;
const MAX_BYTES = 5 * 1024 * 1024;

export function registerLifeIpc(ctx: MainContext): void {
  /** Update Alton on the phone first: it's the one that has to take shift changes. */
  const OLD_PHONE =
    'Update Alton on your phone first (1.55 or later): until then, shifts and work settings can only be added here, not changed.';

  handle(IPC.life.state, (): LifeState => {
    const out = Object.fromEntries(
      COLLECTIONS.map((c) => [c, ctx.life.items(c)]),
    ) as unknown as LifeState;
    const shiftSync = ctx.shifts.synced();
    return { ...out, shifts: shiftSync ? ctx.shifts.all() : ctx.shifts.upcoming(), shiftSync };
  });

  handle(IPC.life.save, (collection, item, previousKey): LifeResult => {
    if (!EDITABLE.includes(collection)) return { ok: false, message: 'That can’t be edited here.' };
    if (NEEDS_SHIFT_SYNC.includes(collection) && !ctx.shifts.synced())
      return { ok: false, message: OLD_PHONE };
    const prev = typeof previousKey === 'string' ? previousKey.slice(0, 200) : undefined;
    const r = editRecords(collection, item, prev, Date.now());
    if ('error' in r) return { ok: false, message: r.error };
    ctx.life.merge(newer(r.records, ctx.life.records()));
    ctx.audit.add('action', `Life (${collection}) changed on the PC`);
    return { ok: true, message: 'Saved. Your phone gets it next time it syncs.' };
  });

  handle(IPC.life.remove, (collection: Collection, key): LifeResult => {
    if (!REMOVABLE.includes(collection) || typeof key !== 'string' || !key || key.length > 200)
      return { ok: false, message: 'That can’t be removed here.' };
    if (NEEDS_SHIFT_SYNC.includes(collection) && !ctx.shifts.synced())
      return { ok: false, message: OLD_PHONE };
    ctx.life.merge(newer([removeRecord(collection, key, Date.now())], ctx.life.records()));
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
    if (tooOld(s, Date.now()))
      return { ok: false, message: 'That’s more than 10 weeks ago, which the rota doesn’t keep.' };
    // Kept in the Life records once the phone understands them (changes and removals carry
    // across), else the old way (the phone merges it in).
    if (ctx.shifts.synced()) ctx.life.merge([putRecord('shifts', { ...s, by: 'pc' }, Date.now())]);
    else ctx.shifts.merge([s]);
    ctx.audit.add('action', `Shift added on the PC: ${s.start}`);
    return { ok: true, message: 'Shift added. Your phone gets it next time it syncs.' };
  });

  const key = new SecretStore(join(app.getPath('userData'), 'anthropic-key.bin'), safeStorage);

  handle(IPC.life.readRota, async (): Promise<RotaRead> => {
    const fail = (message: string): RotaRead => ({ ok: false, message, shifts: [] });
    const k = await key.get();
    if (!k) return fail('Reading a rota needs Claude: add your API key in Settings.');
    const paused = ctx.usage.blocked('rota');
    if (paused) return fail(paused);
    const win = ctx.getWindow();
    const opts = {
      title: 'Choose screenshots of your rota',
      properties: ['openFile' as const, 'multiSelections' as const],
      filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths.length) return fail('');
    if (r.filePaths.length > MAX_PICS) return fail(`Pick up to ${MAX_PICS} pictures at a time.`);
    const images: RotaImage[] = [];
    for (const f of r.filePaths) {
      const type = IMAGE_TYPES[extname(f).toLowerCase()];
      if (!type) return fail('Only pictures (PNG, JPG, WebP or GIF) can be read.');
      if ((await stat(f)).size > MAX_BYTES) return fail('One of those pictures is over 5 MB.');
      images.push({ type, base64: (await readFile(f)).toString('base64') });
    }
    const model = ctx.settings.get().saver ? 'claude-haiku-5-5' : 'claude-sonnet-5-5';
    try {
      const d = new Date();
      const today = d.toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      const out = await readRota(new Anthropic({ apiKey: k, maxRetries: 2 }), model, images, today);
      ctx.usage.record(model, out.usage as Anthropic.Usage, 'rota');
      if (!out.shifts.length)
        return fail(out.problem || 'No shifts could be read from those pictures.');
      return {
        ok: true,
        message: `Read ${out.shifts.length} shift${out.shifts.length === 1 ? '' : 's'}. Check them against your app, then add them.${out.problem ? ` Note: ${out.problem}` : ''}`,
        shifts: out.shifts,
      };
    } catch (e) {
      return fail(`Couldn’t read the rota: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

  handle(IPC.life.addShifts, (shifts): LifeResult => {
    const r = addShiftsToRota(ctx, shifts);
    const bits = [
      r.added.length
        ? `Added ${r.added.length} shift${r.added.length === 1 ? '' : 's'}; your phone gets them next time it syncs.`
        : 'Nothing new to add.',
      r.already ? `${r.already} already on your rota.` : '',
      r.finished ? `${r.finished} already finished, so left out.` : '',
      r.clashes.length
        ? `Check these overlaps (remove the old one if it’s changed): ${r.clashes.slice(0, 3).join('; ')}${r.clashes.length > 3 ? '…' : ''}.`
        : '',
    ];
    return { ok: r.added.length > 0, message: bits.filter(Boolean).join(' ') };
  });
}
