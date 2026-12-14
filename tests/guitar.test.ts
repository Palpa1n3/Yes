import { describe, expect, it } from 'vitest';
import {
  chordName,
  chordNames,
  dayOf,
  drawChord,
  logPractice,
  practicePlan,
  streak,
} from '@shared/guitar';

describe('guitar help', () => {
  it('understands how people write chords, and draws every one', () => {
    expect(chordName('a minor')).toBe('Am');
    expect(chordName('em')).toBe('Em');
    expect(chordName('G7')).toBe('G7');
    expect(chordName('c#')).toBeUndefined();
    for (const n of chordNames()) {
      const c = drawChord(n);
      expect(c?.diagram.split('\n').length).toBe(6);
    }
    expect(drawChord('Em')?.diagram).toContain('●');
  });

  it('makes a practice session that adds up to the time asked for', () => {
    for (const level of ['beginner', 'improving', 'comfortable'] as const)
      for (const m of [10, 20, 33, 60])
        expect(practicePlan(level, m).reduce((n, i) => n + i.minutes, 0)).toBe(m);
  });

  it('counts days in a row, allowing that today is not practised yet', () => {
    const day = 86_400_000;
    const now = new Date(2026, 11, 11, 20).getTime();
    let log = logPractice([], 20, 'chords', now - 2 * day, 'pc');
    log = logPractice(log, 15, undefined, now - day, 'pc');
    expect(streak(log, now)).toBe(2);
    log = logPractice(log, 10, undefined, now, 'pc');
    log = logPractice(log, 5, undefined, now, 'pc');
    expect(streak(log, now)).toBe(3);
    expect(log.find((p) => p.day === dayOf(now))?.minutes).toBe(15);
    expect(streak(logPractice([], 10, undefined, now - 3 * day, 'pc'), now)).toBe(0);
  });
});
