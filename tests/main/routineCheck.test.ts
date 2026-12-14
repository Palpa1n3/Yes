import { describe, expect, it, vi } from 'vitest';
import { checkRoutine } from '@shared/routine-check';
import type { Routine } from '@shared/routines';
import { createExecutor, type ExecutorDeps } from '../../src/main/services/command-executor';

const routine: Routine = {
  id: 'r',
  name: 'Work',
  icon: 'Zap',
  phrases: [],
  runAtStartup: false,
  steps: [
    { kind: 'launch_app', target: 'Spotify' },
    { kind: 'launch_app', target: 'Nothing Like This' },
    { kind: 'open_url', target: 'ftp://example.com' },
    { kind: 'set_volume', target: '400' },
    { kind: 'say', target: 'Ready' },
  ],
};

describe('checking a routine', () => {
  it('finds what would fail, without opening anything', async () => {
    const spawnDetached = vi.fn(async () => undefined);
    const openExternal = vi.fn(async () => undefined);
    const execute = createExecutor({
      platform: 'win32',
      env: {},
      registry: { find: () => undefined },
      listStartApps: async () => [{ name: 'Spotify', appId: 'x' }],
      fileExists: () => false,
      uriHandlerExists: async () => false,
      spawnDetached,
      openExternal,
    } as unknown as ExecutorDeps);
    const r = await checkRoutine(routine, execute.appProblem, (t) => t.startsWith('https:'));
    expect(r.problems).toBe(3);
    expect(r.steps.map((s) => !!s.problem)).toEqual([false, true, true, true, false]);
    expect(spawnDetached).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });
});
