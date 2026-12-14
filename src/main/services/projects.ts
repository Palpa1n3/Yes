/** Keeps Alton's multi-day projects (userData/projects.json; shared/projects.ts) and starts
 *  their runs as background tasks when they're due. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { BgTask } from '@shared/bg-tasks';
import {
  describeProject,
  newProject,
  projectAction,
  recordRun,
  runBrief,
  type Project,
} from '@shared/projects';
import { advanceBig, bigBrief, newBig } from '@shared/big-project';
import type { ProjectSource } from '@shared/project-sources';
import { checkPiece, projectFiles, type ProjectFile } from '@shared/project-files';

export class Projects {
  private list: Project[] = [];

  constructor(
    private readonly d: {
      file?: string;
      /** Start a background task for a run; returns its id. */
      startTask(
        goal: string,
        projectId: string,
        extra?: { specialist: BgTask['specialist']; context: string },
      ): string;
      /** Save a bigger project's finished piece; returns where. */
      deliver?(p: Project, text: string): string | undefined;
      /** Write the plan and step results to the project's folder; returns it. */
      keep?(p: Project, files: ProjectFile[]): string | undefined;
      /** Is that task still going? (After a restart it may not be.) */
      taskOpen(id: string): boolean;
      now?: () => number;
      onFinished?(p: Project): void;
    },
  ) {
    try {
      if (d.file && existsSync(d.file)) {
        const j = JSON.parse(readFileSync(d.file, 'utf8')) as unknown;
        if (Array.isArray(j)) this.list = j as Project[];
      }
    } catch {
      /* fresh */
    }
  }

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }

  private save(): void {
    if (!this.d.file) return;
    try {
      mkdirSync(dirname(this.d.file), { recursive: true });
      writeFileSync(`${this.d.file}.tmp`, JSON.stringify(this.list));
      renameSync(`${this.d.file}.tmp`, this.d.file);
    } catch {
      /* not fatal */
    }
  }

  all(): Project[] {
    return [...this.list];
  }

  start(goal: string, everyHours?: number, days?: number): Project {
    const now = this.now();
    const p = newProject({
      id: `pr-${now.toString(36)}`,
      goal,
      ...(everyHours ? { everyHours } : {}),
      ...(days ? { days } : {}),
      now,
    });
    this.list.unshift(p);
    this.save();
    this.tick();
    return p;
  }

  /** A bigger project: planned, done in steps, reviewed and written up, within a limit. */
  startBig(goal: string, limitUsd?: number, sources?: ProjectSource[]): Project {
    const now = this.now();
    const p: Project = {
      ...newProject({ id: `pr-${now.toString(36)}`, goal, days: 30, now }),
      big: { ...newBig(limitUsd), ...(sources?.length ? { sources } : {}) },
    };
    this.list.unshift(p);
    this.save();
    this.tick();
    return p;
  }

  /** Start every run that's due (called every few minutes and at start-up). */
  tick(): void {
    const now = this.now();
    let changed = false;
    for (const p of this.list) {
      // A run whose task didn't survive a restart: let it go, and try again now.
      if (p.runningTask && !this.d.taskOpen(p.runningTask)) {
        delete p.runningTask;
        changed = true;
      }
      if (p.big) {
        if (p.status !== 'active' || p.runningTask) continue;
        const b = bigBrief(p.goal, p.big);
        p.runningTask = this.d.startTask(b.goal, p.id, b);
        changed = true;
        continue;
      }
      const act = projectAction(p, now);
      if (!act) continue;
      p.runningTask = this.d.startTask(runBrief(p, now, act), p.id);
      if (act === 'final') p.finalAsked = true;
      changed = true;
    }
    if (changed) this.save();
  }

  /** A background task finished: if it was a project's run, record it. */
  taskFinished(task: BgTask): void {
    const p = this.list.find((x) => x.runningTask === task.id);
    if (!p) return;
    if (p.big) {
      this.stepFinished(p, task);
      return;
    }
    const final = !!p.finalAsked;
    const i = this.list.indexOf(p);
    if (task.status !== 'done') {
      // A failed or cancelled run: try again at the next regular time.
      delete p.runningTask;
      if (final) p.finalAsked = false;
      p.nextAt = this.now() + p.everyHours * 3_600_000;
    } else
      this.list[i] = recordRun(p, {
        taskId: task.id,
        summary: task.result ?? '',
        now: this.now(),
        final,
      });
    this.save();
    if (final && task.status === 'done') this.d.onFinished?.(this.list[i] ?? p);
  }

  private keepFiles(p: Project): void {
    if (!p.big) return;
    const folder = this.d.keep?.(p, projectFiles(p.goal, p.big, p.status));
    if (folder) p.big.folder = folder;
  }

  private stepFinished(p: Project, task: BgTask): void {
    const b = p.big;
    if (!b) return;
    delete p.runningTask;
    const spent = b.spentUsd + (task.costUsd || 0);
    if (task.status !== 'done') {
      // Never retried on its own: that could keep spending.
      p.big = { ...b, spentUsd: spent, why: `Stopped: ${task.error ?? 'the step was cancelled'}` };
      if (p.status === 'active') p.status = 'paused';
      this.keepFiles(p);
      this.save();
      return;
    }
    const { big, done } = advanceBig(b, p.goal, task.result ?? '');
    p.big = { ...big, spentUsd: spent };
    p.runs = [
      ...p.runs,
      { at: this.now(), taskId: task.id, summary: (task.result ?? '').slice(0, 300) },
    ].slice(-40);
    if (done !== undefined) {
      const file = this.d.deliver?.(p, done);
      if (file) p.big.file = file;
      if (p.status !== 'cancelled') p.status = 'done';
      p.big.checks = checkPiece(done);
      this.keepFiles(p);
      this.save();
      this.d.onFinished?.(p);
      return;
    }
    if (spent >= b.limitUsd && p.status === 'active') {
      p.status = 'paused';
      p.big.why = 'Spending limit reached. Resume to allow as much again.';
    }
    this.keepFiles(p);
    this.save();
    this.tick();
  }

  private find(which: string): Project | { error: string; projects: string[] } {
    const w = which.trim().toLowerCase();
    const open = this.list.filter((p) => p.status === 'active' || p.status === 'paused');
    const byId = this.list.find((p) => p.id === which.trim());
    if (byId) return byId;
    if (!w && open.length === 1 && open[0]) return open[0];
    const words = w.split(' ').filter((x) => x.length > 2);
    const hit = open.find((p) => words.some((x) => p.goal.toLowerCase().includes(x)));
    return (
      hit ?? {
        error: w ? `No project matches “${which}”.` : 'Which project?',
        projects: open.map((p) => p.goal),
      }
    );
  }

  /** The background_project tool. */
  tool(input: unknown): unknown {
    const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    const action = typeof o.action === 'string' ? o.action : 'list';
    const now = this.now();
    if (action === 'start') {
      const goal = typeof o.goal === 'string' ? o.goal.trim() : '';
      if (!goal) return { error: 'What should the project do?' };
      if (o.kind === 'build') {
        const b = this.startBig(goal, Number(o.limit_usd) || undefined);
        return {
          result: `Started “${b.goal}”: planned, done in steps, reviewed, then written up. It stops if it spends $${b.big?.limitUsd.toFixed(2)}.`,
          project: describeProject(b, this.now()),
        };
      }
      const p = this.start(goal, Number(o.every_hours) || undefined, Number(o.days) || undefined);
      return {
        result: `Started the project “${p.goal}”: a run every ${p.everyHours} hours until ${new Date(p.until).toLocaleDateString()}, the first one now. Each run's findings go in Notes; the last day brings a final summary.`,
        project: describeProject(p, now),
      };
    }
    if (action === 'list')
      return { projects: this.list.slice(0, 10).map((p) => describeProject(p, now)) };
    const p = this.find(typeof o.project === 'string' ? o.project : '');
    if ('error' in p) return p;
    if (action === 'pause') {
      if (p.status !== 'active') return { result: `“${p.goal}” is ${p.status}.` };
      p.status = 'paused';
    } else if (action === 'resume') {
      if (p.status !== 'paused') return { result: `“${p.goal}” isn't paused.` };
      p.status = 'active';
      p.nextAt = Math.min(p.nextAt, now);
      if (p.big) {
        if (p.big.spentUsd >= p.big.limitUsd) p.big.limitUsd = p.big.spentUsd + p.big.allowanceUsd;
        delete p.big.why;
      }
    } else if (action === 'cancel') {
      p.status = 'cancelled';
    } else return { error: 'action must be start, list, pause, resume or cancel.' };
    this.save();
    if (action === 'resume') this.tick();
    return {
      result:
        action === 'pause'
          ? `Paused the project “${p.goal}” (a run already going finishes first).`
          : action === 'resume'
            ? `The project “${p.goal}” carries on.`
            : `Cancelled the project “${p.goal}”.`,
    };
  }
}
