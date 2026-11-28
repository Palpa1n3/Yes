import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { BgTask } from '@shared/bg-tasks';
import { Projects } from '../../src/main/services/projects';

const HOUR = 3_600_000;

describe('running a project over several days', () => {
  it('starts runs when due, records them, survives a restart, and finishes with a summary', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'arc-proj-')), 'projects.json');
    let now = Date.UTC(2026, 10, 28, 9);
    const started: Array<{ id: string; goal: string }> = [];
    const open = new Set<string>();
    const startTask = vi.fn((goal: string) => {
      const id = `t${started.length + 1}`;
      started.push({ id, goal });
      open.add(id);
      return id;
    });
    const finished = vi.fn();
    const make = () =>
      new Projects({
        file,
        startTask,
        taskOpen: (id) => open.has(id),
        now: () => now,
        onFinished: finished,
      });
    const done = (pr: Projects, id: string, result: string, status: BgTask['status'] = 'done') => {
      open.delete(id);
      pr.taskFinished({ id, status, result } as BgTask);
    };

    const pr = make();
    expect(
      pr.tool({ action: 'start', goal: 'Watch PS5 prices', every_hours: 24, days: 2 }),
    ).toMatchObject({
      result: expect.stringMatching(/Started the project “Watch PS5 prices”: a run every 24 hours/),
    });
    expect(started).toHaveLength(1);
    pr.tick();
    expect(started).toHaveLength(1); // its run is still going
    done(pr, 't1', 'Cheapest £380.');

    // The next day, after a restart.
    now += 24 * HOUR;
    const again = make();
    again.tick();
    expect(started).toHaveLength(2);
    expect(started[1]?.goal).toMatch(/Project day 2 of 2: Watch PS5 prices[\s\S]*Cheapest £380/);
    // A failed run: tried again at the next regular time, not straight away.
    done(again, 't2', '', 'failed');
    again.tick();
    expect(started).toHaveLength(2);

    // Past the end: the final summary, then it's done.
    now += 25 * HOUR;
    again.tick();
    expect(started[2]?.goal).toMatch(/^Final summary of a 2-day project/);
    done(again, 't3', 'Prices fell a bit.');
    expect(finished).toHaveBeenCalledTimes(1);
    expect(again.tool({ action: 'list' })).toMatchObject({
      projects: [{ goal: 'Watch PS5 prices', status: 'done', runs: 2 }],
    });
  });

  it('pauses, resumes and cancels by words from the goal', () => {
    let now = 1000;
    const startTask = vi.fn(() => 'x');
    const pr = new Projects({ startTask, taskOpen: () => false, now: () => now });
    pr.start('new AI phone apps', 48, 10);
    expect(pr.tool({ action: 'pause', project: 'phone apps' })).toMatchObject({
      result: expect.stringMatching(/^Paused the project/),
    });
    now += 72 * HOUR;
    pr.tick();
    expect(startTask).toHaveBeenCalledTimes(1);
    expect(pr.tool({ action: 'resume' })).toMatchObject({
      result: expect.stringMatching(/carries on/),
    });
    expect(startTask).toHaveBeenCalledTimes(2);
    expect(pr.tool({ action: 'cancel', project: 'apps' })).toMatchObject({
      result: 'Cancelled the project “new AI phone apps”.',
    });
    expect(pr.tool({ action: 'pause', project: 'pizza' })).toMatchObject({
      error: expect.stringMatching(/No project/),
    });
  });
});
