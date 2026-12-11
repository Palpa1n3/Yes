import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BackgroundTasks, type TaskProgress } from '../../src/main/services/bg-tasks';
import { describeTasks, findTask, nextToStart, pruneTasks, type BgTask } from '@shared/bg-tasks';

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

    // The list survives a restart; tasks cut off by closing wait to carry on.
    const again = new BackgroundTasks({ file, work: vi.fn(), now: () => now });
    const byGoal = Object.fromEntries(again.list().map((t) => [t.goal, t.status]));
    expect(byGoal).toMatchObject({
      a: 'done',
      b: 'failed',
      c: 'queued',
      d: 'queued',
      e: 'queued',
    });
    expect(
      again
        .recovered()
        .map((t) => t.goal)
        .sort(),
    ).toEqual(['c', 'd', 'e']);
  });

  it('carries on after a restart from the saved progress, but gives up after repeated crashes', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'arc-bg-')), 'bg-tasks.json');
    // First run: saves progress, then Alton "closes" (the work never finishes).
    const first = new BackgroundTasks({
      file,
      work: (_t, p) => {
        p.step(0.01);
        p.checkpoint({ round: 2 });
        return new Promise<string>(() => undefined);
      },
    });
    const task = first.add('long research');
    await tick();
    // Restart: it's queued again and, when started, gets what it had saved.
    const seen: unknown[] = [];
    const second = new BackgroundTasks({
      file,
      work: (_t, p) => {
        seen.push(p.saved);
        return new Promise<string>(() => undefined);
      },
    });
    expect(second.get(task.id)).toMatchObject({ status: 'queued', recoveries: 1, steps: 1 });
    second.pump();
    await tick();
    expect(seen).toEqual([{ round: 2 }]);
    // Alton closes during it a second time (carried on again), then a third: it stops for good.
    const third = new BackgroundTasks({ file, work: () => new Promise<string>(() => undefined) });
    expect(third.get(task.id)).toMatchObject({ status: 'queued', recoveries: 2 });
    third.pump();
    await tick();
    const after = new BackgroundTasks({ file, work: vi.fn() });
    expect(after.get(task.id)).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/Alton closed during this task 3 times/),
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

describe('pause, resume, edit and cancel', () => {
  /** Work that saves a checkpoint each "round" and stops when told to. */
  function rounds() {
    const seen: Array<{ goal: string; saved: unknown }> = [];
    const go = new Map<string, () => void>();
    const work = vi.fn(async (task: BgTask, p: TaskProgress) => {
      seen.push({ goal: task.goal, saved: p.saved });
      let round = (p.saved as { round?: number } | undefined)?.round ?? 0;
      while (round < 3) {
        await new Promise<void>((resolve, reject) => {
          go.set(task.goal, resolve);
          p.signal.addEventListener('abort', () => reject(new Error('stopped')), { once: true });
        });
        round++;
        p.step(0.01);
        p.checkpoint({ round });
      }
      return `${task.goal} finished after round ${round}`;
    });
    return { work, seen, go };
  }

  it('pauses with progress kept, and carries on from there when resumed', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'arc-bg-')), 'bg-tasks.json');
    const r = rounds();
    const bg = new BackgroundTasks({ file, work: r.work });
    const t = bg.add('budget keyboards');
    await tick();
    r.go.get('budget keyboards')?.();
    await tick();
    expect(bg.tool({ action: 'pause', task: 'the keyboard one' })).toEqual({
      result: 'Paused “budget keyboards” after 1 step. Say resume to carry on from there.',
    });
    await tick();
    expect(bg.get(t.id)?.status).toBe('paused');
    expect(bg.tool({ action: 'resume' })).toMatchObject({
      result: expect.stringMatching(/Carrying on/),
    });
    await tick();
    expect(r.seen.at(-1)).toEqual({ goal: 'budget keyboards', saved: { round: 1 } });
    r.go.get('budget keyboards')?.();
    await tick();
    r.go.get('budget keyboards')?.();
    await tick();
    await tick();
    expect(bg.get(t.id)).toMatchObject({
      status: 'done',
      steps: 3,
      result: 'budget keyboards finished after round 3',
    });
  });

  it('cancels for good, and edits start again with the new goal', async () => {
    const r = rounds();
    const bg = new BackgroundTasks({ work: r.work, max: 1 });
    const a = bg.add('flights to Spain');
    const b = bg.add('free video editors');
    await tick();
    expect(bg.get(b.id)?.status).toBe('queued');
    expect(bg.tool({ action: 'edit', task: 'video', goal: 'free photo editors' })).toEqual({
      result:
        'Changed “free video editors” to “free photo editors”. It starts again with the new goal.',
    });
    expect(bg.tool({ action: 'cancel', task: 'spain' })).toEqual({
      result: 'Cancelled “flights to Spain”.',
    });
    await tick();
    expect(bg.get(a.id)?.status).toBe('cancelled');
    // With the first cancelled, the edited one starts, fresh.
    expect(bg.get(b.id)?.status).toBe('running');
    expect(r.seen.at(-1)).toEqual({ goal: 'free photo editors', saved: undefined });
    expect(bg.tool({ action: 'cancel', task: 'spain' })).toEqual({
      result: '“flights to Spain” has already cancelled.',
    });
  });
});

