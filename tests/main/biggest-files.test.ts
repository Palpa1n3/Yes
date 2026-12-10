import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { biggestFiles } from '../../src/main/services/storage-info';
import { optimisationTips } from '../../src/main/services/toolbox';

describe('PC check-up: biggest files and tips', () => {
  it('lists the biggest first, including in sub-folders, and skips small ones', async () => {
    const root = mkdtempSync(join(tmpdir(), 'arc-big-'));
    mkdirSync(join(root, 'sub'));
    writeFileSync(join(root, 'small'), 'x');
    writeFileSync(join(root, 'mid'), 'x'.repeat(2000));
    writeFileSync(join(root, 'sub', 'big'), 'x'.repeat(5000));
    const r = await biggestFiles([root, join(root, 'missing')], {
      budgetMs: 5000,
      top: 5,
      atLeast: 1000,
    });
    expect(r.files.map((f) => f.path)).toEqual([join(root, 'sub', 'big'), join(root, 'mid')]);
    expect(r.complete).toBe(true);
  });

  it('names what is frozen, busy and safe to stop starting', () => {
    const tips = optimisationTips({
      startupApps: ['Steam'],
      optionalStartup: ['Steam'],
      hung: ['Notepad'],
      heavy: [
        { name: 'Game', cpu: 60 },
        { name: 'Idle', cpu: 2 },
      ],
      powerPlan: 'Balanced',
      uptimeHours: 3,
      disks: [],
      memUsedPct: 40,
      topMemory: [],
    }).join(' ');
    expect(tips).toContain('Not responding right now: Notepad');
    expect(tips).toContain('Game (60%)');
    expect(tips).not.toContain('Idle');
    expect(tips).toContain('stop starting with Windows: Steam');
  });
});
