import { describe, expect, it } from 'vitest';
import { guessPriority, heldBack, nextToStart, priorityScore, type BgTask } from '@shared/bg-tasks';

const HOUR = 3_600_000;
const t = (id: string, o: Partial<BgTask> = {}): BgTask => ({
  id,
  kind: 'research',
  goal: id,
  status: 'queued',
  createdAt: 0,
  updatedAt: 0,
  steps: 0,
  costUsd: 0,
  ...o,
});

describe('which background task goes first', () => {
  it('reads urgency from the wording', () => {
    expect(guessPriority('urgent: is my train cancelled tonight?')).toBe('high');
    expect(guessPriority('find a gift idea by tomorrow')).toBe('high');
    expect(guessPriority('no rush, look into heat pumps whenever')).toBe('low');
    expect(guessPriority('best budget keyboards')).toBe('normal');
  });

  it('high before normal before low, own requests before project runs, oldest on a tie', () => {
    const list = [
      t('low', { priority: 'low' }),
      t('project', { projectId: 'p' }),
      t('normal-new', { createdAt: 2 }),
      t('normal-old', { createdAt: 1 }),
      t('high', { priority: 'high', createdAt: 3 }),
    ];
    expect(nextToStart(list, 5, 3).map((x) => x.id)).toEqual([
      'high',
      'normal-old',
      'normal-new',
      'project',
      'low',
    ]);
    expect(nextToStart([...list, t('busy', { status: 'running' })], 2, 3).map((x) => x.id)).toEqual(
      ['high'],
    );
  });

  it('a long wait moves a task up, so nothing waits forever', () => {
    const now = 10 * HOUR;
    const oldLow = t('old-low', { priority: 'low', createdAt: 0 });
    const freshNormal = t('fresh', { createdAt: now });
    expect(priorityScore(oldLow, now)).toBeGreaterThan(
      priorityScore(t('x', { priority: 'low', createdAt: now }), now),
    );
    // After ten hours, a low-priority task goes before a fresh normal one (the bonus is capped).
    expect(priorityScore(oldLow, now)).toBe(0 + 60 + 200);
    expect(priorityScore(freshNormal, now)).toBe(150 + 60);
    expect(nextToStart([freshNormal, oldLow], 1, now).map((x) => x.id)).toEqual(['old-low']);
    expect(priorityScore(t('y', { createdAt: 0 }), 100 * HOUR)).toBe(150 + 60 + 200);
  });

  it('near the spending limit, low-priority tasks and project runs wait', () => {
    const list = [t('low', { priority: 'low' }), t('project', { projectId: 'p' }), t('normal')];
    expect(heldBack(list[0]!, 85)).toBe(true);
    expect(heldBack(list[0]!, 50)).toBe(false);
    expect(nextToStart(list, 3, 0, 85).map((x) => x.id)).toEqual(['normal']);
    expect(nextToStart(list, 3, 0, 10)).toHaveLength(3);
  });
});