describe('finding the task the person means', () => {
  const t = (id: string, goal: string, status: BgTask['status'] = 'running'): BgTask => ({
    id,
    kind: 'research',
    goal,
    status,
    createdAt: 1,
    updatedAt: 1,
    steps: 0,
    costUsd: 0,
  });
  const list = [
    t('a', 'budget mechanical keyboards'),
    t('b', 'cheap flights to Spain'),
    t('c', 'old one', 'done'),
  ];

  it('by id, by words from the goal, or the only open one', () => {
    expect(findTask(list, 'b')).toEqual({ task: list[1] });
    expect(findTask(list, 'the keyboard research')).toEqual({ task: list[0] });
    expect(findTask(list, '')).toMatchObject({
      error: 'Which task?',
      open: [list[0]?.goal, list[1]?.goal],
    });
    expect(findTask([list[0]!], '')).toEqual({ task: list[0] });
    expect(findTask(list, 'pizza')).toMatchObject({
      error: expect.stringMatching(/No background task matches/),
    });
    expect(findTask(list, '', 'paused')).toEqual({ error: 'No paused background task.' });
  });
});

describe('waiting on another task, and trying again', () => {
  it('starts after the first one, with its findings; stops if that one fails', async () => {
    const c = controllable();
    const seen = new Map<string, string | undefined>();
    const bg = new BackgroundTasks({
      work: (t, p) => (seen.set(t.goal, t.context), c.work(t, p)),
    });
    const a = bg.add('prices');
    bg.add('table', 'research', undefined, undefined, undefined, a);
    await tick();
    expect(c.pending.has('table')).toBe(false);
    c.pending.get('prices')?.resolve('£300 at the shop.');
    await tick();
    await tick();
    expect(seen.get('table')).toContain('£300 at the shop.');

    const b = bg.add('broken');
    const waiting = bg.add('never', 'research', undefined, undefined, undefined, b);
    await tick();
    bg.cancel(b);
    expect(bg.get(waiting.id)).toMatchObject({ status: 'failed' });
    expect(seen.has('never')).toBe(false);
  });

  it('tries once more after a temporary failure, but not after a real one', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const bg = new BackgroundTasks({
        work: async (t) => {
          calls++;
          throw new Error(t.goal === 'busy' ? '529 overloaded' : 'No such page');
        },
      });
      const busy = bg.add('busy');
      await vi.advanceTimersByTimeAsync(1);
      expect(bg.get(busy.id)).toMatchObject({ status: 'queued', retries: 1 });
      await vi.advanceTimersByTimeAsync(61_000);
      expect(bg.get(busy.id)).toMatchObject({ status: 'failed' });
      expect(calls).toBe(2);
      const bad = bg.add('bad');
      await vi.advanceTimersByTimeAsync(1);
      expect(bg.get(bad.id)).toMatchObject({ status: 'failed' });
      expect(calls).toBe(3);
      const step = bg.add('busy', 'research', 'project-1');
      await vi.advanceTimersByTimeAsync(1);
      expect(bg.get(step.id)).toMatchObject({ status: 'failed' });
    } finally {
      vi.useRealTimers();
    }
  });
});
