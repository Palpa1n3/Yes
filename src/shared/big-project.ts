/** A bigger project: one finished piece of work, split into steps done by specialists, checked
 *  by a reviewer who can send steps back once, then written up. Every step is an ordinary
 *  background task, so it only reads and writes. Pure; tested in tests/main/big-project.test.ts. */
import { sourcesBlock, type ProjectSource } from './project-sources';
import { SPECIALISTS, type SpecialistId } from './specialists';

export const MAX_BIG_STEPS = 5;
export const DEFAULT_LIMIT_USD = 0.5;

export interface BigStep {
  goal: string;
  specialist: SpecialistId;
  result?: string;
  /** Why the reviewer sent it back. */
  note?: string;
}

export interface BigState {
  stage: 'plan' | 'work' | 'review' | 'write';
  steps: BigStep[];
  at: number;
  redone: boolean;
  /** No new step starts once this much is spent. */
  limitUsd: number;
  /** What each "carry on" after reaching the limit adds. */
  allowanceUsd: number;
  spentUsd: number;
  /** Why it stopped, if it did. */
  why?: string;
  /** Where the finished piece was saved. */
  file?: string;
  /** Text files you attached, for the steps to work from. */
  sources?: ProjectSource[];
  /** The project's own folder. */
  folder?: string;
  /** What to look at again in the finished piece. */
  checks?: string[];
}

export function newBig(limitUsd?: number): BigState {
  const limit = Math.min(5, Math.max(0.05, limitUsd || DEFAULT_LIMIT_USD));
  return {
    stage: 'plan',
    steps: [],
    at: 0,
    redone: false,
    limitUsd: limit,
    allowanceUsd: limit,
    spentUsd: 0,
  };
}

export function parsePlan(text: string): BigStep[] {
  const out: BigStep[] = [];
  for (const m of text.matchAll(/^\W*STEP\s*\|\s*(\w+)\s*\|\s*(.+)$/gim)) {
    const id = (m[1] ?? '').toLowerCase();
    const goal = (m[2] ?? '').trim().slice(0, 400);
    if (goal)
      out.push({
        goal,
        specialist: Object.hasOwn(SPECIALISTS, id) ? (id as SpecialistId) : 'researcher',
      });
  }
  return out.slice(0, MAX_BIG_STEPS);
}

/** The reviewer's "REDO 2: reason" lines (step numbers start at 1). */
export function parseReview(text: string, steps: number): Array<{ i: number; why: string }> {
  return [...text.matchAll(/^\W*REDO\s+(\d+)\s*[:|-]\s*(.+)$/gim)]
    .map((m) => ({ i: Number(m[1]) - 1, why: (m[2] ?? '').trim().slice(0, 400) }))
    .filter((r) => r.i >= 0 && r.i < steps);
}

const results = (b: BigState, each: number): string =>
  b.steps
    .map((s, i) => (s.result ? `\n\n### Step ${i + 1}: ${s.goal}\n${s.result.slice(0, each)}` : ''))
    .join('');

/** The next background task: its title, who does it, and its instructions. */
export function bigBrief(
  goal: string,
  b: BigState,
): { goal: string; specialist: SpecialistId; context: string } {
  const whole = `This is part of a bigger project: ${goal}${sourcesBlock(b.sources)}`;
  if (b.stage === 'plan')
    return {
      goal: `Plan the work: ${goal}`,
      specialist: 'writer',
      context: `${whole}\nDo not do the work or write a draft. Split it into 2 to ${MAX_BIG_STEPS} steps that can be done by searching the web and writing. Reply with only one line per step, exactly: STEP | specialist | what to do\nSpecialist is one of: ${Object.keys(SPECIALISTS).join(', ')}.`,
    };
  if (b.stage === 'review')
    return {
      goal: `Review the work: ${goal}`,
      specialist: 'checker',
      context: `${whole}\nCheck the steps below against the project: wrong or unsupported claims, gaps, contradictions. For each step that must be done again, write a line exactly: REDO <step number>: <what is wrong>\nIf they are all good enough, write only APPROVED. No verdict line is needed.${results(b, 4000)}`,
    };
  if (b.stage === 'write')
    return {
      goal: `Write up: ${goal}`,
      specialist: 'writer',
      context: `${whole}\nWrite the finished piece from the work below, in full, as a clear document with headings. Keep the sources. Add nothing the work does not support, and say what is still uncertain.${results(b, b.sources ? 4800 : 6000)}`,
    };
  const step = b.steps[b.at] as BigStep;
  return {
    goal: step.goal,
    specialist: step.specialist,
    context: `${whole}\nDo only your step.${step.note ? `\nA reviewer sent your last attempt back: ${step.note}` : ''}${results(b, 3000)}`,
  };
}

/** After a step's task succeeds. `done` is the finished piece. */
export function advanceBig(
  b: BigState,
  goal: string,
  result: string,
): { big: BigState; done?: string } {
  const steps = b.steps.map((s) => ({ ...s }));
  const next = (redone: boolean): BigState => {
    const at = steps.findIndex((s) => !s.result);
    return at >= 0
      ? { ...b, steps, redone, stage: 'work', at }
      : { ...b, steps, redone, stage: redone ? 'write' : 'review' };
  };
  if (b.stage === 'plan') {
    const planned = parsePlan(result);
    steps.push(...(planned.length ? planned : [{ goal, specialist: 'researcher' as const }]));
    return { big: next(false) };
  }
  if (b.stage === 'work') {
    const s = steps[b.at];
    if (s) {
      s.result = result.slice(0, 8000);
      delete s.note;
    }
    return { big: next(b.redone) };
  }
  if (b.stage === 'review') {
    const back = parseReview(result, steps.length);
    if (!back.length) return { big: { ...b, steps, stage: 'write' } };
    for (const r of back) {
      const s = steps[r.i] as BigStep;
      s.note = r.why;
      delete s.result;
    }
    // Sent back once only: after the redo it goes to the write-up.
    return { big: next(true) };
  }
  return { big: { ...b, steps }, done: result };
}

export function bigProgress(b: BigState): string {
  const where =
    b.stage === 'plan'
      ? 'Planning'
      : b.stage === 'review'
        ? 'Being reviewed'
        : b.stage === 'write'
          ? 'Writing it up'
          : `Step ${b.at + 1} of ${b.steps.length}${b.redone ? ' (redoing)' : ''}`;
  return `${where} · $${b.spentUsd.toFixed(2)} of $${b.limitUsd.toFixed(2)} spent${b.why ? ` · ${b.why}` : ''}`;
}
