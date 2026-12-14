import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Guitar } from '../../src/main/services/guitar';
import { LifeStore } from '../../src/main/services/life-store';

const folder = (): string => mkdtempSync(join(tmpdir(), 'gt-'));

describe('the practice log on the PC', () => {
  it('keeps the old log, adds to it and remembers after a restart', () => {
    const dir = folder();
    const old = join(dir, 'guitar-log.json');
    writeFileSync(old, JSON.stringify([{ day: '2026-12-13', minutes: 15 }]));
    const file = join(dir, 'life.json');
    const now = new Date(2026, 11, 14, 19).getTime();
    const g = new Guitar(new LifeStore(file), () => now);
    g.adopt(old);
    g.tool({ action: 'log', minutes: 10 });
    g.tool({ action: 'log', minutes: 5 });
    const again = new Guitar(new LifeStore(file), () => now);
    again.adopt(old);
    expect(again.log().map((p) => [p.id, p.minutes])).toEqual([
      ['2026-12-13-pc', 15],
      ['2026-12-14-pc', 15],
    ]);
    expect(again.tool({ action: 'progress' })).toMatchObject({ streakDays: 2, totalDays: 2 });
  });
});
