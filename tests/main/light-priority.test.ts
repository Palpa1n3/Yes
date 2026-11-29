import { describe, expect, it, vi } from 'vitest';
import type { StartMode } from '@shared/lights';
import { LightPriority } from '../../src/main/services/light-priority';

/** A fake Windows: the ASUS lighting service and which processes run. */
function fakePc(o: { service?: 'RUNNING' | 'STOPPED' | null; start?: string; ambient?: boolean }) {
  const calls: string[][] = [];
  const run = vi.fn(async (file: string, args: string[]) => {
    calls.push([file, ...args]);
    if (file === 'sc' && args[0] === 'query')
      return o.service === null
        ? '[SC] OpenService FAILED 1060:\r\nThe specified service does not exist as an installed service.'
        : `        STATE              : 4  ${o.service ?? 'RUNNING'}\r\n`;
    if (file === 'sc' && args[0] === 'qc')
      return o.service === null
        ? ''
        : `        START_TYPE         : 2   ${o.start ?? 'AUTO_START'}\r\n`;
    if (file === 'tasklist')
      return `"explorer.exe","1","Console","1","1 K"\r\n${o.ambient ? '"AacAmbientLighting.exe","2","Console","1","1 K"\r\n' : ''}`;
    if (file === 'taskkill') o.ambient = false;
    return '';
  });
  return { run, calls };
}

function make(
  o: Parameters<typeof fakePc>[0],
  given?: ReturnType<typeof vi.fn<(script: string) => Promise<void>>>,
) {
  // Like Windows: the admin script really stops/starts the service and changes its start type.
  const elevated =
    given ??
    vi.fn<(script: string) => Promise<void>>(async (script) => {
      if (script.includes('Stop-Service')) o.service = 'STOPPED';
      if (script.includes('StartupType Manual')) o.start = 'DEMAND_START';
      if (script.includes('StartupType Automatic')) o.start = 'AUTO_START';
      if (script.includes('StartupType Disabled')) o.start = 'DISABLED';
      if (script.includes('Start-Service')) o.service = 'RUNNING';
    });
  const pc = fakePc(o);
  const state: { on: boolean; start: StartMode } = { on: false, start: 'auto' };
  const save = vi.fn((on: boolean, s?: StartMode) => {
    state.on = on;
    if (s) state.start = s;
  });
  const p = new LightPriority({
    isOn: () => state.on,
    save,
    savedStart: () => state.start,
    run: pc.run,
    elevated,
    platform: 'win32',
  });
  return { p, pc, save, state, elevated };
}

