import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Commitments } from '../../src/main/services/commitments';
import { parseDue } from '@shared/commitments';

describe('commitments', () => {
  it('keeps promises, mentions the due ones once a day, and ticks them off', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cm-')), 'commitments.json');
    let now = new Date(2026, 11, 15, 9).getTime();
    const c = new Commitments(file, () => now);
    c.tool({ action: 'add', what: 'Send Sam the invoice', who: 'Sam', due: '2026-12-15' });
    c.tool({ action: 'add', what: 'Book the dentist' });
    expect(c.notices()).toEqual(['Due soon: Send Sam the invoice (for Sam).']);
    expect(c.notices()).toEqual([]);
    now += 3 * 86_400_000;
    expect(c.notices()).toEqual(['Overdue: Send Sam the invoice (for Sam).']);
    expect(c.tool({ action: 'done', which: 'invoice' })).toEqual({
      result: 'Ticked off: Send Sam the invoice',
    });
    const again = new Commitments(file, () => now);
    expect((again.tool({ action: 'list' }) as { commitments: unknown[] }).commitments).toHaveLength(
      1,
    );
  });

  it('refuses a due date it cannot read, and a vague "which"', () => {
    const c = new Commitments(join(mkdtempSync(join(tmpdir(), 'cm-')), 'c.json'));
    expect(c.tool({ action: 'add', what: 'x', due: 'soonish' })).toHaveProperty('error');
    c.tool({ action: 'add', what: 'Call mum' });
    c.tool({ action: 'add', what: 'Call the bank' });
    expect(c.tool({ action: 'done', which: 'call' })).toHaveProperty('error');
    expect(parseDue('2026-12-18')).toBe(new Date(2026, 11, 18, 23, 59).getTime());
  });
});
