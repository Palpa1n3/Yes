import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BackgroundTasks, type TaskProgress } from '../../src/main/services/bg-tasks';
import { describeTasks, nextToStart, pruneTasks, type BgTask } from '@shared/bg-tasks';

/** Work that finishes only when the test says so. */
function controllable() {
  const pending = new Map<
    string,
    { resolve: (s: string) => void; reject: (e: Error) => void; p: TaskProgress }
  >();
  const work = vi.fn(
    (task: BgTask, p: TaskProgress) =>
      new Promise<string>((resolve, reject) => pending.set(task.goal, { resolve, reject, p })),
  );
  return { work, pending };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('several background tasks at once', () => {
  it('runs up to three together, queues the rest, and starts them as others finish', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'arc-bg-')), 'bg-tasks.json');
    const c = controllable();
    const finished: string[] = [];
    let now = 1000;
    const bg = new BackgroundTasks({
      file,
      work: c.work,
      onFinished: (t) => finished.push(`${t.goal}:${t.status}`),
      now: () => now++,
    });
    for (const g of ['a', 'b', 'c', 'd', 'e']) bg.add(g);
    await tick();
    expect(c.work).toHaveBeenCalledTimes(3);
    expect(
      bg
        .list()
        .filter((t) => t.status === 'queued')
        .map((t) => t.goal)
        .sort(),
    ).toEqual(['d', 'e']);

    // Progress is recorded per step.
    c.pending.get('a')?.p.step(0.02);
    c.pending.get('a')?.p.step(0.01);
    expect(bg.list().find((t) => t.goal === 'a')).toMatchObject({ steps: 2, costUsd: 0.03 });

    c.pending.get('a')?.resolve('All about a.');
    await tick();
    await tick();
    expect(c.work).toHaveBeenCalledTimes(4);
    expect(c.work.mock.calls[3]?.[0].goal).toBe('d');
    c.pending.get('b')?.reject(new Error('Claude was busy'));
    await tick();
    await tick();
    expect(finished).toEqual(['a:done', 'b:failed']);
    expect(bg.list().find((t) => t.goal === 'b')?.error).toBe('Claude was busy');
    expect(bg.list().find((t) => t.goal === 'a')?.result).toBe('All about a.');

    // The list survives a restart; tasks cut off by closing are marked, not re-run.
    const again = new BackgroundTasks({ file, work: vi.fn(), now: () => now });
    const byGoal = Object.fromEntries(again.list().map((t) => [t.goal, t.status]));
    expect(byGoal).toMatchObject({
      a: 'done',
      b: 'failed',
      c: 'failed',
      d: 'failed',
      e: 'failed',
    });
  });
});

describe('background task rules', () => {
  const t = (id: string, status: BgTask['status'], createdAt: number): BgTask => ({
    id,
    kind: 'research',
    goal: id,
    status,
    createdAt,
    updatedAt: createdAt,
    steps: 0,
    costUsd: 0,
  });

  it('starts the oldest queued tasks while there is room', () => {
    const list = [t('new', 'queued', 3), t('old', 'queued', 1), t('run', 'running', 2)];
    expect(nextToStart(list, 3).map((x) => x.id)).toEqual(['old', 'new']);
    expect(nextToStart(list, 2).map((x) => x.id)).toEqual(['old']);
    expect(nextToStart(list, 1)).toEqual([]);
  });

  it('keeps open tasks and only the latest finished ones, and describes them simply', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      ...t(`d${i}`, 'done', i),
      finishedAt: i,
    }));
    const kept = pruneTasks([...many, t('q', 'queued', 0)], 30);
    expect(kept).toHaveLength(31);
    expect(kept.some((x) => x.id === 'q')).toBe(true);
    expect(kept.some((x) => x.id === 'd0')).toBe(false);
    expect(describeTasks([{ ...t('x', 'queued', 0), costUsd: 0.125 }], 5 * 60_000)).toEqual([
      {
        id: 'x',
        goal: 'x',
        status: 'waiting to start',
        started: '5 min ago',
        steps: 0,
        cost: '$0.13',
      },
    ]);
  });
});
