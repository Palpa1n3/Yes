/** Learning from successful workflows (Phase 4, item 6): Alton remembers how it did things.
 *  An Agent Mode task that finished leaves its steps and whether it worked; a background result
 *  that checked out well leaves the sources that gave good answers. A new task like an earlier
 *  one gets that as a hint ("how you did this before, and it worked" or "last time this failed
 *  because…"). Pure; tested in tests/workflows.test.ts. */
import { similarity } from './memory-tidy';

export interface Workflow {
  id: string;
  kind: 'agent' | 'research';
  /** The task, in the person's words. */
  task: string;
  /** What was done (agent steps), shortest useful form. */
  steps: string[];
  outcome: 'worked' | 'failed';
  /** The summary, or why it failed. */
  note: string;
  /** Websites that gave good, checked answers (research). */
  sources?: string[];
  at: number;
  /** Times it was suggested as a hint since. */
  uses: number;
}

/** How alike a new task must be to an old one to be worth mentioning. */
export const SIMILAR = 0.3;
const KEEP = 60;

/** Agent Mode log lines → the steps worth keeping (actions, not chatter). */
export function agentSteps(log: string[]): string[] {
  return log
    .filter((l) => !/^(Task:|Asking to:|Question:|Approved|Denied|Problem|Stopped)/.test(l))
    .map((l) => l.replace(/\s+/g, ' ').trim().slice(0, 140))
    .filter((l, i, a) => l && a.indexOf(l) === i)
    .slice(0, 12);
}

export function fromAgent(o: {
  id: string;
  task: string;
  log: string[];
  success: boolean;
  summary: string;
  at: number;
}): Workflow {
  return {
    id: o.id,
    kind: 'agent',
    task: o.task.slice(0, 300),
    steps: agentSteps(o.log),
    outcome: o.success ? 'worked' : 'failed',
    note: o.summary.slice(0, 300),
    at: o.at,
    uses: 0,
  };
}

/** The websites a write-up's links point to, most-cited first. */
export function sourceSites(text: string, n = 6): string[] {
  const count = new Map<string, number>();
  for (const m of text.matchAll(/https?:\/\/(?:www\.)?([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const host = (m[1] ?? '').toLowerCase();
    count.set(host, (count.get(host) ?? 0) + 1);
  }
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([h]) => h);
}

/** A background result worth learning from (checked out well), or null. */
export function fromResearch(o: {
  id: string;
  goal: string;
  text: string;
  confidence: 'high' | 'medium' | 'low';
  issues: string[];
  at: number;
}): Workflow | null {
  const sites = sourceSites(o.text);
  const good = o.confidence === 'high' || (o.confidence === 'medium' && !o.issues.length);
  if (!good || !sites.length) return null;
  return {
    id: o.id,
    kind: 'research',
    task: o.goal.slice(0, 300),
    steps: [],
    outcome: 'worked',
    note: `Checked out ${o.confidence === 'high' ? 'well' : 'fine'}.`,
    sources: sites,
    at: o.at,
    uses: 0,
  };
}

/** Add a workflow; one for the same task (very alike, same kind) is replaced. */
export function addWorkflow(list: Workflow[], w: Workflow): Workflow[] {
  const same = (x: Workflow): boolean => x.kind === w.kind && similarity(x.task, w.task) >= 0.8;
  const old = list.find(same);
  return [{ ...w, uses: old?.uses ?? 0 }, ...list.filter((x) => !same(x))].slice(0, KEEP);
}

/** Earlier workflows like this task: ones that worked first, then the most alike. */
export function similarWorkflows(
  list: Workflow[],
  task: string,
  kind: Workflow['kind'],
  n = 2,
): Workflow[] {
  return list
    .filter((w) => w.kind === kind)
    .map((w) => ({ w, s: similarity(w.task, task) }))
    .filter((x) => x.s >= SIMILAR)
    .sort(
      (a, b) =>
        Number(b.w.outcome === 'worked') - Number(a.w.outcome === 'worked') ||
        b.s - a.s ||
        b.w.at - a.w.at,
    )
    .slice(0, n)
    .map((x) => x.w);
}

/** The hint lines given to Agent Mode (one per earlier workflow). */
export function agentHints(ws: Workflow[]): string[] {
  return ws.map((w) =>
    w.outcome === 'worked'
      ? `A similar task worked before ("${w.task}"): ${w.steps.join(' → ') || w.note}. Use it as a guide; the screen may differ now.`
      : `A similar task failed before ("${w.task}"): ${w.note.replace(/[.!\s]+$/, '')}. Try a different way this time.`,
  );
}

/** The hint added to a research request. */
export function researchHint(ws: Workflow[]): string {
  const sites = [...new Set(ws.flatMap((w) => w.sources ?? []))].slice(0, 6);
  return sites.length
    ? `\n\nFor similar questions before, these sources gave good, checked answers: ${sites.join(', ')}. Use them where they fit, alongside others.`
    : '';
}
