/** The PC's promises (see shared/commitments.ts). They live with the other records shared with
 *  the phone (life.json), so either device can add one or tick it off. When each was last
 *  mentioned stays on the PC only: it must never overwrite a change made on the phone. */
import { writeFileSync } from 'node:fs';
import {
  cleanCommitment,
  dueForNotice,
  noticeLine,
  runCommitments,
  type Commitment,
} from '@shared/commitments';
import { fingerprint, type LifeRecord } from '@shared/life-sync';
import { putRecord, removeRecord } from '@shared/life-edit';
import type { LifeStore } from './life-store';
import { readJsonSafe } from './safe-json';

type Store = Pick<LifeStore, 'items' | 'merge' | 'has' | 'records'>;

export class Commitments {
  private mentioned: Record<string, number>;

  constructor(
    private readonly life: Store,
    private readonly mentionedFile: string,
    private readonly now: () => number = Date.now,
  ) {
    const saved = readJsonSafe(mentionedFile);
    this.mentioned =
      saved && typeof saved === 'object' && !Array.isArray(saved)
        ? (saved as Record<string, number>)
        : {};
  }

  /** Bring over promises kept before they were shared with the phone (only once: after that the
   *  shared records have them, deletions included). The old file is left where it is. */
  adopt(oldFile: string): void {
    if (this.life.has('commitments')) return;
    const old = readJsonSafe(oldFile);
    if (!Array.isArray(old)) return;
    const records: LifeRecord[] = [];
    for (const raw of old as Commitment[]) {
      const c = cleanCommitment(raw);
      if (!c) continue;
      records.push(putRecord('commitments', c, c.doneAt ?? c.createdAt));
      if (typeof raw.remindedAt === 'number') this.mentioned[c.id] = raw.remindedAt;
    }
    this.life.merge(records);
    this.saveMentioned();
  }

  /** Oldest first. */
  list(): Commitment[] {
    return this.life
      .items('commitments')
      .flatMap((x) => cleanCommitment(x) ?? [])
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  /** Save what differs as records, each newer than the one it replaces. */
  private save(before: Commitment[], after: Commitment[]): void {
    const had = new Map(before.map((c) => [c.id, fingerprint(c)]));
    const last = new Map(this.life.records().map((r) => [r.id, r.updatedAt]));
    const at = (id: string): number =>
      Math.max(this.now(), (last.get(`commitments:${id}`) ?? 0) + 1);
    const records: LifeRecord[] = after
      .filter((c) => had.get(c.id) !== fingerprint(c))
      .map((c) => putRecord('commitments', c, at(c.id)));
    const kept = new Set(after.map((c) => c.id));
    for (const c of before)
      if (!kept.has(c.id)) records.push(removeRecord('commitments', c.id, at(c.id)));
    this.life.merge(records);
  }

  private saveMentioned(): void {
    try {
      writeFileSync(this.mentionedFile, JSON.stringify(this.mentioned));
    } catch {
      /* mentioned again after a restart at worst */
    }
  }

  /** The `commitments` tool: add, list, done or drop. */
  tool(raw: unknown): unknown {
    const before = this.list();
    const r = runCommitments(before, raw, this.now());
    if (r.all !== before) this.save(before, r.all);
    return r.result;
  }

  /** Lines to tell the person now (each promise once a day), marking them as mentioned. */
  notices(): string[] {
    const now = this.now();
    const due = dueForNotice(
      this.list().map((c) => ({ ...c, remindedAt: this.mentioned[c.id] })),
      now,
    );
    if (!due.length) return [];
    for (const c of due) this.mentioned[c.id] = now;
    this.saveMentioned();
    return due.map((c) => noticeLine(c, now));
  }
}
