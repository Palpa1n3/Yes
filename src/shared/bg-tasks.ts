/** Background tasks (Phase 4): work Alton does on its own while you carry on: research now, and
 *  longer projects later. Several run at once (up to MAX_RUNNING), the rest wait in a queue.
 *  Background tasks only think, search the web and write results to Notes: they never use the
 *  mouse and keyboard (that's Agent Mode, one at a time) or anything risky. Pure; tested in
 *  tests/bg-tasks.test.ts. */

export type BgStatus = 'queued' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled';

export interface BgTask {
  id: string;
  kind: 'research';
  /** What to do, in the person's words. */
  goal: string;
  status: BgStatus;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  finishedAt?: number;
  /** Claude requests made so far. */
  steps: number;
  costUsd: number;
  /** The finished write-up (start of it), or why it failed. */
  result?: string;
  error?: string;
  /** Extra instructions and earlier findings (a project's step). */
  context?: string;
  /** A run of this multi-day project (shared/projects.ts). */
  projectId?: string;
  /** How important it is (set by the person, or guessed from the wording). */
  priority?: Priority;
  /** Which specialist does it (shared/specialists.ts); the researcher when not set. */
  specialist?: import('./specialists').SpecialistId;
  /** The task this one waits for; its findings are handed on when it's done. */
  after?: string;
  /** That task's goal, to say what is being waited for. */
  afterGoal?: string;
  /** It stopped because this task didn't finish. */
  waitedOn?: string;
  /** Tries again after a temporary failure, and not before this time. */
  retries?: number;
  notBefore?: number;
  /** Times it was carried on after Alton closed mid-task. */
  recoveries?: number;
  /** How the result checked out (shared/verify-result.ts). */
  check?: import('./verify-result').ResultCheck;
}

/** How many times a task may be carried on after Alton closed mid-task (more suggests the task
 *  itself makes Alton crash, so it stops). */
export const MAX_RECOVERIES = 2;

/** At start-up: a task that was running when Alton closed carries on from its saved progress
 *  (background tasks only research, so nothing irreversible can repeat), unless it has been
 *  cut off too often. */
export function recoverTask(t: BgTask): BgTask {
  if (t.status !== 'running') return t;
  const n = (t.recoveries ?? 0) + 1;
  if (n > MAX_RECOVERIES)
    return {
      ...t,
      status: 'failed',
      error: `Stopped: Alton closed during this task ${n} times, so it isn't carried on again.`,
      finishedAt: t.updatedAt,
    };
  return { ...t, status: 'queued', recoveries: n };
}

/** A temporary failure gets this many more tries, this long apart. */
export const MAX_RETRIES = 1;
export const RETRY_AFTER_MS = 60_000;

/** Worth another go: busy or unreachable, not something wrong with the task itself. */
export const isTemporary = (error: string): boolean =>
  /\b(429|500|502|503|504|529)\b|rate.?limit|overloaded|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|connection error|timed out/i.test(
    error,
  );

/** What happens to a task waiting on another: carry on waiting, start with its findings, or
 *  stop because the other one didn't finish. */
export function dependency(
  t: BgTask,
  other: BgTask | undefined,
): { wait: true } | { ready: string } | { failed: string } {
  if (other && isOpen(other)) return { wait: true };
  if (other?.status === 'done')
    return { ready: `Findings of the task “${other.goal}” done first:\n${other.result ?? ''}` };
  return { failed: `Stopped: “${t.afterGoal ?? 'the task before it'}” didn't finish.` };
}

/** How many background tasks may run at the same time. */
export const MAX_RUNNING = 3;

export const isOpen = (t: BgTask): boolean =>
  t.status === 'queued' || t.status === 'running' || t.status === 'paused';

export type Priority = 'high' | 'normal' | 'low';

/** A priority from the wording ("urgent", "by tonight" → high; "whenever", "no rush" → low). */
export function guessPriority(goal: string): Priority {
  if (
    /\b(urgent|asap|as soon as possible|right away|today|tonight|by (tonight|tomorrow|this evening)|important)\b/i.test(
      goal,
    )
  )
    return 'high';
  if (
    /\b(no rush|whenever|when you (get|have) (a )?(chance|time)|low priority|not urgent|sometime)\b/i.test(
      goal,
    )
  )
    return 'low';
  return 'normal';
}

/** At or above this share of the monthly limit, low-priority tasks and project runs wait. */
export const HOLD_LOW_AT_PCT = 80;

/** How soon a queued task should start: priority, then the person's own requests before
 *  scheduled project runs, plus a little for every hour waited (so nothing waits forever). */
export function priorityScore(t: BgTask, now: number): number {
  const p = t.priority ?? 'normal';
  const base = p === 'high' ? 300 : p === 'low' ? 0 : 150;
  const asked = t.projectId ? 0 : 60;
  const waitedHours = Math.max(0, now - t.createdAt) / 3_600_000;
  return base + asked + Math.min(200, waitedHours * 20);
}

