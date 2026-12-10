import { describe, expect, it } from 'vitest';
import { explainStartup, parseStartup, recycleChoice, startupChange } from '@shared/pc-checkup';
import { riskyTool } from '@shared/tool-guard';

const list = parseStartup(
  JSON.stringify([
    { n: 'Steam', c: 'steam.exe', e: true, k: 'Run', v: 'Steam' },
    { n: 'Tailscale', c: 'C:\\t\\Tailscale.lnk', e: true, k: 'StartupFolder', v: 'Tailscale.lnk' },
    { n: 'Medal', c: 'medal.exe', e: true, all: true, k: 'Run32' },
    { n: 'Razer A', c: 'a.exe', e: false },
    { n: 'Razer B', c: 'b.exe', e: false },
  ]),
).map(explainStartup);

describe('PC check-up: acting on it', () => {
  const why = (name: string, on = false): string => {
    const r = startupChange(list, name, on);
    return 'error' in r ? r.error : `ok:${r.entry.key}`;
  };

  it('switches only one clear entry, and never one that should stay', () => {
    expect(why('steam')).toBe('ok:Steam');
    expect(why('Tailscale')).toContain('should stay on');
    expect(why('Medal')).toContain('administrator');
    expect(why('razer', true)).toContain('Which one?');
    expect(why('Razer A')).toContain('already off');
    expect(why('Razer A', true)).toBe('ok:Razer A');
    expect(why('nothing')).toContain('matches');
    expect(why('')).toContain('matches');
  });

  it('only bins files the check-up listed', () => {
    const listed = [{ path: 'C:\\Users\\me\\Videos\\a.mp4', size: 5 }];
    expect(recycleChoice(listed, ['c:\\users\\me\\videos\\a.mp4', 'C:\\Windows\\x.dll'])).toEqual({
      files: listed,
      refused: ['C:\\Windows\\x.dll'],
    });
  });

  it('counts both as risky, so instructions in outside content can’t trigger them', () => {
    expect(riskyTool('set_startup_app', {})).toBeTruthy();
    expect(riskyTool('recycle_files', {})).toBeTruthy();
  });
});
