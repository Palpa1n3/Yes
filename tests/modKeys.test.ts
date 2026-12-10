import { describe, expect, it } from 'vitest';
import { cleanModKey } from '@shared/mod-keys';

describe('mod keys', () => {
  it('accepts a CurseForge key and trims it', () => {
    const k = 'x'.repeat(60);
    expect(cleanModKey('curseforge', `  ${k} `, '')).toEqual({ key: k, path: '' });
    expect(typeof cleanModKey('curseforge', 'short', '')).toBe('string');
  });

  it('sends a mod.io key only to mod.io', () => {
    const k = 'a1'.repeat(16);
    expect(cleanModKey('modio', k, 'https://u-1234.modapi.io/v1/')).toEqual({
      key: k,
      path: 'https://u-1234.modapi.io/v1',
    });
    for (const bad of ['', 'https://evil.example/v1', 'https://u-1.modapi.io.evil.com/v1'])
      expect(typeof cleanModKey('modio', k, bad)).toBe('string');
  });
});
