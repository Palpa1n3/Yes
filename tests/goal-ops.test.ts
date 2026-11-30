import { describe, expect, it } from 'vitest';
import { applyGoalOps, cleanGoalOp } from '@shared/goal-ops';

describe('goals edited on the phone', () => {
  it('checks what comes over the wire', () => {
    expect(cleanGoalOp({ title: '  Save  £500 ', op: 'add' })).toEqual({
      title: 'Save £500',
      op: 'add',
    });
    expect(cleanGoalOp({ title: 'Run', op: 'progress', progress: 140 })).toEqual({
      title: 'Run',
      op: 'progress',
      progress: 100,
    });
    expect(cleanGoalOp({ title: '', op: 'add' })).toBeNull();
    expect(cleanGoalOp({ title: 'x', op: 'delete' })).toBeNull();
    expect(cleanGoalOp({ title: 'x', op: 'progress', progress: 'lots' })).toBeNull();
  });

  it('shows the phone’s own changes on top of the PC’s goals until they arrive', () => {
    const pc = [
      { title: 'Save £500', progress: 40 },
      { title: 'Read 12 books', progress: 90 },
    ];
    const ops = [
      { title: 'save £500', op: 'progress' as const, progress: 60 },
      { title: 'Learn to swim', op: 'add' as const },
      { title: 'Read 12 books', op: 'progress' as const, progress: 100 },
    ];
    expect(applyGoalOps(pc, ops)).toEqual([
      { title: 'Save £500', progress: 60 },
      { title: 'Learn to swim', progress: 0 },
    ]);
    expect(pc[0]?.progress).toBe(40); // the PC's list itself isn't changed
  });
});
