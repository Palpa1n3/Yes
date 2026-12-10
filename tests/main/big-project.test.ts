import { describe, expect, it } from 'vitest';
import { advanceBig, bigBrief, newBig, parsePlan } from '@shared/big-project';
import type { BgTask } from '@shared/bg-tasks';
import { Projects } from '../../src/main/services/projects';

describe('bigger projects', () => {
  it('reads the plan, and survives one it cannot read', () => {
    expect(parsePlan('STEP | shopper | find prices\n- STEP | wizard | do magic')).toMatchObject([
      { specialist: 'shopper' },
      { specialist: 'researcher' },
    ]);
    expect(advanceBig(newBig(), 'the goal', 'no idea').big.steps[0]?.goal).toBe('the goal');
  });

  it('sends a step back once, then writes up', () => {
    let b = advanceBig(newBig(), 'g', 'STEP | researcher | a\nSTEP | writer | b').big;
    b = advanceBig(b, 'g', 'A').big;
    b = advanceBig(b, 'g', 'B').big;
    expect(b.stage).toBe('review');
    b = advanceBig(b, 'g', 'REDO 1: no sources\nREDO 9: nonsense').big;
    expect(b).toMatchObject({ stage: 'work', at: 0, redone: true });
    expect(bigBrief('g', b).context).toContain('no sources');
    b = advanceBig(b, 'g', 'A2').big;
    expect(b.stage).toBe('write');
    expect(advanceBig(b, 'g', 'FINAL').done).toBe('FINAL');
  });

  function run(limit: number, cost: number) {
    const tasks: BgTask[] = [];
    const delivered: string[] = [];
    const projects = new Projects({
      startTask: (goal) => {
        tasks.push({ id: `t${tasks.length}`, goal, status: 'queued' } as BgTask);
        return `t${tasks.length - 1}`;
      },
      taskOpen: (id) => tasks.find((t) => t.id === id)?.status === 'queued',
      deliver: (_p, text) => (delivered.push(text), 'file.md'),
    });
    projects.startBig('g', limit);
    const replies = ['STEP | researcher | a', 'A', 'APPROVED', 'FINAL'];
    for (let i = 0; i < tasks.length && i < 10; i++) {
      const t = tasks[i] as BgTask;
      Object.assign(t, { status: 'done', result: replies[i], costUsd: cost });
      projects.taskFinished(t);
    }
    return { projects, tasks, delivered };
  }

  it('runs through to a delivered piece', () => {
    const { projects, delivered } = run(1, 0.01);
    expect(delivered).toEqual(['FINAL']);
    expect(projects.all()[0]).toMatchObject({ status: 'done', big: { file: 'file.md' } });
  });

  it('stops at its spending limit and only goes on when told to', () => {
    const { projects, tasks } = run(0.1, 0.06);
    expect(tasks).toHaveLength(2);
    expect(projects.all()[0]?.status).toBe('paused');
    projects.tick();
    expect(tasks).toHaveLength(2);
    projects.tool({ action: 'resume' });
    expect(tasks).toHaveLength(3);
  });
});
