import { describe, expect, it } from 'vitest';
import {
  commandFor,
  describeLightSetting,
  findRivals,
  lightsResult,
  parseScQc,
  parseScQuery,
  sanitizeLightSetting,
  settingFromCommand,
  startupTypeFor,
  stillApplied,
  tasklistNames,
} from '@shared/lights';
import { sanitizeSettings } from '@shared/settings';

describe('remembered lighting', () => {
  it('keeps only valid settings', () => {
    expect(
      sanitizeLightSetting({ action: 'color', color: 'purple', brightness: 250, at: 5 }),
    ).toEqual({ action: 'color', color: '#8000ff', brightness: 100, device: '', at: 5 });
    expect(sanitizeLightSetting({ action: 'color', color: 'not a colour' })).toBeNull();
    expect(sanitizeLightSetting({ action: 'effect', effect: '  ' })).toBeNull();
    expect(sanitizeLightSetting({ action: 'explode' })).toBeNull();
    expect(sanitizeLightSetting('off')).toBeNull();
    expect(sanitizeLightSetting({ action: 'off', device: 'RAM', at: 9 })).toEqual({
      action: 'off',
      device: 'RAM',
      at: 9,
    });
  });

  it('remembers what each command set', () => {
    const now = 100;
    expect(settingFromCommand({ action: 'color', color: 'red' }, null, now)).toMatchObject({
      action: 'color',
      color: '#ff0000',
      brightness: 100,
    });
    const purple = settingFromCommand(
      { action: 'color', color: '#8000ff', brightness: 40 },
      null,
      now,
    );
    // A brightness change keeps the colour.
    expect(settingFromCommand({ action: 'brightness', brightness: 70 }, purple, now)).toMatchObject(
      {
        action: 'color',
        color: '#8000ff',
        brightness: 70,
      },
    );
    // A new colour keeps the brightness.
    expect(settingFromCommand({ action: 'color', color: 'blue' }, purple, now)).toMatchObject({
      color: '#0000ff',
      brightness: 40,
    });
    expect(settingFromCommand({ action: 'effect', effect: 'Rainbow' }, purple, now)).toMatchObject({
      action: 'effect',
      effect: 'Rainbow',
    });
    expect(settingFromCommand({ action: 'off' }, purple, now)).toMatchObject({ action: 'off' });
    // Plain "on" with nothing remembered: nothing new to remember (back to how they were).
    expect(settingFromCommand({ action: 'on' }, null, now)).toBeNull();
    expect(settingFromCommand({ action: 'devices' }, purple, now)).toBeNull();
  });

  it('turns a setting back into a command, and into words', () => {
    const s = sanitizeLightSetting({ action: 'color', color: 'purple', brightness: 60, at: 1 });
    expect(s && commandFor(s)).toEqual({
      action: 'color',
      color: '#8000ff',
      brightness: 60,
      device: '',
    });
    expect(describeLightSetting(s)).toBe('Purple at 60%');
    expect(
      describeLightSetting(sanitizeLightSetting({ action: 'effect', effect: 'Rainbow' })),
    ).toBe('Rainbow');
    expect(describeLightSetting({ action: 'off', device: 'RAM', at: 1 })).toBe('Off (RAM)');
    expect(describeLightSetting(null)).toBe('Nothing yet');
  });

  it('is stored in settings safely', () => {
    const s = sanitizeSettings({
      lightsLast: { action: 'color', color: 'teal', brightness: 50 },
      lightsPriority: 'yes',
      lightsAsusStart: 'sometimes',
    });
    expect(s.lightsLast).toMatchObject({ action: 'color', color: '#00b3a4', brightness: 50 });
    expect(s.lightsPriority).toBe(false);
    expect(s.lightsAsusStart).toBe('auto');
  });
});

describe('other lighting software', () => {
  it('reads process names from tasklist', () => {
    const out =
      '"System Idle Process","0","Services","0","8 K"\r\n"LightingService.exe","7816","Services","0","20,000 K"\r\n"AacAmbientLighting.exe","25296","Console","1","9,000 K"\r\n';
    const names = tasklistNames(out);
    expect(names).toEqual(['System Idle Process', 'LightingService.exe', 'AacAmbientLighting.exe']);
    expect(findRivals(names).map((r) => r.name)).toEqual([
      'ASUS Aura lighting service',
      'ASUS ambient lighting',
    ]);
    expect(findRivals(names).every((r) => r.pausable)).toBe(true);
    expect(findRivals(['iCUE.exe', 'explorer.exe']).map((r) => [r.name, !!r.pausable])).toEqual([
      ['Corsair iCUE', false],
    ]);
    // Fan control and Armoury Crate's main service are never treated as lighting.
    expect(findRivals(['AsusFanControlService.exe', 'ArmouryCrate.Service.exe'])).toEqual([]);
  });

  it('reads the Windows service state and start mode', () => {
    expect(
      parseScQuery('SERVICE_NAME: LightingService\r\n        STATE              : 4  RUNNING\r\n'),
    ).toBe('running');
    expect(parseScQuery('        STATE              : 1  STOPPED\r\n')).toBe('stopped');
    expect(
      parseScQuery(
        '[SC] EnumQueryServicesStatus:OpenService FAILED 1060:\r\n\r\nThe specified service does not exist as an installed service.',
      ),
    ).toBe('missing');
    expect(parseScQc('        START_TYPE         : 2   AUTO_START\r\n')).toBe('auto');
    expect(parseScQc('        START_TYPE         : 2   AUTO_START  (DELAYED)\r\n')).toBe('auto');
    expect(parseScQc('        START_TYPE         : 3   DEMAND_START\r\n')).toBe('manual');
    expect(parseScQc('        START_TYPE         : 4   DISABLED\r\n')).toBe('disabled');
    expect(parseScQc('')).toBe('unknown');
    expect(startupTypeFor('auto')).toBe('Automatic');
    expect(startupTypeFor('unknown')).toBe('Automatic');
    expect(startupTypeFor('manual')).toBe('Manual');
    expect(startupTypeFor('disabled')).toBe('Disabled');
  });

  it('turns tool results into tab messages', () => {
    expect(lightsResult({ error: 'No' })).toEqual({ ok: false, message: 'No' });
    expect(lightsResult({ result: 'Set.', note: 'iCUE is running.' })).toEqual({
      ok: true,
      message: 'Set.',
      note: 'iCUE is running.',
    });
    expect(lightsResult(undefined)).toEqual({ ok: true, message: 'Done.' });
  });
});

describe('keeping the lighting', () => {
  const board = (active: string) => [
    {
      name: 'ASUS TUF GAMING B850-PLUS WIFI',
      type: 'Motherboard',
      active,
      modes: ['Direct', 'Off', 'Static', 'Breathing', 'Rainbow', 'Spectrum Cycle'],
    },
  ];
  it('notices when something changed the lights back', () => {
    const colour = { action: 'color' as const, color: '#8000ff', brightness: 100, at: 1 };
    expect(stillApplied(colour, board('Direct'))).toBe(true);
    expect(stillApplied(colour, board('Spectrum Cycle'))).toBe(false);
    const off = { action: 'off' as const, at: 1 };
    expect(stillApplied(off, board('Off'))).toBe(true);
    expect(stillApplied(off, board('Rainbow'))).toBe(false);
    const rainbow = { action: 'effect' as const, effect: 'Rainbow', at: 1 };
    expect(stillApplied(rainbow, board('Rainbow'))).toBe(true);
    expect(stillApplied(rainbow, board('Direct'))).toBe(false);
  });
});
