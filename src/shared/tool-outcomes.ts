/** How Alton's tools have been going: uses and failures of each, kept on this PC, so "which of
 *  your tools keep failing?" has an answer. Pure; tests/toolOutcomes.test.ts. */

export interface ToolRecord {
  used: number;
  failed: number;
  lastError?: string;
  lastFailedAt?: number;
}

export type Outcomes = Record<string, ToolRecord>;

export function addOutcome(
  all: Outcomes,
  tool: string,
  ok: boolean,
  error: string,
  now: number,
): Outcomes {
  const was = (Object.hasOwn(all, tool) ? all[tool] : undefined) ?? { used: 0, failed: 0 };
  const next: ToolRecord = { ...was, used: was.used + 1 };
  if (!ok) {
    next.failed = was.failed + 1;
    next.lastError = error.slice(0, 160);
    next.lastFailedAt = now;
  }
  return { ...all, [tool]: next };
}

/** Tools worth looking at: used at least 3 times and failing a third of the time or more. */
export function oftenFailing(all: Outcomes): Array<ToolRecord & { tool: string }> {
  return Object.entries(all)
    .filter(([, r]) => r.used >= 3 && r.failed * 3 >= r.used)
    .map(([tool, r]) => ({ tool, ...r }))
    .sort((a, b) => b.failed - a.failed)
    .slice(0, 10);
}
