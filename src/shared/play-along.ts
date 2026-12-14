/** Play along in time: a count-in, then one strum on each beat while the chords change, and a
 *  plain account of how close each strum landed. The beat is shown, not clicked, so the
 *  microphone only hears the guitar. Timing only: it doesn't judge which chord you played.
 *  Pure; tests/playAlong.test.ts. */
import { QUIET } from './tuner';

export const PROGRESSIONS = [
  { id: 'two', label: 'Em and C', chords: ['Em', 'C', 'Em', 'C'] },
  { id: 'four', label: 'G, D, Em, C', chords: ['G', 'D', 'Em', 'C'] },
  { id: 'open', label: 'A, D, E, A', chords: ['A', 'D', 'E', 'A'] },
] as const;
export const SPEEDS = [50, 60, 70, 80, 100] as const;

export const BEATS_PER_CHORD = 4;
const COUNT_IN = 4;
/** How far from the beat still counts as on it, either way. */
export const ON_TIME_MS = 120;

/** Notices each new strum: a sudden jump in loudness, not too soon after the last one. */
export class Onsets {
  private level = 0;
  private last = -Infinity;

  push(loud: number, now: number): boolean {
    const jumped = loud > QUIET * 2 && loud > this.level * 1.4 && now - this.last > 200;
    this.level = loud;
    if (jumped) this.last = now;
    return jumped;
  }
}

export type Grade = 'on' | 'early' | 'late' | 'missed';

/** Each beat takes the nearest strum within half a beat that no other beat has taken. */
export function scoreBeats(
  beats: readonly number[],
  strums: readonly number[],
  beatMs: number,
): Array<{ grade: Grade; offset?: number }> {
  const used = new Set<number>();
  return beats.map((beat) => {
    let best = -1;
    for (let i = 0; i < strums.length; i++) {
      const gap = Math.abs((strums[i] ?? 0) - beat);
      if (used.has(i) || gap > beatMs / 2) continue;
      if (best < 0 || gap < Math.abs((strums[best] ?? 0) - beat)) best = i;
    }
    if (best < 0) return { grade: 'missed' as const };
    used.add(best);
    const offset = (strums[best] ?? 0) - beat;
    return {
      grade: Math.abs(offset) <= ON_TIME_MS ? 'on' : offset < 0 ? 'early' : 'late',
      offset,
    };
  });
}

export interface PlayView {
  /** Counting down before you start: 4, 3, 2, 1; 0 once you're playing. */
  countIn: number;
  /** Which beat of the bar is showing, 1 to 4. */
  beat: number;
  chord: string;
  next: string;
  done: boolean;
}

export class PlayAlong {
  private readonly strums: number[] = [];
  readonly beatMs: number;

  constructor(
    private readonly chords: readonly string[],
    bpm: number,
    private readonly start: number,
  ) {
    this.beatMs = 60_000 / bpm;
  }

  private get total(): number {
    return this.chords.length * BEATS_PER_CHORD;
  }

  /** Times of the beats you're meant to strum on. */
  private beats(): number[] {
    return Array.from({ length: this.total }, (_, i) => this.start + (COUNT_IN + i) * this.beatMs);
  }

  view(now: number): PlayView {
    const n = Math.max(0, Math.floor((now - this.start) / this.beatMs));
    const playing = Math.min(Math.max(0, n - COUNT_IN), this.total - 1);
    const bar = Math.floor(playing / BEATS_PER_CHORD);
    return {
      countIn: n < COUNT_IN ? COUNT_IN - n : 0,
      beat: (n % BEATS_PER_CHORD) + 1,
      chord: this.chords[bar] ?? '',
      next: this.chords[bar + 1] ?? '',
      // Half a beat after the last one, so a late last strum still counts.
      done: now >= this.start + (COUNT_IN + this.total - 0.5) * this.beatMs,
    };
  }

  strum(at: number): void {
    // Anything in the count-in, before the first beat could claim it, is warming up.
    if (at >= this.start + (COUNT_IN - 0.5) * this.beatMs) this.strums.push(at);
  }

  result(): { lines: string[] } {
    const scored = scoreBeats(this.beats(), this.strums, this.beatMs);
    const count = (g: Grade): number => scored.filter((s) => s.grade === g).length;
    const offsets = scored.flatMap((s) => (s.offset === undefined ? [] : [s.offset]));
    if (!offsets.length)
      return { lines: ['I didn’t hear any strums. Move closer to the microphone and try again.'] };
    const average = offsets.reduce((a, b) => a + b, 0) / offsets.length;
    const lines = [
      `${count('on')} of ${scored.length} on the beat · ${count('early')} early · ${count('late')} late · ${count('missed')} missed`,
    ];
    if (Math.abs(average) > 60)
      lines.push(
        `On average you were about ${Math.round(Math.abs(average) / 10) * 10} ms ${average < 0 ? 'early' : 'late'}. A microphone adds some delay, so take small amounts loosely.`,
      );
    const extra = this.strums.length - offsets.length;
    if (extra > 0)
      lines.push(
        `${extra} extra strum${extra === 1 ? '' : 's'}: play just one on each beat for this.`,
      );
    if (count('on') >= scored.length * 0.85) lines.push('Steady. Try the next speed up.');
    else if (count('missed') + count('late') > scored.length / 2)
      lines.push('Try a slower speed, and change chord a little before the beat.');
    else lines.push('Keep your strumming hand moving with the beat, even while you change chord.');
    return { lines };
  }
}