/** Held back for now (near the spending limit)? */
export function heldBack(t: BgTask, budgetPct: number): boolean {
  return budgetPct >= HOLD_LOW_AT_PCT && ((t.priority ?? 'normal') === 'low' || !!t.projectId);
}

/** Queued tasks that can start now, most important first, given how many are running. */
export function nextToStart(
  tasks: BgTask[],
  max = MAX_RUNNING,
  now = Date.now(),
  budgetPct = 0,
): BgTask[] {
  const running = tasks.filter((t) => t.status === 'running').length;
  return tasks
    .filter(
      (t) =>
        t.status === 'queued' && !t.after && (t.notBefore ?? 0) <= now && !heldBack(t, budgetPct),
    )
    .sort((a, b) => priorityScore(b, now) - priorityScore(a, now) || a.createdAt - b.createdAt)
    .slice(0, Math.max(0, max - running));
}

/** The task the person means: by id, or by words from its goal ("the keyboard one"). With no
 *  words, the only open task (or the only one in `status`). */
export function findTask(
  tasks: BgTask[],
  which: string,
  status?: BgStatus,
): { task: BgTask } | { error: string; open?: string[] } {
  const pool = tasks.filter((t) => (status ? t.status === status : isOpen(t)));
  const w = which.trim().toLowerCase();
  const byId = tasks.find((t) => t.id === which.trim());
  if (byId) return { task: byId };
  if (!w) {
    if (pool.length === 1 && pool[0]) return { task: pool[0] };
    return pool.length
      ? { error: 'Which task?', open: pool.map((t) => t.goal) }
      : { error: status ? `No ${status} background task.` : 'No background tasks are open.' };
  }
  const words = w
    .split(/\s+/)
    .filter((x) => x.length > 2 && !/^(the|one|task|research|about|that|this)$/.test(x));
  const score = (t: BgTask): number => words.filter((x) => t.goal.toLowerCase().includes(x)).length;
  const rank = (list: BgTask[]) =>
    list
      .map((t) => ({ t, s: score(t) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
  // Open tasks first; a finished one only when no open task matches.
  const inPool = rank(pool);
  const ranked = inPool.length ? inPool : rank(tasks);
  const best = ranked[0];
  if (!best)
    return { error: `No background task matches “${which}”.`, open: pool.map((t) => t.goal) };
  if (ranked[1] && ranked[1].s === best.s)
    return { error: 'More than one task matches; which one?', open: ranked.map((x) => x.t.goal) };
  return { task: best.t };
}

/** Old finished tasks go; open ones always stay. */
export function pruneTasks(tasks: BgTask[], keepFinished = 30): BgTask[] {
  const open = tasks.filter(isOpen);
  const finished = tasks
    .filter((t) => !isOpen(t))
    .sort((a, b) => (b.finishedAt ?? b.updatedAt) - (a.finishedAt ?? a.updatedAt))
    .slice(0, keepFinished);
  return [...open, ...finished].sort((a, b) => b.createdAt - a.createdAt);
}

const STATUS_WORD: Record<BgStatus, string> = {
  queued: 'waiting to start',
  running: 'running',
  paused: 'paused',
  done: 'done',
  failed: 'failed',
  cancelled: 'cancelled',
};

/** A short list for the person / the AI. */
export function describeTasks(tasks: BgTask[], now: number): Array<Record<string, unknown>> {
  const ago = (t: number): string => {
    const m = Math.round((now - t) / 60_000);
    return m < 1
      ? 'just now'
      : m < 60
        ? `${m} min ago`
        : m < 48 * 60
          ? `${Math.round(m / 60)} h ago`
          : `${Math.round(m / 1440)} days ago`;
  };
  return tasks.slice(0, 15).map((t) => ({
    id: t.id,
    goal: t.goal,
    ...(t.specialist && t.specialist !== 'researcher' ? { by: t.specialist } : {}),
    status: STATUS_WORD[t.status],
    ...(t.priority && t.priority !== 'normal' ? { priority: t.priority } : {}),
    started: ago(t.startedAt ?? t.createdAt),
    steps: t.steps,
    cost: `$${t.costUsd.toFixed(2)}`,
    ...(t.after ? { waitsFor: t.afterGoal } : {}),
    ...(t.status === 'queued' && t.retries ? { tryingAgain: true } : {}),
    ...(t.result ? { result: t.result.slice(0, 300) } : {}),
    ...(t.error ? { error: t.error } : {}),
    ...(t.check
      ? {
          checked: t.check.confidence,
          ...(t.check.issues.length ? { worthChecking: t.check.issues } : {}),
        }
      : {}),
  }));
}
