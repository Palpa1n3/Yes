/** The PC's `guitar` tool. The practice log is shared with the phone (life.json), so a streak
 *  counts whichever device was used. See shared/guitar.ts. */
import { cleanPractice, runGuitar, type Practice } from '@shared/guitar';
import { putRecord } from '@shared/life-edit';
import type { LifeStore } from './life-store';
import { readJsonSafe } from './safe-json';

type Store = Pick<LifeStore, 'items' | 'merge' | 'has' | 'records'>;

export class Guitar {
  constructor(
    private readonly life: Store,
    private readonly now: () => number = Date.now,
  ) {}

  /** Bring over the log kept before it was shared (only once). The old file is left where it is. */
  adopt(oldFile: string): void {
    if (this.life.has('practice')) return;
    const old = readJsonSafe(oldFile);
    if (!Array.isArray(old)) return;
    this.life.merge(
      old.flatMap((raw) => {
        const p = cleanPractice(raw);
        return p ? [putRecord('practice', p, this.now())] : [];
      }),
    );
  }

  log(): Practice[] {
    return this.life
      .items('practice')
      .flatMap((x) => cleanPractice(x) ?? [])
      .sort((a, b) => a.day.localeCompare(b.day));
  }

  tool(raw: unknown): unknown {
    const before = this.log();
    const r = runGuitar(before, raw, this.now(), 'pc');
    if (r.log !== before) {
      const last = new Map(this.life.records().map((x) => [x.id, x.updatedAt]));
      this.life.merge(
        r.log
          .filter((p) => !before.includes(p))
          .map((p) =>
            putRecord('practice', p, Math.max(this.now(), (last.get(`practice:${p.id}`) ?? 0) + 1)),
          ),
      );
    }
    return r.result;
  }
}
