/** Checking a routine without running it: does each step have what it needs, and can the apps
 *  and websites in it be opened? Nothing is opened, closed or changed. Tests in
 *  tests/routineCheck.test.tsx. */
import { describeStep, stepProblem, type Routine } from './routines';

export interface RoutineCheck {
  steps: Array<{ text: string; problem?: string }>;
  /** How many steps have something wrong. */
  problems: number;
}

export async function checkRoutine(
  routine: Routine,
  /** Why an app can't be opened, or null. */
  appProblem: (name: string) => Promise<string | null>,
  isWebAddress: (target: string) => boolean,
): Promise<RoutineCheck> {
  const steps: RoutineCheck['steps'] = [];
  for (const s of routine.steps) {
    const target = s.target?.trim() ?? '';
    let problem = stepProblem(s);
    if (!problem && s.kind === 'launch_app') problem = await appProblem(target);
    if (!problem && s.kind === 'open_url' && !isWebAddress(target))
      problem = `“${target}” isn’t a web address.`;
    steps.push({ text: describeStep(s), ...(problem ? { problem } : {}) });
  }
  return { steps, problems: steps.filter((s) => s.problem).length };
}
