/** Runs background tasks (shared/bg-tasks.ts): a queue with up to MAX_RUNNING at once, saved in
 *  userData/bg-tasks.json so the list survives restarts, with pause, resume, edit and cancel.
 *  Each task's progress (where its work got to) is saved after every step in its own file, so a
 *  paused task carries on from there. The actual work is given in (`work`); this class decides
 *  when tasks run, records progress and the result. */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  guessPriority,
  recoverTask,
  MAX_RUNNING,
  findTask,
  isOpen,
  nextToStart,
  pruneTasks,
  dependency,
  isTemporary,
  MAX_RETRIES,
  RETRY_AFTER_MS,
  type BgTask,
} from '@shared/bg-tasks';

export interface TaskProgress {
  /** One Claude request finished, costing this much. */
  step(usd: number): void;
  /** Save where the work has got to (JSON), to carry on from after a pause. */
  checkpoint(state: unknown): void;
  /** What a paused task had saved, when it's resumed (undefined for a fresh start). */
  saved: unknown;
  /** The task should stop (paused, cancelled or edited): check between steps. */
  signal: AbortSignal;
  /** How the result checked out (shown with the task). */
  checked(c: import('@shared/verify-result').ResultCheck): void;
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
      /** This month's spending as a % of the limit (near it, low-priority work waits). */
      budgetPct?: () => number;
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
    // Cut off by Alton closing: carried on from the saved progress (call pump() to start).
    this.tasks = this.tasks.map(recoverTask);
  }

  /** Tasks carried on after a restart, waiting to start (for a notice). */
  recovered(): BgTask[] {
    return this.tasks.filter((t) => t.status === 'queued' && (t.recoveries ?? 0) > 0);
  }

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }

  private save(): void {
    const before = new Set(this.tasks.map((t) => t.id));
    this.tasks = pruneTasks(this.tasks);
    // Progress files of tasks no longer kept go too.
    for (const id of before) if (!this.get(id)) this.dropState(id);
    if (!this.d.file) return;
    try {
      mkdirSync(dirname(this.d.file), { recursive: true });
      writeFileSync(`${this.d.file}.tmp`, JSON.stringify(this.tasks));
      renameSync(`${this.d.file}.tmp`, this.d.file);
    } catch {
      /* not fatal */
    }
  }

  /* ── Saved progress, one small file per task ── */
  private stateMem = new Map<string, unknown>();

  private stateFile(id: string): string | null {
    return this.d.file ? join(dirname(this.d.file), 'bg-task-state', `${id}.json`) : null;
  }

  private writeState(id: string, state: unknown): void {
    this.stateMem.set(id, state);
    const f = this.stateFile(id);
    if (!f) return;
    try {
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(`${f}.tmp`, JSON.stringify(state));
      renameSync(`${f}.tmp`, f);
    } catch {
      /* not fatal */
    }
  }

  private readState(id: string): unknown {
    if (this.stateMem.has(id)) return this.stateMem.get(id);
    const f = this.stateFile(id);
    try {
      return f && existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as unknown) : undefined;
    } catch {
      return undefined;
    }
  }

  private dropState(id: string): void {
    this.stateMem.delete(id);
    const f = this.stateFile(id);
    if (f) rmSync(f, { force: true });
  }

  list(): BgTask[] {
    return [...this.tasks];
  }

  get(id: string): BgTask | undefined {
    return this.tasks.find((t) => t.id === id);
  }

  /** Add a task; it starts now if there's room, otherwise it waits its turn. */
  add(
    goal: string,
    kind: BgTask['kind'] = 'research',
    projectId?: string,
    specialist?: BgTask['specialist'],
    context?: string,
    after?: BgTask,
  ): BgTask {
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
      ...(projectId ? { projectId } : {}),
      ...(specialist ? { specialist } : {}),
      ...(context ? { context: context.slice(0, 40_000) } : {}),
      priority: guessPriority(goal),
      ...(after ? { after: after.id, afterGoal: after.goal } : {}),
    };
    this.tasks.unshift(task);
    this.save();
    this.pump();
    return task;
  }

  /** Start whatever can start. */
  pump(): void {
    this.settleWaiting();
    for (const task of nextToStart(
      this.tasks,
      this.d.max ?? MAX_RUNNING,
      this.now(),
      this.d.budgetPct?.() ?? 0,
    ))
      void this.run(task);
    this.wakeForRetry();
  }

  /** Tasks waiting on another that has ended: hand its findings on, or stop them too. */
  private settleWaiting(): void {
    for (let changed = true; changed;) {
      changed = false;
      for (const t of this.tasks) {
        if (!t.after || !isOpen(t)) continue;
        const before = t.after;
        const next = dependency(t, this.get(before));
        if ('wait' in next) continue;
        delete t.after;
        t.updatedAt = this.now();
        changed = true;
        if ('ready' in next) {
          t.context = [t.context, next.ready].filter(Boolean).join('\n\n').slice(0, 40_000);
          this.save();
          continue;
        }
        t.status = 'failed';
        t.waitedOn = before;
        t.error = next.failed;
        t.finishedAt = this.now();
        this.save();
        this.d.onFinished?.(t);
      }
    }
  }

  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private wakeForRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const times = this.tasks
      .filter((t) => t.status === 'queued' && (t.notBefore ?? 0) > this.now())
      .map((t) => t.notBefore as number);
    if (!times.length) return;
    this.retryTimer = setTimeout(() => this.pump(), Math.min(...times) - this.now());
    this.retryTimer.unref?.();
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
        saved: this.readState(task.id),
        checked: (c) => {
          task.check = c;
        },
        checkpoint: (state) => {
          if (!ctrl.signal.aborted) this.writeState(task.id, state);
        },
        step: (usd) => {
          task.steps++;
          task.costUsd = Math.round((task.costUsd + usd) * 10_000) / 10_000;
          task.updatedAt = this.now();
          this.save();
        },
      });
      if (ctrl.signal.aborted) return; // paused, cancelled or edited meanwhile: that state stands
      task.status = 'done';
      // A project's step is read by the next one, so more of it is kept.
      task.result = text.slice(0, task.projectId ? 20_000 : 2000);
      delete task.context;
    } catch (err) {
      if (ctrl.signal.aborted) return;
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 300);
      // Not a project's step: those never retry by themselves, as that could keep spending.
      if (!task.projectId && isTemporary(error) && (task.retries ?? 0) < MAX_RETRIES) {
        // Back in the queue; it carries on from its saved progress.
        task.retries = (task.retries ?? 0) + 1;
        task.notBefore = this.now() + RETRY_AFTER_MS;
        task.status = 'queued';
        task.updatedAt = this.now();
        this.save();
        this.pump();
        return;
      }
      task.status = 'failed';
      task.error = error;
    } finally {
      // Only this run's handle: an edited or resumed task may already have a new run.
      if (this.controllers.get(task.id) === ctrl) this.controllers.delete(task.id);
      // A paused task has room for another to run meanwhile.
      if (ctrl.signal.aborted) this.pump();
    }
    task.finishedAt = this.now();
    task.updatedAt = this.now();
    this.dropState(task.id);
    this.save();
    this.d.onFinished?.(task);
    this.pump();
  }

  private stop(task: BgTask): void {
    this.controllers.get(task.id)?.abort();
  }

  /** Pause a running or waiting task; it keeps its progress. */
  pause(task: BgTask): string {
    if (task.status !== 'running' && task.status !== 'queued')
      return `“${task.goal}” is ${task.status}, so there's nothing to pause.`;
    task.status = 'paused';
    task.updatedAt = this.now();
    this.stop(task);
    this.save();
    return `Paused “${task.goal}”${task.steps ? ` after ${task.steps} step${task.steps === 1 ? '' : 's'}` : ''}. Say resume to carry on from there.`;
  }

  /** Put a paused task back in the queue; it carries on from its saved progress. */
  resume(task: BgTask): string {
    if (task.status !== 'paused') return `“${task.goal}” isn't paused (it's ${task.status}).`;
    task.status = 'queued';
    delete task.notBefore;
    task.updatedAt = this.now();
    this.save();
    this.pump();
    return `Carrying on with “${task.goal}”${task.status === 'queued' ? ' as soon as there is room' : ''}.`;
  }

  /** Change how important a task is (it moves up or down the queue). */
  prioritise(task: BgTask, priority: string): string {
    if (priority !== 'high' && priority !== 'normal' && priority !== 'low')
      return 'Priority must be high, normal or low.';
    task.priority = priority;
    task.updatedAt = this.now();
    this.save();
    this.pump();
    return `“${task.goal}” is now ${priority} priority${task.status === 'queued' ? ' in the queue' : ''}.`;
  }

  /** Stop a task for good. */
  cancel(task: BgTask): string {
    if (!isOpen(task))
      return `“${task.goal}” has already ${task.status === 'done' ? 'finished' : task.status}.`;
    task.status = 'cancelled';
    task.finishedAt = this.now();
    task.updatedAt = this.now();
    this.stop(task);
    this.dropState(task.id);
    this.save();
    this.pump();
    return `Cancelled “${task.goal}”.`;
  }

  /** Start a failed or cancelled task again, with whatever it needed first and whatever
   *  stopped because of it. Only from the screen: it spends money. */
  retry(task: BgTask): { ok: boolean; message: string } {
    const stopped = (t: BgTask): boolean => t.status === 'failed' || t.status === 'cancelled';
    const no = (message: string) => ({ ok: false, message });
    if (!stopped(task)) return no(`“${task.goal}” hasn’t stopped, so there’s nothing to redo.`);
    if (task.projectId) return no('Resume the project to carry this on.');
    // Back to the first one that didn't finish.
    let first = task;
    for (let id = first.after ?? first.waitedOn; id; id = first.after ?? first.waitedOn) {
      const before = this.get(id);
      if (!before) return no(`The task “${first.afterGoal}” it needed is no longer kept.`);
      if (!stopped(before)) break;
      first = before;
    }
    const again = [first];
    for (let i = 0; i < again.length; i++) {
      const done = again[i] as BgTask;
      again.push(
        ...this.tasks.filter(
          (t) => stopped(t) && !again.includes(t) && (t.waitedOn ?? t.after) === done.id,
        ),
      );
    }
    for (const t of again) {
      const before = t.after ?? t.waitedOn;
      if (before) t.after = before;
      delete t.waitedOn;
      delete t.error;
      delete t.result;
      delete t.check;
      delete t.retries;
      delete t.recoveries;
      delete t.notBefore;
      delete t.startedAt;
      delete t.finishedAt;
      t.status = 'queued';
      t.updatedAt = this.now();
    }
    this.save();
    this.pump();
    return {
      ok: true,
      message:
        again.length === 1
          ? `Trying “${first.goal}” again.`
          : `Trying “${first.goal}” again, and the ${again.length - 1} that waited for it.`,
    };
  }

  /** Change what a task should do; it starts again with the new goal. */
  edit(task: BgTask, goal: string): string {
    const g = goal.trim().slice(0, 500);
    if (!g) return 'What should it do instead?';
    if (!isOpen(task))
      return `“${task.goal}” has already ${task.status === 'done' ? 'finished' : task.status}; start a new task instead.`;
    const wasPaused = task.status === 'paused';
    this.stop(task);
    this.dropState(task.id);
    const old = task.goal;
    task.goal = g;
    task.steps = 0;
    delete task.retries;
    delete task.notBefore;
    task.status = wasPaused ? 'paused' : 'queued';
    task.updatedAt = this.now();
    this.save();
    this.pump();
    return `Changed “${old}” to “${g}”. It ${wasPaused ? 'stays paused until you resume it' : 'starts again with the new goal'}.`;
  }

  /** The manage_background_task tool: pause / resume / cancel / edit, by id or by its goal. */
  tool(input: unknown): unknown {
    const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    const action = typeof o.action === 'string' ? o.action : '';
    const which = typeof o.task === 'string' ? o.task : '';
    const found = findTask(this.tasks, which, action === 'resume' ? 'paused' : undefined);
    if ('error' in found) return found;
    const t = found.task;
    if (action === 'pause') return { result: this.pause(t) };
    if (action === 'resume') return { result: this.resume(t) };
    if (action === 'cancel') return { result: this.cancel(t) };
    if (action === 'edit')
      return { result: this.edit(t, typeof o.goal === 'string' ? o.goal : '') };
    if (action === 'prioritise' || action === 'prioritize')
      return { result: this.prioritise(t, typeof o.priority === 'string' ? o.priority : '') };
    return { error: 'action must be pause, resume, cancel, edit or prioritise.' };
  }
}
