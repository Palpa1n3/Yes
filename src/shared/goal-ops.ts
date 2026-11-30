/** Goals editable on the phone too (EXPANSION-PLAN.md, stage E). Goals live on the PC (Notes);
 *  the phone queues small changes (add a goal, set progress) and sends them with its next sync,
 *  like ticking list items. Until the PC has them, the phone shows its own changes on top of the
 *  PC's list, so nothing seems to "jump back". Pure; tested in tests/goal-ops.test.ts. */

export interface GoalOp {
  title: string;
  op: 'add' | 'progress';
  /** 0–100 (100 = done). */
  progress?: number;
}

export interface PhoneGoal {
  title: string;
  progress: number;
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A checked op, or null (junk from the wire). */
export function cleanGoalOp(raw: unknown): GoalOp | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const title =
    typeof o.title === 'string' ? o.title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  if (!title) return null;
  if (o.op === 'add') return { title, op: 'add' };
  if (o.op === 'progress') {
    const p = Number(o.progress);
    if (!Number.isFinite(p)) return null;
    return { title, op: 'progress', progress: Math.max(0, Math.min(100, Math.round(p))) };
  }
  return null;
}

/** The PC's goals with the phone's not-yet-sent changes on top (done goals drop off). */
export function applyGoalOps(goals: PhoneGoal[], ops: GoalOp[]): PhoneGoal[] {
  let out = goals.map((g) => ({ ...g }));
  for (const o of ops) {
    const g = out.find((x) => same(x.title, o.title));
    if (o.op === 'add' && !g) out.push({ title: o.title, progress: 0 });
    if (o.op === 'progress' && g) g.progress = o.progress ?? g.progress;
  }
  out = out.filter((g) => g.progress < 100);
  return out;
}
