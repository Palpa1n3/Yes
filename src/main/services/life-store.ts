/** The PC's copy of the phone's Life data (EXPANSION-PLAN.md, Stage D2a): people, payslips,
 *  price watches, reminders, and pay and sleep settings, kept in step with the phone by sync v2
 *  (shared/life-sync.ts: per-record times and deletions, the later change wins). Saved
 *  atomically, loaded with damaged-file recovery. */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  liveItems,
  mergeRecords,
  pruneOldShifts,
  type Collection,
  type LifeData,
  type LifeRecord,
} from '@shared/life-sync';
import { readJsonSafe } from './safe-json';

const MAX_RECORDS = 3000;

export class LifeStore {
  private store: Record<string, LifeRecord> = {};

  constructor(private readonly file?: string) {
    const raw = file ? readJsonSafe(file) : null;
    if (raw && typeof raw === 'object' && !Array.isArray(raw))
      this.store = mergeRecords({}, Object.values(raw as Record<string, LifeRecord>)).store;
  }

  /** Every record (deletions included, so the phone learns about them too). */
  records(): LifeRecord[] {
    return Object.values(this.store);
  }

  /** Records from the phone (or a PC screen); returns how many changed anything. */
  merge(incoming: unknown): number {
    if (!Array.isArray(incoming)) return 0;
    const { store, changed } = mergeRecords(this.store, incoming.slice(0, MAX_RECORDS));
    if (!changed) return 0;
    this.store = pruneOldShifts(store, Date.now());
    this.save();
    return changed;
  }

  /** Has any record of this collection (deletions count) come in? */
  has(c: Collection): boolean {
    return Object.keys(this.store).some((id) => id.startsWith(`${c}:`));
  }

  /** The live items of one collection, newest change first. */
  items<C extends Collection>(c: C): LifeData[C] {
    return liveItems(this.store, c);
  }

  private save(): void {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.store));
      renameSync(tmp, this.file);
    } catch {
      /* disk full / permissions: keep going in memory */
    }
  }
}
