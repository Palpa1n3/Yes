/** Help for learning guitar: chord shapes drawn as text, a practice plan for your level, and a
 *  practice log with a streak. Standard tuning, right-handed pictures. Pure; tests/guitar.test.ts. */

/** Frets for the six strings, low E to high e: a number, 0 for open, or null for not played. */
type Shape = Array<number | null>;

const SHAPES: Record<string, { frets: Shape; tip: string }> = {
  C: {
    frets: [null, 3, 2, 0, 1, 0],
    tip: 'Ring finger on the 5th string, middle on the 4th, index on the 2nd. Skip the thick E string.',
  },
  A: {
    frets: [null, 0, 2, 2, 2, 0],
    tip: 'Three fingers side by side on the 2nd fret. Skip the thick E string.',
  },
  G: {
    frets: [3, 2, 0, 0, 0, 3],
    tip: 'Reach with the little finger to the 3rd fret of the thin e string.',
  },
  E: {
    frets: [0, 2, 2, 1, 0, 0],
    tip: 'Ring and middle on the 2nd fret, index on the 3rd string 1st fret. All six strings.',
  },
  D: {
    frets: [null, null, 0, 2, 3, 2],
    tip: 'A small triangle on the three thin strings. Play only the top four strings.',
  },
  Am: {
    frets: [null, 0, 2, 2, 1, 0],
    tip: 'Like E major shifted down a string. Skip the thick E string.',
  },
  Em: {
    frets: [0, 2, 2, 0, 0, 0],
    tip: 'Two fingers on the 2nd fret: the easiest chord to start with.',
  },
  Dm: {
    frets: [null, null, 0, 2, 3, 1],
    tip: 'Like D, but the index finger goes on the thin e string 1st fret.',
  },
  A7: { frets: [null, 0, 2, 0, 2, 0], tip: 'A with the middle string lifted to open.' },
  E7: { frets: [0, 2, 0, 1, 0, 0], tip: 'E with the ring finger lifted.' },
  D7: { frets: [null, null, 0, 2, 1, 2], tip: 'A tilted triangle on the three thin strings.' },
  G7: {
    frets: [3, 2, 0, 0, 0, 1],
    tip: 'G with the little finger swapped for the index on the thin e string.',
  },
  C7: {
    frets: [null, 3, 2, 3, 1, 0],
    tip: 'C with the little finger added on the 3rd string 3rd fret.',
  },
  B7: { frets: [null, 2, 1, 2, 0, 2], tip: 'Fiddly at first: take it slowly.' },
  Cadd9: {
    frets: [null, 3, 2, 0, 3, 3],
    tip: 'Easy to switch to from G: keep the ring and little fingers where they are.',
  },
  Fmaj7: {
    frets: [null, null, 3, 2, 1, 0],
    tip: 'An easy stand-in for the full F barre chord while you build strength.',
  },
  F: {
    frets: [1, 3, 3, 2, 1, 1],
    tip: 'The first barre chord: index across every string at fret 1. Hard at first; Fmaj7 is a stepping stone.',
  },
  Bm: {
    frets: [null, 2, 4, 4, 3, 2],
    tip: 'A barre at fret 2 with a shape above it. Come back to it once F feels fine.',
  },
};

const NAMES = Object.keys(SHAPES);
export const CHORD_NAMES: readonly string[] = NAMES;

/** Frets low E to high e for a chord we know. */
export function shapeFrets(name: string): Array<number | null> | undefined {
  return Object.hasOwn(SHAPES, name) ? SHAPES[name]?.frets : undefined;
}
const STRINGS = ['E', 'A', 'D', 'G', 'B', 'e'];

