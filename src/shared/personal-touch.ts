/** Personalised interactions (Phase 5, item 7): Alton follows up on things the person told it
 *  about. When something it remembers (an appointment, interview, exam, match, trip, party…)
 *  has just happened, the first chat after a break can ask how it went, once, if it fits.
 *  Pure; tested in tests/personal-touch.test.ts. */

export interface RememberedThing {
  id: string;
  text: string;
  createdAt: number;
}

const DAY = 86_400_000;
const EVENT =
  /\b(appointment|interview|exam|test|match|dentist|doctor|gp|hospital|surgery|operation|scan|party|wedding|funeral|date night|first date|trip|flight|holiday|concert|gig|meeting|presentation|birthday|driving test|job|shift|race|tournament|audition|viewing)\b/i;

const startOfDay = (t: number): number => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** When the remembered event happened (the start of its day), or null if it isn't one. */
export function eventDay(m: RememberedThing): number | null {
  const t = m.text.toLowerCase();
  if (!EVENT.test(t)) return null;
  const made = startOfDay(m.createdAt);
  if (/\btomorrow\b/.test(t)) return made + DAY;
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(t)) return made;
  const d =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/.exec(
      t,
    );
  if (d?.[1] && d[2]) {
    const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(d[2]) / 3;
    const y = new Date(m.createdAt).getFullYear();
    let when = new Date(y, month, Number(d[1])).getTime();
    if (when < m.createdAt - 60 * DAY) when = new Date(y + 1, month, Number(d[1])).getTime();
    return startOfDay(when);
  }
  return null;
}

/** Things that have happened in the last 3 days (not today, it may not be over) and haven't
 *  been asked about yet; most recent first, at most two. */
export function followUps(
  things: RememberedThing[],
  now: number,
  asked: ReadonlySet<string>,
): RememberedThing[] {
  const today = startOfDay(now);
  return things
    .map((m) => ({ m, day: eventDay(m) }))
    .filter(
      (x): x is { m: RememberedThing; day: number } =>
        x.day !== null && x.day < today && today - x.day <= 3 * DAY && !asked.has(x.m.id),
    )
    .sort((a, b) => b.day - a.day)
    .slice(0, 2)
    .map((x) => x.m);
}

/** The note for the first message after a break, or null. */
export function personalNote(things: RememberedThing[]): string | null {
  if (!things.length) return null;
  return `Personal touch (only if it fits naturally with what they're asking; never force it, and keep it to one short line): you could ask how ${
    things.length === 1 ? 'this went' : 'these went'
  }: ${things
    .map((t) => {
      const day = eventDay(t);
      const when = day
        ? new Date(day).toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          })
        : '';
      return `"${t.text}"${when ? ` (that was ${when})` : ''}`;
    })
    .join('; ')}.`;
}

/** A break long enough for a "welcome back" kind of moment. */
export const BREAK_MS = 6 * 3_600_000;
