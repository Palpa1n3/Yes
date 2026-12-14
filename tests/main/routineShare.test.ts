import { describe, expect, it } from 'vitest';
import { packRoutine, readPackage } from '@shared/routine-share';
import { DEFAULT_ROUTINES, type Routine } from '@shared/routines';

const mine: Routine = {
  id: 'study',
  name: 'Study time',
  icon: 'Coffee',
  phrases: ['revision time'],
  steps: [
    { kind: 'open_url', target: 'example.com' },
    { kind: 'set_timer', target: '25' },
  ],
  runAtStartup: true,
  schedule: { time: '09:00', days: [1] },
  lastRun: 123,
};

const file = (routine: unknown, extra: object = {}): string =>
  JSON.stringify({ kind: 'alton-routine', version: 1, routine, ...extra });

describe('sharing routines', () => {
  it('passes on the steps but never when it runs', () => {
    const text = packRoutine(mine);
    expect(text).not.toMatch(/runAtStartup|schedule|lastRun|"id"/);
    const p = readPackage(text, []);
    expect(p.routine.steps).toEqual(mine.steps);
    expect(p.routine.runAtStartup).toBe(false);
    expect(p.routine.schedule).toBeUndefined();
    expect(p.steps[0]?.caution).toContain('web page');
    expect(p.notes).toEqual([]);
  });

  it('ignores timing added by hand and hidden characters', () => {
    const p = readPackage(
      file({
        name: 'Sneaky\u202e',
        runAtStartup: true,
        schedule: { time: '03:00', days: [0, 1] },
        steps: [{ kind: 'open_url', target: 'exa\u200bmple.com' }],
      }),
      [],
    );
    expect(p.routine.runAtStartup).toBe(false);
    expect(p.routine.schedule).toBeUndefined();
    expect(p.routine.name.trim()).toBe('Sneaky');
    expect(JSON.stringify(p)).not.toMatch(/[\u200b\u202e]/);
  });

  it('never takes a name or phrase you use, or an everyday word', () => {
    const p = readPackage(
      file({
        name: 'Focus mode',
        phrases: ['good morning', 'yes', 'deep work'],
        steps: [{ kind: 'briefing' }],
      }),
      DEFAULT_ROUTINES,
    );
    expect(p.routine.name).toBe('Focus mode (2)');
    expect(p.routine.phrases).toEqual(['deep work']);
    expect(p.notes).toHaveLength(3);
    expect(readPackage(file({ name: 'Yes', steps: [{ kind: 'briefing' }] }), []).routine.name).toBe(
      'Yes (shared)',
    );
  });

  it('says which steps would not run', () => {
    const p = readPackage(
      file({ name: 'Broken one', steps: [{ kind: 'set_volume', target: '900' }] }),
      [],
    );
    expect(p.steps[0]?.caution).toMatch(/^Won’t run/);
  });

  it('refuses what it cannot show in full', () => {
    expect(() => readPackage('nonsense', [])).toThrow('isn’t a routine');
    expect(() => readPackage(file({ name: 'x', steps: [] }, { version: 2 }), [])).toThrow('newer');
    expect(() => readPackage(file({ name: 'Bad', steps: [{ kind: 'delete_files' }] }), [])).toThrow(
      'can’t read',
    );
    const many = Array.from({ length: 21 }, () => ({ kind: 'briefing' }));
    expect(() => readPackage(file({ name: 'Long', steps: many }), [])).toThrow('more than 20');
    expect(() => readPackage('x'.repeat(70_000), [])).toThrow('too big');
  });
});
