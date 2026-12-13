/** The Alton's work screen's channels (EXPANSION-PLAN.md, Stage D1), also used by the phone
 *  (remote-api.ts). Everything goes through the same background-task and project services,
 *  and their own commands, as the chat tools, so limits, budget hold-back and recovery behave
 *  identically. */
import { app, shell } from 'electron';
import { join } from 'node:path';
import { MAX_RUNNING } from '@shared/bg-tasks';
import { IPC } from '@shared/ipc';
import { SPECIALISTS, type SpecialistId } from '@shared/specialists';
import { nowLines } from '@shared/status';
import { workResult, type WorkResult, type WorkState } from '@shared/work';
import type { MainContext } from '../context';
import { insideProjects } from '../services/project-folder';
import { handle } from './handle';

const notReady: WorkResult = {
  ok: false,
  message: 'Alton’s work isn’t ready yet. Try again in a moment.',
};

/** The work commands, for the PC screen and the phone. `from` names where it was asked. */
export function workCommands(ctx: MainContext, from: 'PC' | 'phone') {
  return {
    state(): WorkState {
      const b = ctx.settings.get().monthlyBudget;
      const tasks = ctx.work?.tasks.list() ?? [];
      const projects = ctx.work?.projects.all() ?? [];
      const budgetPct = b > 0 ? Math.round((ctx.usage.summary().month / b) * 100) : 0;
      return {
        tasks,
        projects,
        maxRunning: MAX_RUNNING,
        budgetPct,
        now: nowLines({
          approvals: ctx.pendingApprovals?.() ?? [],
          agent: ctx.agentStatus?.(),
          download: ctx.power?.download?.get(),
          tasks,
          projects,
          budgetPct,
          now: Date.now(),
        }),
      };
    },
    add(goal: unknown, specialist?: unknown): WorkResult {
      if (!ctx.work) return notReady;
      const g = String(goal ?? '')
        .trim()
        .slice(0, 2000);
      if (g.length < 3) return { ok: false, message: 'Say what you’d like Alton to work on.' };
      const sp =
        typeof specialist === 'string' && specialist in SPECIALISTS
          ? (specialist as SpecialistId)
          : undefined;
      const t = ctx.work.tasks.add(g, 'research', undefined, sp);
      ctx.audit.add('action', `Background work requested from the ${from}: ${t.goal}`);
      return { ok: true, message: `On it: “${t.goal}”. The result goes in Notes when it’s done.` };
    },
    task(id: unknown, action: unknown, value?: unknown): WorkResult {
      if (!ctx.work) return notReady;
      const r = workResult(
        ctx.work.tasks.tool({
          action,
          task: String(id),
          ...(action === 'edit' ? { goal: String(value ?? '') } : {}),
          ...(action === 'prioritise' ? { priority: String(value ?? '') } : {}),
        }),
      );
      if (r.ok)
        ctx.audit.add('action', `Background task ${String(action)} (${from}): ${r.message}`);
      return r;
    },
    project(id: unknown, action: unknown): WorkResult {
      if (!ctx.work) return notReady;
      const r = workResult(ctx.work.projects.tool({ action, project: String(id) }));
      if (r.ok) ctx.audit.add('action', `Project ${String(action)} (${from}): ${r.message}`);
      return r;
    },
  };
}

export function registerWorkIpc(ctx: MainContext): void {
  const w = workCommands(ctx, 'PC');
  handle(IPC.work.state, (): WorkState => w.state());
  handle(IPC.work.add, (goal, specialist): WorkResult => w.add(goal, specialist));
  handle(IPC.work.task, (id, action, value): WorkResult => w.task(id, action, value));
  handle(IPC.work.project, (id, action): WorkResult => w.project(id, action));

  // Opens a project's own folder, and nothing else.
  handle(IPC.work.openFolder, async (id): Promise<WorkResult> => {
    const folder = ctx.work?.projects.all().find((p) => p.id === String(id))?.big?.folder;
    const base = join(app.getPath('documents'), 'Alton projects');
    if (!folder || !insideProjects(base, folder))
      return { ok: false, message: 'That project has no folder.' };
    const error = await shell.openPath(folder);
    return error
      ? { ok: false, message: 'The folder couldn’t be opened. Was it moved or deleted?' }
      : { ok: true, message: 'Folder opened.' };
  });

  handle(IPC.work.startProject, (goal, everyHours, days, build): WorkResult => {
    if (!ctx.work) return notReady;
    const r = workResult(
      ctx.work.projects.tool({
        action: 'start',
        ...(build ? { kind: 'build' } : {}),
        goal: String(goal ?? ''),
        every_hours: Number(everyHours) || undefined,
        days: Number(days) || undefined,
      }),
    );
    if (r.ok) ctx.audit.add('action', `Project started from the PC: ${String(goal)}`);
    return r;
  });
}
