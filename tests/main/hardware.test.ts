import { describe, expect, it, vi } from 'vitest';
import {
  currentMode,
  gpuLimitFor,
  parseNvidiaSmi,
  parsePowerPlans,
  planFor,
  safeGpuLimit,
  unsupportedFeatures,
} from '@shared/hardware';
import { riskyTool } from '@shared/tool-guard';
import { Hardware } from '../../src/main/services/hardware';

// Real readings from the owner's PC (29 Nov 2026).
const SMI =
  'NVIDIA GeForce RTX 5080, 34, 30, 101.59, 360.00, 360.00, 250.00, 400.00, 2887, 15201, 26, 3775, 16303\r\n';
const LIST = `Existing Power Schemes (* Active)
-----------------------------------
Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
Power Scheme GUID: 7e6a1d5a-12a1-4085-b9ec-61c696621fc8  (Razer Cortex Power Plan)
Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance) *
Power Scheme GUID: a1841308-3541-4fab-bc81-f71556f20b4a  (Power saver)
Power Scheme GUID: fcd73412-b84f-49c5-a28d-c4cda981b037  (Ultimate Performance)
`;

describe('Engine Room readings', () => {
  it('reads the graphics card and power plans', () => {
    const g = parseNvidiaSmi(SMI);
    expect(g).toMatchObject({
      name: 'NVIDIA GeForce RTX 5080',
      tempC: 34,
      fanPct: 30,
      limitW: 360,
      defaultLimitW: 360,
      minLimitW: 250,
      maxLimitW: 400,
      memTotalMB: 16303,
    });
    expect(parseNvidiaSmi('')).toBeNull();
    expect(parseNvidiaSmi("'nvidia-smi' is not recognized")).toBeNull();
    const plans = parsePowerPlans(LIST);
    expect(plans).toHaveLength(5);
    expect(plans.find((p) => p.active)?.name).toBe('High performance');
  });

  it('picks the right plan for each mode on this PC', () => {
    const plans = parsePowerPlans(LIST);
    expect(planFor('silent', plans)?.name).toBe('Power saver');
    expect(planFor('balanced', plans)?.name).toBe('Balanced');
    // A copied Ultimate Performance plan (its own GUID) is found by name.
    expect(planFor('turbo', plans)?.name).toBe('Ultimate Performance');
    expect(
      planFor(
        'turbo',
        plans.filter((p) => !/ultimate/i.test(p.name)),
      )?.name,
    ).toBe('High performance');
  });

  it('never sets the graphics card above its normal power limit', () => {
    const g = parseNvidiaSmi(SMI);
    expect(safeGpuLimit(400, g)).toBe(360); // the card allows 400 W: Alton doesn't
    expect(safeGpuLimit(100, g)).toBe(250); // not below the card's own minimum
    expect(safeGpuLimit(300, g)).toBe(300);
    expect(safeGpuLimit(Number.NaN, g)).toBeNull();
    expect(gpuLimitFor('silent', g)).toBe(270);
    expect(gpuLimitFor('turbo', g)).toBe(360);
    expect(gpuLimitFor('balanced', g)).toBe(360);
  });

  it('knows the current mode', () => {
    const plans = parsePowerPlans(LIST);
    const g = parseNvidiaSmi(SMI);
    // High performance is active but Ultimate is this PC's turbo plan: a custom mix.
    expect(currentMode(plans, g)).toBeNull();
    const ultimate = plans.map((p) => ({ ...p, active: /ultimate/i.test(p.name) }));
    expect(currentMode(ultimate, g)).toBe('turbo');
    const saver = plans.map((p) => ({ ...p, active: p.name === 'Power saver' }));
    expect(currentMode(saver, g ? { ...g, limitW: 270 } : null)).toBe('silent');
    const balancedLow = plans.map((p) => ({ ...p, active: p.name === 'Balanced' }));
    expect(currentMode(balancedLow, g ? { ...g, limitW: 270 } : null)).toBeNull();
  });

  it('says plainly what this PC can’t do', () => {
    const list = unsupportedFeatures({ gpu: parseNvidiaSmi(SMI), laptop: false });
    expect(list.join(' ')).toMatch(/fan speeds and fan curves/);
    expect(list.join(' ')).toMatch(/CPU temperature/);
    expect(list.join(' ')).toMatch(/Overclocking: not offered/);
    expect(list.join(' ')).toMatch(/desktop/);
  });
});

describe('Engine Room changes', () => {
  function pc(active = 'High performance', limit = 360) {
    const calls: string[][] = [];
    const run = vi.fn(async (file: string, args: string[]) => {
      calls.push([file, ...args]);
      if (file === 'nvidia-smi') return SMI.replace(' 360.00, 360.00,', ` ${limit}.00, 360.00,`);
      return LIST.replace(' *', '').replace(`(${active})`, `(${active}) *`);
    });
    const elevated = vi.fn<(script: string) => Promise<void>>(async () => undefined);
    return { hw: new Hardware({ run, elevated }), calls, elevated };
  }

  it('silent: power saver plan, and the GPU limit lowered through one Windows prompt', async () => {
    const { hw, calls, elevated } = pc();
    expect(await hw.setMode('silent')).toBe(
      'Silent mode: power plan Power saver, graphics card at 270 W.',
    );
    expect(calls).toContainEqual([
      'powercfg',
      '/setactive',
      'a1841308-3541-4fab-bc81-f71556f20b4a',
    ]);
    expect(elevated.mock.calls).toEqual([['& nvidia-smi -pl 270']]);
  });

  it('turbo needs no prompt when the GPU is already at its normal limit', async () => {
    const { hw, elevated } = pc();
    await hw.setMode('turbo');
    expect(elevated).not.toHaveBeenCalled();
    const low = pc('Power saver', 270);
    await low.hw.setMode('turbo');
    expect(low.elevated.mock.calls).toEqual([['& nvidia-smi -pl 360']]);
  });

  it('the GPU limit command only ever holds a clamped number', async () => {
    const { hw, elevated } = pc();
    await hw.setGpuLimit(999);
    expect(await hw.setGpuLimit(250)).toMatch(/limited to 250 W/);
    expect(elevated.mock.calls.flat()).toEqual(['& nvidia-smi -pl 250']);
    // 999 → 360, which it already was: nothing to do, no prompt.
  });

  it('the tool understands everyday words and refuses nonsense', async () => {
    const { hw } = pc();
    expect(await hw.tool({ action: 'mode', mode: 'make the fans quiet' })).toMatchObject({
      result: expect.stringMatching(/^Silent mode/),
    });
    expect(await hw.tool({ action: 'mode', mode: 'banana' })).toEqual({
      error: 'Modes are silent, balanced and turbo.',
    });
    expect(await hw.tool({ action: 'status' })).toMatchObject({ plan: 'High performance' });
  });

  it('outside content can’t change performance without asking', () => {
    expect(riskyTool('pc_performance', { action: 'status' })).toBeNull();
    expect(riskyTool('pc_performance', { action: 'mode', mode: 'turbo' })).toMatch(/performance/);
    expect(riskyTool('pc_performance', { action: 'gpu_power', watts: 250 })).toMatch(/graphics/);
  });
});
