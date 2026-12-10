import { describe, expect, it } from 'vitest';
import type { BgTask } from '@shared/bg-tasks';
import { nowLines, type NowInput } from '@shared/status';

const task = (status: BgTask['status'], goal: string): BgTask => ({
  id: goal,
  kind: 'research',
  goal,
  status,
  createdAt: 0,
  updatedAt: 0,
  steps: 0,
  costUsd: 0,
});
const base: NowInput = { approvals: [], tasks: [], projects: [], budgetPct: 0, now: 0 };

describe('Right now', () => {
  it('is empty when nothing is happening, including finished work', () => {
    expect(nowLines({ ...base, tasks: [task('done', 'old')] })).toEqual([]);
  });

  it('puts what needs you first, then what is happening, then what is waiting', () => {
    const lines = nowLines({
      ...base,
      approvals: [{ title: 'Move 3 files to the Recycle Bin?' }],
      agent: { state: 'running', task: 'tidy mail', last: 'Opening the inbox', question: null },
      tasks: [task('queued', 'later one'), task('running', 'flights')],
      budgetPct: 85,
    });
    expect(lines.map((l) => l.kind)).toEqual(['waiting', 'doing', 'doing', 'later']);
    expect(lines[1]).toMatchObject({
      what: 'Opening the inbox',
      why: 'Agent Mode task: tidy mail',
    });
    expect(lines[3]?.why).toContain('85%');
  });
});
