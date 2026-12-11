/** Things you've promised ("I'll send Sam the invoice by Friday"): kept with who it's for and
 *  when it's due, so Alton can say what's overdue or due soon and mention it once. Pure; tests in
 *  tests/commitments.test.ts. */

export interface Commitment {
  id: string;
  what: string;
  who?: string;
  /** Deadline (end of that day when only a date was given). */
  due?: number;
  createdAt: number;
  doneAt?: number;
  /** When Alton last mentioned it. */
  remindedAt?: number;
}

export const DAY = 86_400_000;
export const MAX_OPEN = 100;

/** A deadline from "2026-12-18" (end of that day, local time) or a full date and time. */
export function parseDue(text: unknown): number | undefined {
  if (typeof text !== 'string' || !text.trim()) return undefined;
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  const t = d
    ? new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), 23, 59).getTime()
    : Date.parse(text);
  return Number.isFinite(t) ? t : undefined;
}

export const isOpen = (c: Commitment): boolean => c.doneAt === undefined;

export function addCommitment(
  all: Commitment[],
  o: { id: string; what: string; who?: string; due?: number; now: number },
): Commitment[] {
  const what = o.what.trim().slice(0, 200);
  if (!what) return all;
  const c: Commitment = {
    id: o.id,
    what,
    createdAt: o.now,
    ...(o.who?.trim() ? { who: o.who.trim().slice(0, 60) } : {}),
    ...(o.due !== undefined ? { due: o.due } : {}),
  };
  const open = all.filter(isOpen);
  // Finished ones are kept a while for "what did I finish", the oldest dropped first.
  const done = all.filter((x) => !isOpen(x)).slice(-30);
  return [...done, ...open.slice(-(MAX_OPEN - 1)), c];
}

/** The commitment meant by an id or words from it; undefined if none or several match. */
export function findCommitment(all: Commitment[], which: string): Commitment | undefined {
  const open = all.filter(isOpen);
  const w = which.trim().toLowerCase();
  const byId = open.find((c) => c.id === w);
  if (byId) return byId;
  if (!w) return open.length === 1 ? open[0] : undefined;
  const words = w.split(/\s+/).filter((x) => x.length > 2);
  const hits = open.filter((c) =>
    words.some((x) => `${c.what} ${c.who ?? ''}`.toLowerCase().includes(x)),
  );
  return hits.length === 1 ? hits[0] : undefined;
}

/** Open commitments that are overdue or due within a day, not mentioned in the last day. */
export function dueForNotice(all: Commitment[], now: number): Commitment[] {
  return all.filter(
    (c) =>
      isOpen(c) &&
      c.due !== undefined &&
      c.due - now <= DAY &&
      (c.remindedAt === undefined || now - c.remindedAt >= DAY),
  );
}

export function describeCommitments(
  all: Commitment[],
  now: number,
): Array<Record<string, unknown>> {
  return all
    .filter(isOpen)
    .sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity))
    .map((c) => ({
      id: c.id,
      what: c.what,
      ...(c.who ? { for: c.who } : {}),
      ...(c.due !== undefined
        ? {
            due: new Date(c.due).toLocaleDateString(),
            ...(c.due < now ? { overdue: true } : {}),
          }
        : {}),
    }));
}

export const noticeLine = (c: Commitment, now: number): string =>
  `${c.due !== undefined && c.due < now ? 'Overdue' : 'Due soon'}: ${c.what}${c.who ? ` (for ${c.who})` : ''}.`;
