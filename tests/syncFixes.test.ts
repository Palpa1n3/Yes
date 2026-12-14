import { describe, expect, it } from 'vitest';
import { promiseNotes, type Commitment } from '@shared/commitments';
import { detectChanges, newer } from '@shared/life-sync';

const NOTHING = {
  people: [],
  payslips: [],
  priceWatches: [],
  reminders: [],
  pay: [],
  sleep: [],
  payday: [],
  shifts: [],
  workNotes: [],
  work: [],
  commitments: [],
  practice: [],
};

describe('promise sync and notifications', () => {
  it('a tick counts even when the other device’s clock is ahead', () => {
    const tick = { id: 'c', what: 'x', createdAt: 1, doneAt: 90 };
    const sent = detectChanges(
      { ...NOTHING, commitments: [tick] },
      { 'commitments:c': { h: 'old', at: 500 } },
      100,
    );
    expect(sent.records[0]?.updatedAt).toBe(501);
    const change = { id: 'commitments:c', updatedAt: 100, deleted: true };
    expect(newer([change], [{ id: 'commitments:c', updatedAt: 500 }])[0]?.updatedAt).toBe(501);
    expect(newer([change], [])[0]?.updatedAt).toBe(100);
  });

  it('old late promises don’t crowd out the coming ones', () => {
    const now = new Date(2026, 11, 15, 12).getTime();
    const day = 86_400_000;
    const make = (id: string, due: number): Commitment => ({ id, what: id, createdAt: 1, due });
    const notes = promiseNotes(
      [
        ...Array.from({ length: 20 }, (_, i) => make(`late${i}`, now - (i + 2) * day)),
        make('soon', now + 2 * day),
      ],
      now,
    );
    expect(notes.filter((n) => n.key.endsWith(':late'))).toHaveLength(5);
    expect(notes.filter((n) => n.key.startsWith('promise:soon:'))).toHaveLength(2);
  });
});
