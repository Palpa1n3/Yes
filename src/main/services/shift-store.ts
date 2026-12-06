/** Work shifts synced from the phone app (userData/shifts.json), so the PC's Claude knows
 *  the user's rota ("am I working tomorrow?", the morning briefing). */
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  cleanShifts,
  describeShift,
  mergeShifts,
  upcomingShifts,
  type Shift,
} from '@shared/shifts';
import { readJsonSafe } from './safe-json';

/** Where the rota lives once the phone syncs shifts as Life records (Alton 1.55). */
export interface ShiftSource {
  has(c: 'shifts'): boolean;
  items(c: 'shifts'): Shift[];
}

export class ShiftStore {
  private shifts: Shift[] = [];
  private source: ShiftSource | null = null;

  constructor(private readonly file?: string) {
    try {
      if (file && existsSync(file)) this.shifts = cleanShifts(readJsonSafe(file));
    } catch {
      this.shifts = [];
    }
  }

  /** From now on, read the rota from the Life records once the phone has sent any. */
  follow(source: ShiftSource): void {
    this.source = source;
  }

  /** Is the rota kept in the Life records (changes and removals both ways)? */
  synced(): boolean {
    return !!this.source?.has('shifts');
  }

  /** Every shift known (worked ones within 70 days included), oldest first. */
  all(): Shift[] {
    const list = this.synced() ? cleanAll(this.source?.items('shifts') ?? []) : this.shifts;
    return [...list].sort((a, b) => a.start.localeCompare(b.start));
  }

  /** Add or update shifts (the old sync, from older phones); returns how many came in. */
  merge(raw: unknown, now = new Date()): number {
    const incoming = cleanShifts(raw);
    if (!incoming.length) return 0;
    this.shifts = mergeShifts(this.shifts, incoming, now);
    this.save();
    return incoming.length;
  }

  upcoming(now = new Date()): Shift[] {
    return upcomingShifts(this.all(), now);
  }

  /** One line for Claude: the next two weeks of shifts ('' when there are none). */
  summary(now = new Date()): string {
    const until = now.getTime() + 14 * 86_400_000;
    const soon = this.upcoming(now).filter((s) => new Date(s.start).getTime() < until);
    return soon.length
      ? `The user's upcoming work shifts (from their rota): ${soon.map((s) => `${describeShift(s)} ${s.title}`).join('; ')}.`
      : '';
  }

  private save(): void {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.shifts));
      renameSync(`${this.file}.tmp`, this.file);
    } catch {
      /* non-fatal */
    }
  }
}

/** Life records are checked one by one (cleanShifts keeps at most a month's worth at once). */
function cleanAll(raw: Shift[]): Shift[] {
  return raw.flatMap((x) => cleanShifts([x]));
}
