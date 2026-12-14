import { describe, expect, it } from 'vitest';
import { BackgroundTasks } from '../../src/main/services/bg-tasks';
import { taskActions } from '@shared/work';

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('trying a background task again', () => {
  it('redoes the one that failed and the ones that waited for it', async () => {
    let fail = true;
    const bg = new BackgroundTasks({
      work: async (t) => {
        if (fail && t.goal === 'first') throw new Error('nothing found');
        return `done ${t.goal}`;
      },
    } as ConstructorParameters<typeof BackgroundTasks>[0]);
    const a = bg.add('first');
    const b = bg.add('second', 'research', undefined, undefined, undefined, a);
    const c = bg.add('third', 'research', undefined, undefined, undefined, b);
    for (let i = 0; i < 5; i++) await tick();
    expect([a, b, c].map((t) => bg.get(t.id)?.status)).toEqual(['failed', 'failed', 'failed']);
    expect(taskActions(bg.get(c.id)!)).toEqual(['retry']);

    fail = false;
    // Asked on the last one: it starts from the one that went wrong.
    expect(bg.retry(bg.get(c.id)!)).toEqual({
      ok: true,
      message: 'Trying “first” again, and the 2 that waited for it.',
    });
    for (let i = 0; i < 10; i++) await tick();
    expect([a, b, c].map((t) => bg.get(t.id)?.status)).toEqual(['done', 'done', 'done']);
    expect(bg.retry(bg.get(a.id)!).ok).toBe(false);
  });

  it('leaves a project’s step to the project', async () => {
    const bg = new BackgroundTasks({
      work: async () => {
        throw new Error('broke');
      },
    } as ConstructorParameters<typeof BackgroundTasks>[0]);
    const t = bg.add('a step', 'research', 'pr-1');
    for (let i = 0; i < 5; i++) await tick();
    expect(taskActions(bg.get(t.id)!)).toEqual([]);
    expect(bg.retry(bg.get(t.id)!).ok).toBe(false);
  });
});
