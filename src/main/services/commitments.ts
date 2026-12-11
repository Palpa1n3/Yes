/** userData/commitments.json (see shared/commitments.ts). */
import { writeFileSync } from 'node:fs';
import {
  addCommitment,
  describeCommitments,
  dueForNotice,
  findCommitment,
  noticeLine,
  parseDue,
  type Commitment,
} from '@shared/commitments';
import { readJsonSafe } from './safe-json';

export class Commitments {
  private all: Commitment[];

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
  ) {
    const saved = readJsonSafe(file);
    this.all = Array.isArray(saved) ? (saved as Commitment[]) : [];
  }

  private save(): void {
    try {
      writeFileSync(this.file, JSON.stringify(this.all));
    } catch {
      /* the next change saves again */
    }
  }

  /** The `commitments` tool: add, list, done or drop. */
  tool(raw: unknown): unknown {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const action = typeof o.action === 'string' ? o.action : 'list';
    if (action === 'list') return { commitments: describeCommitments(this.all, this.now()) };
    if (action === 'add') {
      const what = typeof o.what === 'string' ? o.what : '';
      if (!what.trim()) return { error: 'Missing "what".' };
      if (o.due !== undefined && parseDue(o.due) === undefined)
        return { error: 'The due date must look like 2026-12-18.' };
      const id = `c-${this.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`;
      this.all = addCommitment(this.all, {
        id,
        what,
        ...(typeof o.who === 'string' ? { who: o.who } : {}),
        ...(o.due !== undefined ? { due: parseDue(o.due) as number } : {}),
        now: this.now(),
      });
      this.save();
      return { noted: what.trim() };
    }
    if (action === 'done' || action === 'drop') {
      const c = findCommitment(this.all, typeof o.which === 'string' ? o.which : '');
      if (!c) return { error: 'Which one? Say words from it, or its id from the list.' };
      if (action === 'done') c.doneAt = this.now();
      else this.all = this.all.filter((x) => x !== c);
      this.save();
      return { result: `${action === 'done' ? 'Ticked off' : 'Dropped'}: ${c.what}` };
    }
    return { error: 'action must be add, list, done or drop.' };
  }

  /** Lines to tell the person now (each commitment once a day), marking them as mentioned. */
  notices(): string[] {
    const now = this.now();
    const due = dueForNotice(this.all, now);
    if (!due.length) return [];
    for (const c of due) c.remindedAt = now;
    this.save();
    return due.map((c) => noticeLine(c, now));
  }
}
