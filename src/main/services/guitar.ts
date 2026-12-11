/** The `guitar` tool and the practice log (userData/guitar-log.json). See shared/guitar.ts. */
import { writeFileSync } from 'node:fs';
import {
  chordName,
  chordNames,
  drawChord,
  logPractice,
  practicePlan,
  progress,
  type Level,
  type Practice,
} from '@shared/guitar';
import { readJsonSafe } from './safe-json';

export class Guitar {
  private log: Practice[];

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
  ) {
    const saved = readJsonSafe(file);
    this.log = Array.isArray(saved) ? (saved as Practice[]) : [];
  }

  tool(raw: unknown): unknown {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const action = typeof o.action === 'string' ? o.action : '';
    if (action === 'chords') return { chords: chordNames() };
    if (action === 'chord') {
      const name = chordName(typeof o.chord === 'string' ? o.chord : '');
      const c = name ? drawChord(name) : undefined;
      return c ?? { error: `I only have these chords: ${chordNames().join(', ')}.` };
    }
    if (action === 'plan') {
      const level = (['beginner', 'improving', 'comfortable'] as const).includes(o.level as Level)
        ? (o.level as Level)
        : 'beginner';
      return { level, session: practicePlan(level, Number(o.minutes) || 20) };
    }
    if (action === 'log') {
      const minutes = Number(o.minutes);
      if (!Number.isFinite(minutes) || minutes <= 0) return { error: 'How many minutes?' };
      this.log = logPractice(
        this.log,
        minutes,
        typeof o.focus === 'string' ? o.focus : undefined,
        this.now(),
      );
      try {
        writeFileSync(this.file, JSON.stringify(this.log));
      } catch {
        /* the next log saves again */
      }
      return { logged: Math.round(minutes), ...progress(this.log, this.now()) };
    }
    if (action === 'progress') return progress(this.log, this.now());
    return { error: 'action must be chord, chords, plan, log or progress.' };
  }
}
