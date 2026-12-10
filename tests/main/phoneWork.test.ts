// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { makePhoneRoutes } from '../../src/main/ipc/remote-api';
import type { MainContext } from '../../src/main/context';
import { DEFAULT_SETTINGS } from '@shared/types';
import type { BgTask } from '@shared/bg-tasks';
import type { Project } from '@shared/projects';
import { phoneWork } from '@shared/work';

const task = (id: string, status: BgTask['status'], extra: Partial<BgTask> = {}): BgTask => ({
  id,
  kind: 'research',
  goal: `Goal ${id}`,
  status,
  createdAt: 1,
  updatedAt: Number(id.replace(/\D/g, '')) || 1,
  steps: 0,
  costUsd: 0,
  ...extra,
});
const project: Project = {
  id: 'p1',
  goal: 'Watch Switch prices',
  everyHours: 12,
  until: Date.now() + 5 * 86_400_000,
  createdAt: 1,
  nextAt: Date.now() + 3_600_000,
  status: 'active',
  runs: [{ at: 1, taskId: 't1', summary: 'x' }],
};

function setup() {
  const tool = vi.fn((a: { action: string; task?: string }) => ({
    result: `${a.action} done for ${a.task}`,
  }));
  const add = vi.fn((goal: string) => task('t99', 'queued', { goal }));
  const ctx = {
    audit: { add: vi.fn() },
    usage: { summary: () => ({ month: 1.6 }) },
    settings: { get: () => ({ ...DEFAULT_SETTINGS, monthlyBudget: 2 }) },
    work: {
      tasks: {
        list: () => [
          task('t3', 'running'),
          task('t2', 'done', { result: 'Found it.' }),
          task('t1', 'queued'),
        ],
        add,
        tool,
      },
      projects: { all: () => [project], tool: vi.fn(() => ({ result: 'Project paused.' })) },
    },
  } as unknown as MainContext;
  const api = makePhoneRoutes(ctx, {
    chats: {} as never,
    notes: {} as never,
    routines: () => [],
    execute: vi.fn(),
    live: async () => null,
    screens: () => [],
    projectStatus: () => ({ ready: false, dir: '' }),
    projectUpdate: vi.fn(),
    input: vi.fn(),
    screenshot: async () => null,
    macs: () => [],
    sleep: vi.fn(),
  } as never);
  const call = (m: string, p: string, body: Record<string, unknown> = {}) =>
    api.route(m, p, body, new URLSearchParams()) as Promise<{
      status?: number;
      json?: unknown;
    } | null>;
  return { call, tool, add, ctx };
}

describe('Alton’s work on the phone', () => {
  it('shows active work first, the spending warning, and only tap-safe actions', async () => {
    const { call } = setup();
    const r = (await call('GET', '/api/work'))?.json as ReturnType<typeof phoneWork>;
    expect(r.tasks.map((t) => t.id)).toEqual(['t3', 't1', 't2']);
    expect(r.tasks[0]?.actions).toEqual(['pause', 'cancel']); // no "prioritise" on the phone
    expect(r.tasks[1]?.actions).toEqual(['prioritise', 'cancel']); // waiting: can go first; no "edit"
    expect(r.tasks[2]).toMatchObject({ words: 'Done', result: 'Found it.', actions: [] });
    expect(r.budgetPct).toBe(80);
    expect(r.projects[0]).toMatchObject({ id: 'p1', runs: 1, actions: ['pause', 'cancel'] });
  });

  it('asks for new work and pauses, through the same commands as the PC', async () => {
    const { call, tool, add, ctx } = setup();
    expect(
      (await call('POST', '/api/work/add', { goal: 'Find a cheap flight' }))?.json,
    ).toMatchObject({ ok: true });
    expect(add).toHaveBeenCalledWith('Find a cheap flight', 'research', undefined, undefined);
    expect(ctx.audit.add).toHaveBeenCalledWith('action', expect.stringMatching(/from the phone/));
    await call('POST', '/api/work/task', { id: 't3', action: 'pause' });
    expect(tool).toHaveBeenCalledWith({ action: 'pause', task: 't3' });
  });

  it('refuses anything but pause, carry on and stop', async () => {
    const { call, tool } = setup();
    expect((await call('POST', '/api/work/task', { id: 't1', action: 'edit' }))?.status).toBe(400);
    expect((await call('POST', '/api/work/add', { goal: 'x' }))?.json).toMatchObject({ ok: false });
    expect(tool).not.toHaveBeenCalled();
  });
});
