/** Long-running projects (Phase 4, item 3): a goal Alton keeps working on over several days,
 *  e.g. "watch PS5 prices every day for a week". Each run is an ordinary background task
 *  (shared/bg-tasks.ts: safe, counted in the limit, saved in Notes) told what the earlier runs
 *  found, so it reports what's new. A run missed while the PC was off is caught up once, not
 *  repeated; on the last day a final summary of the whole project is written.
 *  Pure; tested in tests/projects.test.ts. */

import { bigProgress } from './big-project';

export type ProjectStatus = 'active' | 'paused' | 'done' | 'cancelled';

export interface ProjectRun {
  at: number;
  taskId: string;
  /** What that run found (start of it). */
  summary: string;
}

export interface Project {
  id: string;
  goal: string;
  everyHours: number;
  /** When the project ends. */
  until: number;
  createdAt: number;
  nextAt: number;
  status: ProjectStatus;
  runs: ProjectRun[];
  /** The background task running for it now, if any. */
  runningTask?: string;
  /** The final summary has been asked for. */
  finalAsked?: boolean;
  /** A bigger project: one finished piece, in reviewed steps (shared/big-project.ts). */
  big?: import('./big-project').BigState;
}

export const HOUR = 3_600_000;
export const MIN_EVERY_HOURS = 6;
export const MAX_EVERY_HOURS = 168;
export const MAX_DAYS = 30;

/** A new project from the person's request (clamped to sensible limits). */
export function newProject(o: {
  id: string;
  goal: string;
  everyHours?: number;
  days?: number;
  now: number;
}): Project {
  const every = Math.min(
    MAX_EVERY_HOURS,
    Math.max(MIN_EVERY_HOURS, Math.round(o.everyHours ?? 24)),
  );
  const days = Math.min(MAX_DAYS, Math.max(1, Math.round(o.days ?? 7)));
  return {
    id: o.id,
    goal: o.goal.trim().slice(0, 400),
    everyHours: every,
    until: o.now + days * 24 * HOUR,
    createdAt: o.now,
    nextAt: o.now,
    status: 'active',
    runs: [],
  };
}

/** What a project should do now: a regular run, its final summary, or nothing. */
export function projectAction(p: Project, now: number): 'run' | 'final' | null {
  if (p.status !== 'active' || p.runningTask) return null;
  if (now >= p.until) return p.finalAsked ? null : 'final';
  return now >= p.nextAt ? 'run' : null;
}

const day = (p: Project, now: number): { n: number; of: number } => ({
  n: Math.floor((now - p.createdAt) / (24 * HOUR)) + 1,
  of: Math.max(1, Math.round((p.until - p.createdAt) / (24 * HOUR))),
});

/** The background task's instructions for this run, with what earlier runs found. */
export function runBrief(p: Project, now: number, kind: 'run' | 'final'): string {
  const d = day(p, now);
  const earlier = p.runs
    .slice(-5)
    .map(
      (r) =>
        `- ${new Date(r.at).toISOString().slice(0, 10)}: ${r.summary.replace(/\s+/g, ' ').slice(0, 400)}`,
    )
    .join('\n');
  if (kind === 'final')
    return `Final summary of a ${d.of}-day project: ${p.goal}\nWrite the overall findings and what changed over the project, from these results (search again only if something needs checking):\n${earlier || '- (no results were recorded)'}`;
  return `Project day ${Math.min(d.n, d.of)} of ${d.of}: ${p.goal}${
    earlier
      ? `\nWhat earlier runs found:\n${earlier}\nFind what's new or has changed since then, say clearly what changed, and keep it short if nothing did.`
      : ''
  }`;
}

/** After a run's task finishes. */
export function recordRun(
  p: Project,
  o: { taskId: string; summary: string; now: number; final: boolean },
): Project {
  const runs = [
    ...p.runs,
    { at: o.now, taskId: o.taskId, summary: o.summary.slice(0, 1200) },
  ].slice(-40);
  const { runningTask: _done, ...rest } = p;
  void _done;
  if (o.final) return { ...rest, runs, status: 'done', finalAsked: true };
  return { ...rest, runs, nextAt: Math.max(o.now, p.nextAt) + p.everyHours * HOUR };
}

/** A line about each project for the person. */
export function describeProject(p: Project, now: number): Record<string, unknown> {
  const d = day(p, now);
  if (p.big)
    return {
      id: p.id,
      goal: p.goal,
      status: p.status,
      progress: bigProgress(p.big),
      ...(p.big.file ? { file: p.big.file } : {}),
      ...(p.big.folder ? { folder: p.big.folder } : {}),
      ...(p.big.checks?.length ? { worthChecking: p.big.checks } : {}),
    };
  return {
    id: p.id,
    goal: p.goal,
    status: p.status,
    every: p.everyHours % 24 === 0 ? `${p.everyHours / 24} day(s)` : `${p.everyHours} hours`,
    day: `${Math.min(d.n, d.of)} of ${d.of}`,
    runs: p.runs.length,
    ...(p.status === 'active' && !p.runningTask
      ? { nextRun: new Date(Math.max(p.nextAt, now)).toLocaleString() }
      : {}),
    ...(p.runs.at(-1) ? { latest: p.runs.at(-1)?.summary.slice(0, 300) } : {}),
  };
}
