/** Routines as files you can pass on. A file is someone else's instructions until you've
 *  read it: every step is shown before anything is added, and nothing in it runs by itself
 *  (no start-up run, no schedule, and it never replaces one of yours). */
import {
  MAX_STEPS,
  describeStep,
  sanitizeRoutine,
  sanitizeStep,
  stepProblem,
  type Routine,
  type StepKind,
} from './routines';

const KIND = 'alton-routine';
export const PACKAGE_MAX_BYTES = 64_000;

/** The file's contents: the name, icon, phrases and steps, and nothing about when it runs. */
export function packRoutine(r: Routine): string {
  const { name, icon, phrases, steps } = r;
  return JSON.stringify(
    { kind: KIND, version: 1, routine: { name, icon, phrases, steps } },
    null,
    2,
  );
}

export interface SharedStep {
  /** The step in full, as it would run. */
  text: string;
  /** Worth a second look before adding. */
  caution?: string;
}

export interface RoutinePreview {
  /** What would be added. */
  routine: Routine;
  steps: SharedStep[];
  /** What was changed or left out on the way in. */
  notes: string[];
}

const CAUTION: Partial<Record<StepKind, string>> = {
  launch_app: 'Opens a program',
  close_app: 'Closes a program',
  open_url: 'Opens a web page: check the address',
  search_web: 'Opens your browser',
  lock_screen: 'Locks your PC',
  say: 'Alton says these words as its own',
};

/** Words too ordinary to start a routine someone else wrote. */
const ORDINARY = new Set([
  'yes',
  'okay',
  'sure',
  'stop',
  'cancel',
  'thanks',
  'thank you',
  'hello',
  'help',
  'please',
  'go on',
  'carry on',
]);

/** Drops invisible and direction-flipping characters, so what you read is what runs. */
function visible(v: unknown): unknown {
  if (typeof v === 'string')
    return v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/ {2,}/g, ' ');
  if (Array.isArray(v)) return v.map(visible);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visible(x)]));
  return v;
}

const plain = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const tooOrdinary = (s: string): boolean => plain(s).length < 4 || ORDINARY.has(plain(s));

/** Read a shared file. Throws with a plain reason when it can't be used as it is. */
export function readPackage(text: string, existing: readonly Routine[]): RoutinePreview {
  if (text.length > PACKAGE_MAX_BYTES) throw new Error('That file is too big to be a routine.');
  let data: { kind?: unknown; version?: unknown; routine?: unknown };
  try {
    data = (JSON.parse(text.replace(/^\uFEFF/, '')) ?? {}) as typeof data;
  } catch {
    throw new Error('That file isn’t a routine.');
  }
  if (data.kind !== KIND || !data.routine || typeof data.routine !== 'object')
    throw new Error('That file isn’t a routine.');
  if (data.version !== 1) throw new Error('That routine needs a newer version of Alton.');
  const raw = visible(data.routine) as Record<string, unknown>;
  const rawSteps = Array.isArray(raw['steps']) ? raw['steps'] : [];
  if (!rawSteps.length) throw new Error('That routine has no steps.');
  if (rawSteps.length > MAX_STEPS)
    throw new Error(`That routine has more than ${MAX_STEPS} steps.`);
  if (rawSteps.some((s) => !sanitizeStep(s)))
    throw new Error('That routine has a step this version of Alton can’t read.');
  const { name, icon, phrases, steps } = raw;
  const routine = sanitizeRoutine({ name, icon, phrases, steps });
  if (!routine) throw new Error('That routine has no name.');

  const notes: string[] = [];
  const taken = new Set(existing.flatMap((r) => [r.name, ...r.phrases]).map(plain));
  const original = routine.name;
  if (tooOrdinary(routine.name)) routine.name = `${routine.name.slice(0, 31)} (shared)`;
  const base = routine.name.slice(0, 35);
  for (let n = 2; taken.has(plain(routine.name)); n++) routine.name = `${base} (${n})`;
  if (routine.name !== original) notes.push(`Renamed to “${routine.name}”.`);
  taken.add(plain(routine.name));
  routine.phrases = routine.phrases.filter((p) => {
    const why = tooOrdinary(p)
      ? 'is too ordinary a thing to say'
      : taken.has(plain(p))
        ? 'is already used'
        : '';
    if (why) notes.push(`Left out the phrase “${p}”: it ${why}.`);
    return !why;
  });

  return {
    routine,
    steps: routine.steps.map((s) => {
      const problem = stepProblem(s);
      const caution = problem ? `Won’t run: ${problem}` : CAUTION[s.kind];
      return { text: describeStep(s), ...(caution ? { caution } : {}) };
    }),
    notes,
  };
}
