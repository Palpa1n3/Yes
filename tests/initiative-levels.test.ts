import { describe, expect, it } from 'vitest';
import {
  COOLDOWN_MS,
  INITIATIVE_LEVELS,
  MIN_GAP_MS,
  cooldownFor,
  initiativeLevel,
  levelAllows,
  minGapFor,
} from '@shared/initiative';
import { sanitizeSettings } from '@shared/settings';

describe('how much Alton offers help', () => {
  it('only important things at level 1, everything from level 2, nothing when off', () => {
    expect(levelAllows('error', 1)).toBe(true);
    expect(levelAllows('email', 1)).toBe(true);
    expect(levelAllows('rain', 1)).toBe(true);
    expect(levelAllows('evening', 1)).toBe(false);
    expect(levelAllows('usual', 1)).toBe(false);
    expect(levelAllows('goal', 1)).toBe(false);
    expect(levelAllows('evening', 2)).toBe(true);
    expect(levelAllows('error', 0)).toBe(false);
  });

  it('spaces suggestions out less at higher levels', () => {
    expect(minGapFor(1)).toBe(60 * 60_000);
    expect(minGapFor(2)).toBe(MIN_GAP_MS);
    expect(minGapFor(3)).toBe(10 * 60_000);
    expect(cooldownFor('memory', 1)).toBe(COOLDOWN_MS.memory * 2);
    expect(cooldownFor('memory', 2)).toBe(COOLDOWN_MS.memory);
    expect(cooldownFor('memory', 3)).toBe(COOLDOWN_MS.memory / 2);
  });

  it('keeps the old on/off choice, and settings only take real levels', () => {
    expect(initiativeLevel({ initiative: false, initiativeLevel: 3 })).toBe(0);
    expect(initiativeLevel({ initiative: true })).toBe(2);
    expect(initiativeLevel({ initiative: true, initiativeLevel: 1 })).toBe(1);
    expect(sanitizeSettings({ initiativeLevel: 3 }).initiativeLevel).toBe(3);
    expect(sanitizeSettings({ initiativeLevel: 9 }).initiativeLevel).toBe(2);
    expect(INITIATIVE_LEVELS.map((l) => l.label)).toEqual([
      'Off',
      'Only important',
      'Normal',
      'Lots',
    ]);
  });
});
