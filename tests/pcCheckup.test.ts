import { describe, expect, it } from 'vitest';
import { explainStartup, optionalStartup, parseStartup, programFile } from '@shared/pc-checkup';

describe('PC check-up: what starts with Windows', () => {
  const raw = JSON.stringify([
    { n: 'Steam', c: '"C:\\Program Files (x86)\\Steam\\steam.exe" -silent', e: true },
    { n: 'Discord', c: 'C:\\Users\\me\\Discord\\Update.exe --token abc', e: false },
    { n: 'SecurityHealth', c: '%windir%\\system32\\SecurityHealthSystray.exe', e: true, all: true },
    { n: 'Thing', c: 'C:\\x\\thing.exe', e: true },
  ]);

  it('reads the list, keeping only the file name of each command', () => {
    const list = parseStartup(raw);
    expect(list.map((x) => x.file)).toEqual([
      'steam.exe',
      'Update.exe',
      'SecurityHealthSystray.exe',
      'thing.exe',
    ]);
    expect(JSON.stringify(list)).not.toContain('abc');
    expect(list[1]?.enabled).toBe(false);
    expect(programFile('C:\\Program Files\\A B\\run me.exe /q')).toBe('run me.exe');
  });

  it('says what each is, and only suggests switching off ones it knows and that are on', () => {
    const list = parseStartup(raw).map(explainStartup);
    expect(list.map((x) => x.advice)).toEqual(['optional', 'optional', 'keep', 'unknown']);
    expect(optionalStartup(list).map((x) => x.name)).toEqual(['Steam']);
  });

  it('copes with nothing, one item, or rubbish', () => {
    expect(parseStartup('')).toEqual([]);
    expect(parseStartup('not json')).toEqual([]);
    expect(parseStartup('{"n":"One","c":"one.exe"}')).toHaveLength(1);
  });
});
