import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { insideProjects, writeProjectFiles } from '../../src/main/services/project-folder';
import { Projects } from '../../src/main/services/projects';
import type { BgTask } from '../../src/shared/bg-tasks';
import { checkPiece, safeName } from '../../src/shared/project-files';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('project folders', () => {
  it('keeps the plan and each step as they come in, then the checks', () => {
    const base = mkdtempSync(join(tmpdir(), 'proj-'));
    dirs.push(base);
    const tasks: BgTask[] = [];
    const projects = new Projects({
      startTask: (goal) => {
        tasks.push({ id: `t${tasks.length}`, goal, status: 'queued' } as BgTask);
        return `t${tasks.length - 1}`;
      },
      taskOpen: (id) => tasks.find((t) => t.id === id)?.status === 'queued',
      keep: (p, files) => writeProjectFiles(base, p, files),
      deliver: () => 'piece.md',
    });
    projects.startBig('Compare: phones/2026?', 1);
    const replies = ['STEP | researcher | Find ../prices', 'Cheapest is X', 'APPROVED', 'Short.'];
    for (let i = 0; i < tasks.length && i < 10; i++) {
      const t = tasks[i] as BgTask;
      Object.assign(t, { status: 'done', result: replies[i], costUsd: 0.01 });
      projects.taskFinished(t);
    }
    const big = projects.all()[0]!.big!;
    expect(insideProjects(base, big.folder!)).toBe(true);
    expect(readdirSync(big.folder!).sort()).toEqual(['Plan.md', 'Step 1 - Find prices.md']);
    const plan = readFileSync(join(big.folder!, 'Plan.md'), 'utf8');
    expect(plan).toContain('Status: done');
    expect(plan).toContain('It links no sources.');
    expect(big.checks).toHaveLength(3);
  });

  it('checks a piece and keeps names safe', () => {
    const good = `# Title\n\n${'word '.repeat(220)} https://example.com`;
    expect(checkPiece(good)).toEqual([]);
    expect(checkPiece(`${good} [insert price]`)).toEqual(['It still has gaps marked to fill in.']);
    expect(safeName('..\\..\\evil: <name>?')).toBe('evil name');
    expect(insideProjects('C:/a/Alton projects', 'C:/a/Alton projects/../other')).toBe(false);
  });
});
