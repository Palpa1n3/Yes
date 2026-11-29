/** "Alton's work" (EXPANSION-PLAN.md, Stage D1): what the PC screen shows of Alton's own
 *  background work: research tasks (shared/bg-tasks.ts) and multi-day projects
 *  (shared/projects.ts). The same services back the chat tools, so both always agree.
 *  Pure; tested in tests/work.test.ts. */
import type { BgStatus, BgTask } from './bg-tasks';
import type { Project } from './projects';

export interface WorkState {
  tasks: BgTask[];
  projects: Project[];
  /** At most this many tasks run at once. */
  maxRunning: number;
  /** This month's Claude spending as % of the limit (0 = no limit); near it, low-priority work waits. */
  budgetPct: number;
}

export type WorkFilter = 'active' | 'queued' | 'done' | 'all';

export interface WorkResult {
  ok: boolean;
  message: string;
}

export type TaskAction = 'pause' | 'resume' | 'cancel' | 'prioritise' | 'edit';
export type ProjectAction = 'pause' | 'resume' | 'cancel';

const ACTIVE: BgStatus[] = ['running', 'paused'];
const FINISHED: BgStatus[] = ['done', 'failed', 'cancelled'];

/** The tasks a filter shows, newest activity first. */
export function filterTasks(tasks: BgTask[], f: WorkFilter): BgTask[] {
  const keep =
    f === 'active'
      ? (t: BgTask) => ACTIVE.includes(t.status)
      : f === 'queued'
        ? (t: BgTask) => t.status === 'queued'
        : f === 'done'
          ? (t: BgTask) => FINISHED.includes(t.status)
          : () => true;
  return tasks.filter(keep).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Counts for the screen's filters, Home and the phone. */
export function workSummary(s: Pick<WorkState, 'tasks' | 'projects'>): {
  running: number;
  paused: number;
  queued: number;
  done: number;
  failed: number;
  activeProjects: number;
} {
  const n = (st: BgStatus): number => s.tasks.filter((t) => t.status === st).length;
  return {
    running: n('running'),
    paused: n('paused'),
    queued: n('queued'),
    done: n('done'),
    failed: n('failed'),
    activeProjects: s.projects.filter((p) => p.status === 'active').length,
  };
}

/** What a task's status means, in plain words. */
export const STATUS_WORDS: Record<BgStatus, string> = {
  queued: 'Waiting to start',
  running: 'Working on it',
  paused: 'Paused',
  done: 'Done',
  failed: 'Didn’t work',
  cancelled: 'Cancelled',
};

/** Which actions make sense for a task now. */
export function taskActions(t: BgTask): TaskAction[] {
  if (t.status === 'running') return ['pause', 'cancel', 'prioritise'];
  if (t.status === 'paused') return ['resume', 'cancel', 'prioritise'];
  if (t.status === 'queued') return ['edit', 'prioritise', 'cancel'];
  return [];
}

export function projectActions(p: Project): ProjectAction[] {
  if (p.status === 'active') return ['pause', 'cancel'];
  if (p.status === 'paused') return ['resume', 'cancel'];
  return [];
}

/** "3 min", "2 h 5 min", "1 day 3 h". */
export function duration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'}${h % 24 ? ` ${h % 24} h` : ''}`;
}

/** A tool result ({ result } or { error }) → ok / message. */
export function workResult(r: unknown): WorkResult {
  const o = r && typeof r === 'object' ? (r as Record<string, unknown>) : {};
  if (typeof o.error === 'string') return { ok: false, message: o.error };
  return { ok: true, message: typeof o.result === 'string' ? o.result : 'Done.' };
}
