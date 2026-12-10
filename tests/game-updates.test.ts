import { describe, expect, it } from 'vitest';
import type { LibraryGame } from '@shared/game-library';
import { updatedToWarn } from '@shared/game-updates';

const game = (o: Partial<LibraryGame>): LibraryGame =>
  ({
    key: 'steam:1',
    status: 'installed',
    version: 'build 2',
    updatedAt: 1000,
    ...o,
  }) as LibraryGame;

describe('game updates', () => {
  it('warns once per new version, and only about a recent one', () => {
    expect(updatedToWarn([game({})], {}, 2000)).toHaveLength(1);
    expect(updatedToWarn([game({})], { 'steam:1': 'build 2' }, 2000)).toEqual([]);
    expect(
      updatedToWarn([game({ version: 'build 3' })], { 'steam:1': 'build 2' }, 2000),
    ).toHaveLength(1);
    expect(updatedToWarn([game({})], {}, 1000 + 8 * 24 * 3600_000)).toEqual([]);
    expect(updatedToWarn([game({ updatedAt: undefined })], {}, 2000)).toEqual([]);
  });
});