describe('Alton priority over the lights', () => {
  it('pauses only ASUS lighting (one admin prompt) and closes the ambient app', async () => {
    const { p, pc, save, elevated, state } = make({ service: 'RUNNING', ambient: true });
    const msg = await p.take();
    expect(elevated).toHaveBeenCalledTimes(1);
    const script = elevated.mock.calls[0]?.[0] ?? '';
    expect(script).toContain("$s = 'LightingService'");
    expect(script).toContain('Set-Service -Name $s -StartupType Manual');
    expect(script).toContain('Stop-Service -Name $s -Force');
    // Never fan control or Armoury Crate's main service.
    expect(script).not.toMatch(/Fan|ArmouryCrate/i);
    expect(pc.calls).toContainEqual(['taskkill', '/im', 'AacAmbientLighting.exe', '/f']);
    expect(save).toHaveBeenCalledWith(true, 'auto');
    expect(state.on).toBe(true);
    expect(msg).toMatch(/paused ASUS’s Aura lighting service .* and closed ASUS ambient lighting/);
  });

  it('hands back exactly as it was', async () => {
    const { p, elevated, state } = make({ service: 'RUNNING', start: 'AUTO_START' });
    await p.take();
    // Now the service is stopped and set to manual; taking again keeps the original start mode.
    const after = make({ service: 'STOPPED', start: 'DEMAND_START' });
    after.state.on = true;
    after.state.start = 'auto';
    await after.p.take();
    expect(after.state.start).toBe('auto');
    await after.p.giveBack();
    const script = after.elevated.mock.calls.at(-1)?.[0] ?? '';
    expect(script).toContain('Set-Service -Name $s -StartupType Automatic');
    expect(script).toContain('Start-Service -Name $s');
    expect(after.state.on).toBe(false);
    expect(elevated).toHaveBeenCalledTimes(1);
    expect(state.on).toBe(true);
  });

  it('a service that was disabled stays disabled on hand-back', async () => {
    const { p, elevated, state } = make({ service: 'STOPPED', start: 'DISABLED' });
    state.on = true;
    state.start = 'disabled';
    await p.giveBack();
    const script = elevated.mock.calls.at(-1)?.[0] ?? '';
    expect(script).toContain('-StartupType Disabled');
    expect(script).not.toContain('Start-Service');
  });

  it('changes nothing when the user says no at the Windows prompt', async () => {
    const no = vi.fn(async () => {
      throw new Error('You said no at the Windows prompt, so nothing changed.');
    });
    const { p, save, state } = make({ service: 'RUNNING' }, no);
    await expect(p.take()).rejects.toThrow(/said no/);
    expect(save).not.toHaveBeenCalled();
    expect(state.on).toBe(false);
  });

  it('needs no admin prompt when ASUS lighting isn’t installed', async () => {
    const { p, elevated, state } = make({ service: null, ambient: false });
    const s = await p.status();
    expect(s.asusService).toBe('missing');
    expect(await p.take()).toMatch(/no ASUS lighting software was running/);
    expect(elevated).not.toHaveBeenCalled();
    expect(state.on).toBe(true);
  });

  it('reports other lighting apps it can’t pause', async () => {
    const { p, pc } = make({ service: 'STOPPED', start: 'DEMAND_START' });
    pc.run.mockImplementation(async (file: string, args: string[]) => {
      if (file === 'tasklist') return '"iCUE.exe","5","Console","1","1 K"\r\n';
      if (file === 'sc' && args[0] === 'query') return 'STATE : 1  STOPPED';
      return 'START_TYPE : 3   DEMAND_START';
    });
    const s = await p.status();
    expect(s).toMatchObject({
      asusService: 'stopped',
      asusStart: 'manual',
      others: ['Corsair iCUE'],
    });
  });

  it('the admin script stops first and stops at the first error (no half-done change)', async () => {
    const { p, elevated } = make({ service: 'RUNNING', start: 'AUTO_START' });
    await p.take();
    const script = elevated.mock.calls[0]?.[0] ?? '';
    expect(script.startsWith("$ErrorActionPreference = 'Stop'")).toBe(true);
    expect(script.indexOf('Stop-Service')).toBeLessThan(script.indexOf('StartupType Manual'));
  });

  it('doesn’t claim priority when the service is still running afterwards', async () => {
    const stubborn = vi.fn<(script: string) => Promise<void>>(async () => undefined);
    const { p, state } = make({ service: 'RUNNING', start: 'AUTO_START' }, stubborn);
    await expect(p.take()).rejects.toThrow(/still running, so Alton doesn’t have priority yet/);
    expect(state.on).toBe(false);
  });

  it('a half-done earlier attempt isn’t saved as the original start mode (owner’s case)', async () => {
    // Found stopped and set to start by hand, without Alton holding priority.
    const { p, state, elevated } = make({ service: 'STOPPED', start: 'DEMAND_START' });
    state.start = 'auto';
    await p.take();
    expect(state).toEqual({ on: true, start: 'unknown' });
    expect(elevated).not.toHaveBeenCalled();
    // Handing back goes to ASUS's normal automatic start, and starts it.
    await p.giveBack();
    const script = elevated.mock.calls.at(-1)?.[0] ?? '';
    expect(script).toContain('StartupType Automatic');
    expect(script).toContain('Start-Service');
  });

  it('a saved "manual" (from the old bug) still hands back as automatic', async () => {
    const { p, state, elevated } = make({ service: 'STOPPED', start: 'DEMAND_START' });
    state.on = true;
    state.start = 'manual';
    expect(await p.giveBack()).toMatch(/running again/);
    expect(elevated.mock.calls.at(-1)?.[0]).toContain('StartupType Automatic');
  });
});
