/** The Alton's work screen's channels (EXPANSION-PLAN.md, Stage D1), also used by the phone
 *  (remote-api.ts). Everything goes through the same background-task and project services,
 *  and their own commands, as the chat tools, so limits, budget hold-back and recovery behave
 *  identically. */
import { app, dialog, shell } from 'electron';
import { readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { MAX_RUNNING } from '@shared/bg-tasks';
import { IPC } from '@shared/ipc';
import { SPECIALISTS, type SpecialistId } from '@shared/specialists';
import {
  SOURCE_TYPES,
  takeSources,
  type PickedSource,
  type ProjectSource,
} from '@shared/project-sources';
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
        // What you attached to a project stays here: the screens only need the names.
        tasks: tasks.map((t) => {
          const shown = { ...t };
          delete shown.context;
          return shown;
        }),
        projects: projects.map((p) =>
          p.big?.sources
            ? {
                ...p,
                big: { ...p.big, sources: p.big.sources.map((s) => ({ ...s, text: '' })) },
              }
            : p,
        ),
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
      if (action === 'retry') {
        const t = ctx.work.tasks.get(String(id));
        const done = t ? ctx.work.tasks.retry(t) : { ok: false, message: 'That task has gone.' };
        if (done.ok)
          ctx.audit.add('action', `Background task tried again (${from}): ${done.message}`);
        return done;
      }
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

  // Files chosen for the next bigger project. The screen holds only their names.
  let chosen: { id: string; sources: ProjectSource[] } | undefined;
  handle(IPC.work.pickFiles, async () => {
    const win = ctx.getWindow();
    const opts = {
      title: 'Choose up to three text files for the project',
      filters: [{ name: 'Text files', extensions: SOURCE_TYPES }],
      properties: ['openFile' as const, 'multiSelections' as const],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || !res.filePaths.length) return null;
    const unread: string[] = [];
    const files = res.filePaths.slice(0, 10).flatMap((path): ProjectSource[] => {
      try {
        if (statSync(path).size > 2_000_000) throw new Error('too big');
        return [{ name: basename(path), text: readFileSync(path, 'utf8') }];
      } catch {
        unread.push(basename(path));
        return [];
      }
    });
    const { sources, picked, left } = takeSources(files);
    chosen = { id: `f-${Date.now().toString(36)}`, sources };
    const result: { id: string; files: PickedSource[]; left: string[] } = {
      id: chosen.id,
      files: picked,
      left: [...unread, ...left],
    };
    return result;
  });

  handle(IPC.work.startProject, (goal, everyHours, days, build, filesId): WorkResult => {
    if (!ctx.work) return notReady;
    if (build && filesId) {
      const g = String(goal ?? '').trim();
      if (!g) return { ok: false, message: 'Say what the project should do.' };
      if (chosen?.id !== filesId)
        return { ok: false, message: 'Choose the files again, then start the project.' };
      ctx.work.projects.startBig(g, undefined, chosen.sources);
      ctx.audit.add(
        'action',
        `Project started from the PC with ${chosen.sources.length} of your files: ${g}`,
      );
      chosen = undefined;
      return { ok: true, message: `Started “${g}” with your files.` };
    }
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
