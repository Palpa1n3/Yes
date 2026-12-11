/** A plan Alton makes from a chat request: a few background tasks, some waiting for earlier ones
 *  (shared/bg-tasks.ts). Steps with nothing to wait for run side by side. Pure; tests/plan.test.ts. */

export const MAX_PLAN_STEPS = 5;

export interface PlanStep {
  topic: string;
  specialist?: string;
  /** Number (from 1) of an earlier step whose findings this one needs. */
  after?: number;
}

export function readPlan(raw: unknown): { steps: PlanStep[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length < 2)
    return { error: 'A plan needs at least two steps; for one job use start_background_research.' };
  if (raw.length > MAX_PLAN_STEPS)
    return { error: `A plan can have at most ${MAX_PLAN_STEPS} steps.` };
  const steps: PlanStep[] = [];
  for (const [i, r] of raw.entries()) {
    const o = r && typeof r === 'object' ? (r as Record<string, unknown>) : {};
    const topic = typeof o.topic === 'string' ? o.topic.trim().slice(0, 300) : '';
    if (!topic) return { error: `Step ${i + 1} has no "topic".` };
    const after = o.after === undefined || o.after === null ? undefined : Number(o.after);
    if (after !== undefined && (!Number.isInteger(after) || after < 1 || after > i))
      return { error: `Step ${i + 1} can only wait for an earlier step (1 to ${i}).` };
    steps.push({
      topic,
      ...(typeof o.specialist === 'string' ? { specialist: o.specialist } : {}),
      ...(after !== undefined ? { after } : {}),
    });
  }
  return { steps };
}
