/** What each app normally uses on this PC, learnt from samples, so Alton can say when one is
 *  well past its own normal (rather than past a fixed number). Pure; tested in
 *  tests/usual-use.test.ts. */
import type { TaskInfo } from './tasks';

export interface Usual {
  n: number;
  cpu: number;
  mem: number;
  /** Samples in a row that were far above normal. */
  high: number;
}

export type Baseline = Record<string, Usual>;

export interface Unusual {
  name: string;
  what: string;
}

/** Samples of an app before Alton trusts its idea of normal (5 hours at one per 10 min). */
export const LEARN_SAMPLES = 30;
const GB = 1024 ** 3;

const gb = (b: number): string => `${(b / GB).toFixed(1)} GB`;

export function learnUse(
  base: Baseline,
  tasks: TaskInfo[],
): { base: Baseline; unusual: Unusual[] } {
  const next: Baseline = { ...base };
  const unusual: Unusual[] = [];
  for (const t of tasks) {
    if (t.kind !== 'app' && t.kind !== 'background') continue;
    const u = next[t.name] ?? { n: 0, cpu: t.cpu, mem: t.mem, high: 0 };
    const known = u.n >= LEARN_SAMPLES;
    const cpu = known && t.cpu > Math.max(25, u.cpu * 3);
    const mem = known && t.mem > Math.max(2 * GB, u.mem * 2.5);
    const high = cpu || mem ? u.high + 1 : 0;
    // Twice in a row, so a short burst is not reported.
    if (high >= 2)
      unusual.push({
        name: t.label,
        what: cpu
          ? `using ${Math.round(t.cpu)}% of the processor; it usually uses about ${Math.round(u.cpu)}%`
          : `using ${gb(t.mem)} of memory; it usually uses about ${gb(u.mem)}`,
      });
    // A running average; spikes barely move it.
    const weight = high ? 0.002 : 1 / Math.min(u.n + 1, 200);
    next[t.name] = {
      n: u.n + 1,
      cpu: u.cpu + (t.cpu - u.cpu) * weight,
      mem: u.mem + (t.mem - u.mem) * weight,
      high,
    };
  }
  // Keep the file small: the best-known apps.
  const kept = Object.entries(next)
    .sort(([, a], [, b]) => b.n - a.n)
    .slice(0, 300);
  return { base: Object.fromEntries(kept), unusual };
}

/** Advice from real use: apps that start with Windows and usually take a lot of memory. */
export function startupAdvice(base: Baseline, optional: string[]): string[] {
  const out: string[] = [];
  for (const [name, u] of Object.entries(base)) {
    if (u.n < LEARN_SAMPLES || u.mem < GB / 2) continue;
    const hit = optional.find((o) => o.toLowerCase().includes(name.toLowerCase()));
    if (hit)
      out.push(
        `${hit} starts with Windows and usually takes about ${gb(u.mem)} of memory; switch it off at start-up if you don't need it straight away.`,
      );
  }
  return out.slice(0, 5);
}
