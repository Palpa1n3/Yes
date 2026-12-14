import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Commitments } from '../../src/main/services/commitments';
import { LifeStore } from '../../src/main/services/life-store';
import { parseDue } from '@shared/commitments';

const folder = (): string => mkdtempSync(join(tmpdir(), 'cm-'));
type Listed = { commitments: Array<{ what: string }> };

describe('commitments', () => {
  it('keeps promises, mentions the due ones once a day, and ticks them off', () => {
    const dir = folder();
    const file = join(dir, 'life.json');
    const mentioned = join(dir, 'mentioned.json');
    let now = new Date(2026, 11, 15, 9).getTime();
    const c = new Commitments(new LifeStore(file), mentioned, () => now);
    c.tool({ action: 'add', what: 'Send Sam the invoice', who: 'Sam', due: '2026-12-15' });
    c.tool({ action: 'add', what: 'Book the dentist' });
    expect(c.notices()).toEqual(['Due soon: Send Sam the invoice (for Sam).']);
    expect(c.notices()).toEqual([]);
    now += 3 * 86_400_000;
    expect(c.notices()).toEqual(['Overdue: Send Sam the invoice (for Sam).']);
    expect(c.tool({ action: 'done', which: 'invoice' })).toEqual({
      result: 'Ticked off: Send Sam the invoice',
    });
    const again = new Commitments(new LifeStore(file), mentioned, () => now);
    expect((again.tool({ action: 'list' }) as Listed).commitments).toHaveLength(1);
  });

  it('refuses a due date it cannot read, and a vague "which"', () => {
    const c = new Commitments(new LifeStore(), join(folder(), 'm.json'));
    expect(c.tool({ action: 'add', what: 'x', due: 'soonish' })).toHaveProperty('error');
    c.tool({ action: 'add', what: 'Ring Alex' });
    c.tool({ action: 'add', what: 'Ring Robin' });
    expect(c.tool({ action: 'done', which: 'ring' })).toHaveProperty('error');
    expect(c.tool({ action: 'drop', which: 'robin' })).toHaveProperty('result');
    expect((c.tool({ action: 'list' }) as Listed).commitments).toHaveLength(1);
  });

  it('a tick wins even when it happens in the same moment as the promise was made', () => {
    const life = new LifeStore();
    const c = new Commitments(life, join(folder(), 'm.json'), () => 1000);
    c.tool({ action: 'add', what: 'Water the plants' });
    c.tool({ action: 'done', which: 'plants' });
    expect((c.tool({ action: 'list' }) as Listed).commitments).toEqual([]);
  });

  it('brings over promises from the old file once', () => {
    const dir = folder();
    const old = join(dir, 'commitments.json');
    writeFileSync(
      old,
      JSON.stringify([{ id: 'c-1', what: 'Post the parcel', createdAt: 5, remindedAt: 6 }]),
    );
    const life = new LifeStore();
    const c = new Commitments(life, join(dir, 'm.json'), () => 100);
    c.adopt(old);
    expect((c.tool({ action: 'list' }) as Listed).commitments[0]?.what).toBe('Post the parcel');
    expect(life.items('commitments')[0]).not.toHaveProperty('remindedAt');
    c.tool({ action: 'drop', which: 'parcel' });
    c.adopt(old);
    expect((c.tool({ action: 'list' }) as Listed).commitments).toEqual([]);
  });

  it('reads a date as the end of that day', () => {
    expect(new Date(parseDue('2026-12-15') as number).getHours()).toBe(23);
    expect(parseDue('')).toBeUndefined();
  });
});
