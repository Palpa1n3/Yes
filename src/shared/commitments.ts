/** Things you've promised ("I'll send Sam the invoice by Friday"): kept with who it's for and
 *  when it's due, so Alton can say what's overdue or due soon and mention it once. Kept in step
 *  between the PC and phone (shared/life-sync.ts). Pure; tests in tests/commitments.test.ts and
 *  tests/promises.test.ts. */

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

export const newId = (now: number): string =>
  `c-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A checked copy of a stored or synced promise (without the PC's "last mentioned" time). */
export function cleanCommitment(raw: unknown): Commitment | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const text = (v: unknown, max: number): string =>
    typeof v === 'string' ? v.trim().slice(0, max) : '';
  const time = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 8.64e15 ? v : undefined;
  const id = text(o.id, 60);
  const what = text(o.what, 200);
  if (!id || !what) return null;
  const who = text(o.who, 60);
  const due = time(o.due);
  const doneAt = time(o.doneAt);
  return {
    id,
    what,
    createdAt: time(o.createdAt) ?? 0,
    ...(who ? { who } : {}),
    ...(due !== undefined ? { due } : {}),
    ...(doneAt !== undefined ? { doneAt } : {}),
  };
}

/** Open ones for a list on screen: soonest deadline first, undated ones after, oldest first. */
export function openCommitments(all: Commitment[]): Commitment[] {
  return all
    .filter(isOpen)
    .sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || a.createdAt - b.createdAt);
}

/** The `commitments` tool on either device: add, list, done or drop. `all` is returned
 *  unchanged (the same array) when there is nothing to save. */
export function runCommitments(
  all: Commitment[],
  raw: unknown,
  now: number,
): { all: Commitment[]; result: Record<string, unknown> } {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const action = typeof o.action === 'string' ? o.action : 'list';
  const no = (error: string) => ({ all, result: { error } });
  if (action === 'list') return { all, result: { commitments: describeCommitments(all, now) } };
  if (action === 'add') {
    const what = typeof o.what === 'string' ? o.what : '';
    if (!what.trim()) return no('Missing "what".');
    const due = parseDue(o.due);
    if (o.due !== undefined && due === undefined)
      return no('The due date must look like 2026-12-18.');
    return {
      all: addCommitment(all, {
        id: newId(now),
        what,
        ...(typeof o.who === 'string' ? { who: o.who } : {}),
        ...(due !== undefined ? { due } : {}),
        now,
      }),
      result: { noted: what.trim() },
    };
  }
  if (action === 'done' || action === 'drop') {
    const c = findCommitment(all, typeof o.which === 'string' ? o.which : '');
    if (!c) return no('Which one? Say words from it, or its id from the list.');
    return {
      all:
        action === 'done'
          ? all.map((x) => (x === c ? { ...c, doneAt: now } : x))
          : all.filter((x) => x !== c),
      result: { result: `${action === 'done' ? 'Ticked off' : 'Dropped'}: ${c.what}` },
    };
  }
  return no('action must be add, list, done or drop.');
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

/** Phone notifications for dated promises: 6pm the evening before, then 9am on the day. Once
 *  that has passed, the next 9am (the phone re-plans as it goes, so it comes back daily). */
export function promiseNotes(
  all: Commitment[],
  now: number,
): Array<{ key: string; title: string; body: string; at: number }> {
  const notes = openCommitments(all)
    .filter((c) => c.due !== undefined)
    .flatMap((c) => {
      const due = c.due as number;
      const at = (from: number, days: number, hour: number): number => {
        const d = new Date(from);
        d.setDate(d.getDate() + days);
        d.setHours(hour, 0, 0, 0);
        return d.getTime();
      };
      const note = (kind: string, title: string, when: number) => ({
        key: `promise:${c.id}:${kind}`,
        title: `${title}: ${c.what}`,
        body: c.who ? `You promised ${c.who}.` : 'Something you promised.',
        at: when,
      });
      const eve = at(due, -1, 18);
      const morning = at(due, 0, 9);
      const next = at(now, 0, 9) > now ? at(now, 0, 9) : at(now, 1, 9);
      return [
        ...(eve > now ? [note('eve', 'Due tomorrow', eve)] : []),
        morning > now
          ? note('day', 'Due today', morning)
          : note('late', next > due ? 'Overdue' : 'Due today', next),
      ];
    });
  // A pile of old promises mustn't crowd out the coming ones: at most 5 late reminders (the
  // most recently due), then the soonest others.
  const late = notes.filter((n) => n.key.endsWith(':late'));
  const coming = notes.filter((n) => !n.key.endsWith(':late')).sort((a, b) => a.at - b.at);
  return [...late.slice(-5), ...coming.slice(0, 25)];
}

export const noticeLine = (c: Commitment, now: number): string =>
  `${c.due !== undefined && c.due < now ? 'Overdue' : 'Due soon'}: ${c.what}${c.who ? ` (for ${c.who})` : ''}.`;
