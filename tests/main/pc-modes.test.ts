import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { HardwareStatus } from '@shared/hardware';
import { parsePcMode } from '@shared/pc-modes';
import { PcModes, type PcModeDeps } from '../../src/main/services/pc-modes';

function fake(refuse = false) {
  const pc = { plan: 'balanced', watts: 360, gaming: false, windows: 'mine' };
  const deps: PcModeDeps = {
    file: join(mkdtempSync(join(tmpdir(), 'modes-')), 'pc-mode.json'),
    hardware: {
      status: async () =>
        ({
          gpu: { limitW: pc.watts },
          plans: ['balanced', 'saver'].map((g) => ({ guid: g, name: g, active: g === pc.plan })),
          mode: null,
          unsupported: [],
        }) as unknown as HardwareStatus,
      setMode: async (m) => {
        pc.plan = m === 'silent' ? 'saver' : 'balanced';
        if (refuse) throw new Error('prompt refused');
        if (m === 'silent') pc.watts = 270;
        return `${m} set`;
      },
      setPlan: async (g) => ((pc.plan = g), ''),
      setGpuLimit: async (w) => ((pc.watts = w), ''),
    },
    gaming: {
      get: () => ({ active: pc.gaming }),
      start: async () => void (pc.gaming = true),
      stop: async () => void (pc.gaming = false),
    },
    windows: {
      arrange: async () => {
        pc.windows = 'work';
        return { moved: 2, before: { name: 'before', savedAt: 0, windows: [] } };
      },
      restore: async () => void (pc.windows = 'mine'),
    },
  };
  return { pc, deps };
}

describe('PC modes', () => {
  it('puts everything back, even from a fresh start after a crash', async () => {
    const { pc, deps } = fake();
    expect((await new PcModes(deps).enter('quiet')).ok).toBe(true);
    expect(pc).toMatchObject({ plan: 'saver', watts: 270 });
    const restarted = new PcModes(deps);
    expect(restarted.state().mode).toBe('quiet');
    expect((await restarted.exit()).ok).toBe(true);
    expect(pc).toMatchObject({ plan: 'balanced', watts: 360 });
    expect(restarted.state().mode).toBeNull();
  });

  it('leaves the old mode before starting another, and moves windows back', async () => {
    const { pc, deps } = fake();
    const modes = new PcModes(deps);
    await modes.enter('work');
    expect(pc.windows).toBe('work');
    await modes.enter('gaming');
    expect(pc).toMatchObject({ windows: 'mine', gaming: true });
    await modes.exit();
    expect(pc.gaming).toBe(false);
  });

  it('does not stop a gaming mode it did not start', async () => {
    const { pc, deps } = fake();
    pc.gaming = true;
    const modes = new PcModes(deps);
    await modes.enter('gaming');
    await modes.exit();
    expect(pc.gaming).toBe(true);
  });

  it('undoes the half that happened when a change is refused', async () => {
    const { pc, deps } = fake(true);
    const modes = new PcModes(deps);
    expect((await modes.enter('quiet')).ok).toBe(false);
    expect(pc.plan).toBe('balanced');
    expect(modes.state().mode).toBeNull();
  });

  it('only knows its four modes', () => {
    expect(parsePcMode('Quiet')).toBe('quiet');
    expect(parsePcMode('toString')).toBeNull();
  });
});
