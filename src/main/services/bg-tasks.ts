/** Runs background tasks (shared/bg-tasks.ts): a queue with up to MAX_RUNNING at once, saved in
 *  userData/bg-tasks.json so the list survives restarts. The actual work for a task is given in
 *  (`work`); this class decides when tasks start, records progress and the result. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MAX_RUNNING, nextToStart, pruneTasks, type BgTask } from '@shared/bg-tasks';

export interface TaskProgress {
  /** One Claude request finished, costing this much. */
  step(usd: number): void;
  /** The task should stop (cancelled or paused): check between steps. */
  signal: AbortSignal;
}

export class BackgroundTasks {
  private tasks: BgTask[] = [];
  private controllers = new Map<string, AbortController>();

  constructor(
    private readonly d: {
      file?: string;
      /** Does the task's work; returns the result text. */
      work(task: BgTask, p: TaskProgress): Promise<string>;
      onFinished?(task: BgTask): void;
      now?: () => number;
      max?: number;
    },
  ) {
    try {
      if (d.file && existsSync(d.file)) {
        const j = JSON.parse(readFileSync(d.file, 'utf8')) as unknown;
        if (Array.isArray(j)) this.tasks = j as BgTask[];
      }
    } catch {
      /* fresh */
    }
    // Cut off by Alton closing: not run again by itself (carrying on after restarts is separate).
    for (const t of this.tasks)
      if (t.status === 'running') {
        t.status = 'failed';
        t.error = 'Stopped when Alton closed.';
        t.finishedAt = t.updatedAt;
      }
  }

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }

  private save(): void {
    this.tasks = pruneTasks(this.tasks);
    if (!this.d.file) return;
    try {
      mkdirSync(dirname(this.d.file), { recursive: true });
      writeFileSync(`${this.d.file}.tmp`, JSON.stringify(this.tasks));
      renameSync(`${this.d.file}.tmp`, this.d.file);
    } catch {
      /* not fatal */
    }
  }

  list(): BgTask[] {
    return [...this.tasks];
  }

  get(id: string): BgTask | undefined {
    return this.tasks.find((t) => t.id === id);
  }

  /** Add a task; it starts now if there's room, otherwise it waits its turn. */
  add(goal: string, kind: BgTask['kind'] = 'research'): BgTask {
    const t = this.now();
    const task: BgTask = {
      id: `bg-${t.toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      kind,
      goal: goal.trim().slice(0, 500),
      status: 'queued',
      createdAt: t,
      updatedAt: t,
      steps: 0,
      costUsd: 0,
    };
    this.tasks.unshift(task);
    this.save();
    this.pump();
    return task;
  }

  /** Start whatever can start. */
  pump(): void {
    for (const task of nextToStart(this.tasks, this.d.max ?? MAX_RUNNING)) void this.run(task);
  }

  private async run(task: BgTask): Promise<void> {
    const ctrl = new AbortController();
    this.controllers.set(task.id, ctrl);
    task.status = 'running';
    task.startedAt ??= this.now();
    task.updatedAt = this.now();
    this.save();
    try {
      const text = await this.d.work(task, {
        signal: ctrl.signal,
        step: (usd) => {
          task.steps++;
          task.costUsd = Math.round((task.costUsd + usd) * 10_000) / 10_000;
          task.updatedAt = this.now();
          this.save();
        },
      });
      if (ctrl.signal.aborted) return; // paused or cancelled meanwhile: that state stands
      task.status = 'done';
      task.result = text.slice(0, 2000);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      task.status = 'failed';
      task.error = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    } finally {
      this.controllers.delete(task.id);
    }
    task.finishedAt = this.now();
    task.updatedAt = this.now();
    this.save();
    this.d.onFinished?.(task);
    this.pump();
  }

  /** Running and waiting tasks. */
  running(): BgTask[] {
    return this.tasks.filter((t) => t.status === 'running');
  }
}
