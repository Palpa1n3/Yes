import { describe, expect, it } from 'vitest';
import { groupTasks, isHelperOf, type ProcSample } from '@shared/tasks';
import { parseSample } from '../../src/main/services/win-processes';

const p = (o: Partial<ProcSample> & { name: string }): ProcSample => ({
  pid: Math.floor(Math.random() * 1e6) + 1,
  cpuSec: 0,
  mem: 100,
  session: 1,
  ...o,
});
const group = (list: ProcSample[]) => groupTasks([], list, 0, 16, () => false);
const find = (list: ReturnType<typeof group>, name: string) =>
  list.find((t) => t.name.toLowerCase() === name.toLowerCase());

describe('Tasks tab: what was missing or misplaced (from the owner’s PC, 29 Nov 2026)', () => {
  it('reads session and window title; admin processes get CPU time', () => {
    const json = JSON.stringify([
      { i: 4, n: 'steamwebhelper', c: 12.5, m: 1000, w: 1, r: 1, s: 1, t: 'Steam' },
      { i: 5, n: 'LightingService', c: 3.25, m: 500, w: 0, r: 1, s: 0, t: null },
    ]);
    expect(parseSample(json)).toEqual([
      {
        pid: 4,
        name: 'steamwebhelper',
        cpuSec: 12.5,
        mem: 1000,
        window: true,
        responding: true,
        session: 1,
        title: 'Steam',
      },
      {
        pid: 5,
        name: 'LightingService',
        cpuSec: 3.25,
        mem: 500,
        window: false,
        responding: true,
        session: 0,
      },
    ]);
  });

  it('groups helpers under their app (Steam was split in two)', () => {
    const list = group([
      p({ name: 'steam', window: false }),
      p({ name: 'steamwebhelper', window: true, title: 'Steam' }),
      p({ name: 'steamwebhelper', window: false }),
      p({ name: 'SteamService', session: 0 }),
      p({ name: 'XboxPcApp', window: true, title: 'XBOX' }),
      p({ name: 'XboxPcAppFT' }),
      p({ name: 'ArmouryCrate', window: true }),
      p({ name: 'ArmouryCrate.Service', session: 0 }),
      p({ name: 'ArmouryCrate.UserSessionHelper' }),
      p({ name: 'opera', window: true }),
      p({ name: 'opera_crashreporter' }),
      p({ name: 'Discord', window: true }),
      p({ name: 'DiscordSystemHelper' }),
    ]);
    const steam = find(list, 'steam');
    expect(steam).toMatchObject({ label: 'Steam', kind: 'app', count: 4 });
    expect(steam?.parts).toEqual(['SteamService', 'steamwebhelper']);
    expect(find(list, 'steamwebhelper')).toBeUndefined();
    expect(find(list, 'XboxPcApp')).toMatchObject({ label: 'Xbox', count: 2 });
    expect(find(list, 'ArmouryCrate')).toMatchObject({ label: 'Armoury Crate', count: 3 });
    expect(find(list, 'opera')?.count).toBe(2);
    expect(find(list, 'Discord')?.count).toBe(2);
    expect(list.map((t) => t.name).sort()).toEqual(
      ['ArmouryCrate', 'Discord', 'opera', 'steam', 'XboxPcApp'].sort(),
    );
  });

  it('never groups unrelated programs that only share the start of a name', () => {
    expect(isHelperOf('codex-windows-sandbox-service', 'code')).toBe(false);
    expect(isHelperOf('msedgewebview2', 'msedge')).toBe(false);
    expect(isHelperOf('RobloxCrashHandler', 'RobloxPlayerBeta')).toBe(false);
    expect(isHelperOf('notepad++', 'notepad')).toBe(true);
    expect(isHelperOf('steamwebhelper', 'steam')).toBe(true);
    expect(isHelperOf('nodejs', 'node')).toBe(false);
    expect(isHelperOf('arcade', 'arc')).toBe(false); // too short to group by
  });

  it('shows a Store app by its name instead of “ApplicationFrameHost”', () => {
    const alone = group([
      p({ name: 'ApplicationFrameHost', window: true, title: 'Calculator' }),
      p({ name: 'CalculatorApp' }),
    ]);
    expect(find(alone, 'ApplicationFrameHost')).toMatchObject({ label: 'Calculator', kind: 'app' });
    // Already listed under its own name (Settings, Armoury Crate): no duplicate row.
    const both = group([
      p({ name: 'ApplicationFrameHost', window: true, title: 'Settings' }),
      p({ name: 'SystemSettings', window: true, title: 'Settings' }),
    ]);
    expect(find(both, 'SystemSettings')).toMatchObject({ label: 'Settings', kind: 'app' });
    expect(find(both, 'ApplicationFrameHost')?.kind).toBe('windows');
  });

  it('keeps your tray apps apart from the PC’s services', () => {
    const list = group([
      p({ name: 'WhatsApp.Root', session: 1 }),
      p({ name: 'tailscale-ipn', session: 1 }),
      p({ name: 'tailscaled', session: 0 }),
      p({ name: 'NortonSvc', session: 0 }),
      p({ name: 'svchost', session: 0 }),
    ]);
    expect(find(list, 'WhatsApp.Root')).toMatchObject({ label: 'WhatsApp', kind: 'background' });
    expect(find(list, 'tailscale-ipn')).toMatchObject({ label: 'Tailscale', kind: 'background' });
    expect(find(list, 'tailscaled')?.kind).toBe('service');
    expect(find(list, 'NortonSvc')?.kind).toBe('service');
    expect(find(list, 'svchost')?.kind).toBe('windows');
  });

  it('counts CPU for processes run as administrator (WMI figures)', () => {
    const before = [{ ...p({ name: 'NortonSvc', session: 0 }), pid: 9, cpuSec: 10 }];
    const after = [{ ...before[0], cpuSec: 12 } as ProcSample];
    const [t] = groupTasks(before, after, 1, 16, () => false);
    expect(t?.cpu).toBe(12.5); // 2 CPU-seconds in 1 s over 16 threads
  });
});
