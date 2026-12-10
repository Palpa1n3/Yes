/** "Right now": what Alton is doing, why, and what it's waiting on you for, in plain words,
 *  put together from the parts that already know. Pure; tested in tests/status.test.ts. */
import type { AgentStatus } from './agent';
import type { BgTask } from './bg-tasks';
import type { DownloadStatus } from './gaming';
import type { Project } from './projects';

export interface NowLine {
  /** waiting: needs you. doing: happening now. later: planned or held back. */
  kind: 'waiting' | 'doing' | 'later';
  what: string;
  why: string;
}

export interface NowInput {
  approvals: Array<{ title: string }>;
  agent?: Pick<AgentStatus, 'state' | 'task' | 'last' | 'question'>;
  tasks: BgTask[];
  projects: Project[];
  download?: Pick<DownloadStatus, 'active' | 'then'>;
  /** This month's spending as % of the limit (0 = no limit). */
  budgetPct: number;
  now: number;
}

const short = (s: string, n = 90): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function nowLines(i: NowInput): NowLine[] {
  const out: NowLine[] = [];
  const add = (kind: NowLine['kind'], what: string, why: string): void => {
    out.push({ kind, what: short(what, 140), why: short(why, 140) });
  };
  for (const a of i.approvals) add('waiting', a.title, 'Needs your OK before it happens.');
  const g = i.agent;
  if (g && ['running', 'paused', 'waiting'].includes(g.state)) {
    const why = `Agent Mode task: ${short(g.task)}`;
    if (g.state === 'waiting') add('waiting', g.question?.text ?? 'A question for you', why);
    else if (g.state === 'paused') add('later', 'Agent Mode is paused', why);
    else add('doing', g.last || 'Using your PC', why);
  }
  for (const t of i.tasks) {
    const project = t.projectId ? i.projects.find((p) => p.id === t.projectId) : undefined;
    const why = project ? `Part of the project: ${short(project.goal)}` : 'You asked for it.';
    if (t.status === 'running') add('doing', `Working on: ${t.goal}`, why);
    else if (t.status === 'queued')
      add(
        'later',
        `Waiting its turn: ${t.goal}`,
        i.budgetPct >= 80 ? `${i.budgetPct}% of your spending limit is used.` : why,
      );
    else if (t.status === 'paused') add('later', `Paused: ${t.goal}`, why);
  }
  for (const p of i.projects)
    if (p.status === 'active' && !p.runningTask && p.nextAt > i.now) {
      const hours = Math.max(1, Math.round((p.nextAt - i.now) / 3_600_000));
      add('later', `Next check in about ${hours} h: ${p.goal}`, 'An ongoing project.');
    }
  if (i.download?.active)
    add(
      'doing',
      'Download mode: giving Steam the connection',
      i.download.then === 'none'
        ? 'You turned it on.'
        : `The PC will ${i.download.then === 'sleep' ? 'sleep' : 'shut down'} when Steam finishes.`,
    );
  const order = { waiting: 0, doing: 1, later: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]).slice(0, 12);
}