/** "am", "A minor", "a-min" and so on → "Am". */
export function chordName(text: string): string | undefined {
  const t = text.trim().replace(/\s+/g, '');
  const m = /^([a-g])(#|b)?(.*)$/i.exec(t);
  if (!m) return undefined;
  const rest = (m[3] ?? '').toLowerCase().replace(/^-/, '');
  const quality =
    rest === '' || rest === 'major' || rest === 'maj'
      ? ''
      : rest === 'm' || rest === 'min' || rest === 'minor'
        ? 'm'
        : rest === '7' || rest === 'dom7'
          ? '7'
          : rest === 'add9'
            ? 'add9'
            : rest === 'maj7'
              ? 'maj7'
              : rest;
  if (m[2]) return undefined; // sharps and flats aren't in the starter set
  const name = `${(m[1] ?? '').toUpperCase()}${quality}`;
  return NAMES.includes(name) ? name : undefined;
}

export function chordNames(): string[] {
  return [...NAMES];
}

/** The chord as a text picture, lowest string first: x = don't play, 0 = open. */
export function drawChord(
  name: string,
): { name: string; diagram: string; tip: string } | undefined {
  const c = SHAPES[name];
  if (!c) return undefined;
  const fretted = c.frets.filter((f): f is number => f !== null && f > 0);
  const top = fretted.length && Math.min(...fretted) > 3 ? Math.min(...fretted) : 1;
  const rows: string[] = [];
  rows.push(`   ${c.frets.map((f) => (f === null ? 'x' : f === 0 ? 'o' : ' ')).join(' ')}`);
  for (let fret = top; fret < top + 4; fret++)
    rows.push(
      `${String(fret).padStart(2)} ${c.frets.map((f) => (f === fret ? '●' : '│')).join(' ')}`,
    );
  rows.push(`   ${STRINGS.join(' ')}`);
  return { name, diagram: rows.join('\n'), tip: c.tip };
}

export type Level = 'beginner' | 'improving' | 'comfortable';

export interface PlanItem {
  minutes: number;
  what: string;
}

/** A practice session for a level, about `minutes` long (10 to 60). */
export function practicePlan(level: Level, minutes: number): PlanItem[] {
  const total = Math.min(60, Math.max(10, Math.round(minutes || 20)));
  const parts: Array<[number, string]> =
    level === 'beginner'
      ? [
          [0.15, 'Tune up and loosen your hands: press each fret 1 to 4 on each string slowly.'],
          [
            0.35,
            'Chord shapes: Em, Am, D, A. Place each one slowly, strum once, check every string rings.',
          ],
          [
            0.3,
            'Changes: switch between two chords, one strum each, for a steady count of 4. Em to Am, then D to A.',
          ],
          [
            0.2,
            'Play something: strum down, down-up, with the chords you know, over a song you like.',
          ],
        ]
      : level === 'improving'
        ? [
            [0.15, 'Warm up: a spider walk (fingers 1 2 3 4 up each string) at a slow tempo.'],
            [
              0.3,
              'Chord changes: G, C, D, Em in a loop, four beats each. Speed up only when it is clean.',
            ],
            [0.2, 'Strumming: down, down-up, up-down-up with a metronome. Keep your hand moving.'],
            [
              0.2,
              'Barre work: hold F or Fmaj7 for 10 seconds, rest, repeat. Check the strings ring.',
            ],
            [0.15, 'A song you are learning, from the top, without stopping when you slip.'],
          ]
        : [
            [0.15, 'Warm up: chromatic exercise with a metronome, up the neck and back.'],
            [
              0.25,
              'Technique: pick one thing (barre chords, hammer-ons, fingerpicking) and drill it at a slow tempo.',
            ],
            [
              0.2,
              'Scales: the minor pentatonic in one position, then improvise over a backing track.',
            ],
            [
              0.25,
              'Repertoire: work the hardest bar of a song in a loop, then play the song through.',
            ],
            [0.15, 'Free play: record a minute and listen back.'],
          ];
  const items = parts.map(([share, what]) => ({
    minutes: Math.max(1, Math.round(total * share)),
    what,
  }));
  // Rounding can shift the total by a minute or two; the longest item takes the difference.
  const sum = items.reduce((n, i) => n + i.minutes, 0);
  const longest = items.reduce((m, i) => (i.minutes > m.minutes ? i : m), items[0] as PlanItem);
  longest.minutes += total - sum;
  return items;
}

export interface Practice {
  /** Local date, YYYY-MM-DD. */
  day: string;
  minutes: number;
  focus?: string;
}

export const dayOf = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Add a practice, merging into the same day. At most a year is kept. */
export function logPractice(
  all: Practice[],
  minutes: number,
  focus: string | undefined,
  now: number,
): Practice[] {
  const m = Math.min(600, Math.max(1, Math.round(minutes)));
  const day = dayOf(now);
  const same = all.find((p) => p.day === day);
  const rest = all.filter((p) => p.day !== day);
  const entry: Practice = {
    day,
    minutes: (same?.minutes ?? 0) + m,
    ...(focus?.trim()
      ? { focus: focus.trim().slice(0, 80) }
      : same?.focus
        ? { focus: same.focus }
        : {}),
  };
  return [...rest, entry].slice(-365);
}

/** Days in a row up to today (or yesterday: today may not be practised yet). */
export function streak(all: Practice[], now: number): number {
  const days = new Set(all.map((p) => p.day));
  const d = new Date(now);
  if (!days.has(dayOf(d.getTime()))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayOf(d.getTime()))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function progress(all: Practice[], now: number): Record<string, unknown> {
  const week = all.filter((p) => now - new Date(`${p.day}T12:00:00`).getTime() < 7 * 86_400_000);
  return {
    streakDays: streak(all, now),
    minutesThisWeek: week.reduce((n, p) => n + p.minutes, 0),
    daysThisWeek: week.length,
    totalDays: all.length,
  };
}
