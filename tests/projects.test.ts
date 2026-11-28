import { describe, expect, it } from 'vitest';
import {
  HOUR,
  describeProject,
  newProject,
  projectAction,
  recordRun,
  runBrief,
} from '@shared/projects';

const START = Date.UTC(2026, 10, 28, 9);

describe('multi-day projects', () => {
  it('keeps the schedule within limits and runs straight away', () => {
    const p = newProject({ id: 'p', goal: 'PS5 prices', everyHours: 1, days: 99, now: START });
    expect(p.everyHours).toBe(6);
    expect(p.until).toBe(START + 30 * 24 * HOUR);
    expect(projectAction(p, START)).toBe('run');
    expect(projectAction({ ...p, runningTask: 't' }, START)).toBeNull();
    expect(projectAction({ ...p, status: 'paused' }, START)).toBeNull();
  });

  it('tells each run what earlier runs found, then schedules the next', () => {
    let p = newProject({
      id: 'p',
      goal: 'Watch PS5 prices on eBay',
      everyHours: 24,
      days: 7,
      now: START,
    });
    expect(runBrief(p, START, 'run')).toBe('Project day 1 of 7: Watch PS5 prices on eBay');
    p = recordRun(p, { taskId: 't1', summary: 'Cheapest £380.', now: START + HOUR, final: false });
    expect(p.nextAt).toBe(START + 25 * HOUR);
    expect(projectAction(p, START + 2 * HOUR)).toBeNull();
    expect(projectAction(p, START + 25 * HOUR)).toBe('run');
    const brief = runBrief(p, START + 25 * HOUR, 'run');
    expect(brief).toMatch(/^Project day 2 of 7: Watch PS5 prices on eBay/);
    expect(brief).toMatch(/- 2026-11-28: Cheapest £380\./);
    expect(brief).toMatch(/what's new or has changed/);
  });

  it('catches up once after the PC was off, and ends with a final summary', () => {
    let p = newProject({ id: 'p', goal: 'g', everyHours: 24, days: 3, now: START });
    p = recordRun(p, { taskId: 't1', summary: 'a', now: START, final: false });
    // Off for 36 hours: one run is due now (not two).
    expect(projectAction(p, START + 60 * HOUR)).toBe('run');
    p = recordRun(p, { taskId: 't2', summary: 'b', now: START + 60 * HOUR, final: false });
    expect(p.nextAt).toBe(START + 84 * HOUR);
    // Past the end: the final summary, once.
    expect(projectAction(p, START + 73 * HOUR)).toBe('final');
    expect(runBrief(p, START + 73 * HOUR, 'final')).toMatch(/^Final summary of a 3-day project: g/);
    p = recordRun(
      { ...p, finalAsked: true },
      { taskId: 't3', summary: 'all', now: START + 74 * HOUR, final: true },
    );
    expect(p.status).toBe('done');
    expect(projectAction(p, START + 80 * HOUR)).toBeNull();
    expect(describeProject(p, START + 80 * HOUR)).toMatchObject({
      status: 'done',
      runs: 3,
      every: '1 day(s)',
    });
  });
});
