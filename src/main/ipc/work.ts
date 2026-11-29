/** The Alton's work screen's channels (EXPANSION-PLAN.md, Stage D1). Everything goes through
 *  the same background-task and project services, and their own commands, as the chat tools,
 *  so limits, budget hold-back and recovery behave identically. */
import { MAX_RUNNING } from '@shared/bg-tasks';
import { IPC } from '@shared/ipc';
import { SPECIALISTS, type SpecialistId } from '@shared/specialists';
import { workResult, type WorkResult, type WorkState } from '@shared/work';
import type { MainContext } from '../context';
import { handle } from './handle';

export function registerWorkIpc(ctx: MainContext): void {
  const notReady: WorkResult = {
    ok: false,
    message: 'Alton’s work isn’t ready yet. Try again in a moment.',
  };

  handle(IPC.work.state, (): WorkState => {
    const b = ctx.settings.get().monthlyBudget;
    return {
      tasks: ctx.work?.tasks.list() ?? [],
      projects: ctx.work?.projects.all() ?? [],
      maxRunning: MAX_RUNNING,
      budgetPct: b > 0 ? Math.round((ctx.usage.summary().month / b) * 100) : 0,
    };
  });

  handle(IPC.work.add, (goal, specialist): WorkResult => {
    if (!ctx.work) return notReady;
    const g = String(goal ?? '').trim();
    if (g.length < 3) return { ok: false, message: 'Say what you’d like Alton to work on.' };
    const sp = specialist && specialist in SPECIALISTS ? (specialist as SpecialistId) : undefined;
    const t = ctx.work.tasks.add(g, 'research', undefined, sp);
    ctx.audit.add('action', `Background work requested from the PC: ${t.goal}`);
    return { ok: true, message: `On it: “${t.goal}”. The result goes in Notes when it’s done.` };
  });

  handle(IPC.work.task, (id, action, value): WorkResult => {
    if (!ctx.work) return notReady;
    const r = workResult(
      ctx.work.tasks.tool({
        action,
        task: String(id),
        ...(action === 'edit' ? { goal: String(value ?? '') } : {}),
        ...(action === 'prioritise' ? { priority: String(value ?? '') } : {}),
      }),
    );
    if (r.ok) ctx.audit.add('action', `Background task ${action}: ${r.message}`);
    return r;
  });

  handle(IPC.work.project, (id, action): WorkResult => {
    if (!ctx.work) return notReady;
    const r = workResult(ctx.work.projects.tool({ action, project: String(id) }));
    if (r.ok) ctx.audit.add('action', `Project ${action}: ${r.message}`);
    return r;
  });

  handle(IPC.work.startProject, (goal, everyHours, days): WorkResult => {
    if (!ctx.work) return notReady;
    const r = workResult(
      ctx.work.projects.tool({
        action: 'start',
        goal: String(goal ?? ''),
        every_hours: Number(everyHours) || undefined,
        days: Number(days) || undefined,
      }),
    );
    if (r.ok) ctx.audit.add('action', `Project started from the PC: ${String(goal)}`);
    return r;
  });
}
