import { describe, expect, it } from 'vitest';
import { DEFAULT_PERSONALITY, sanitizePersonality } from '@shared/personalities';
import { profileChanges, profilePatch, threeWay, type Profile } from '@shared/profile-sync';

const base: Profile = { userName: 'Sam', name: 'Alton', personality: DEFAULT_PERSONALITY };
const funny = { ...DEFAULT_PERSONALITY, humour: 3 as const };

describe('your preferences, the same on both', () => {
  it('takes whichever side changed, and the PC’s when both did', () => {
    expect(threeWay('a', 'a', 'b')).toBe('b');
    expect(threeWay('c', 'a', 'a')).toBe('c');
    expect(threeWay('c', 'a', 'b')).toBe('b');
    expect(threeWay('c', undefined, 'b')).toBe('b');
  });

  it('sends only what the phone changed, and not its own personality when unmatched', () => {
    expect(profileChanges({ ...base }, base, true)).toBeNull();
    const mine = { userName: 'Samuel', name: 'Jeeves', personality: funny };
    expect(Object.keys(profileChanges(mine, base, true) ?? {})).toEqual([
      'userName',
      'name',
      'personality',
    ]);
    expect(Object.keys(profileChanges(mine, base, false) ?? {})).toEqual(['userName']);
    expect(profileChanges(mine, null, true)).toBeNull();
  });

  it('changes the PC only where the PC hadn’t changed too', () => {
    const sent = profileChanges(
      { userName: 'Samuel', name: 'Jeeves', personality: funny },
      base,
      true,
    );
    expect(profilePatch(base, sent)).toEqual({
      userName: 'Samuel',
      assistantName: 'Jeeves',
      personality: sanitizePersonality(funny),
    });
    expect(profilePatch({ ...base, name: 'Friday' }, sent).assistantName).toBeUndefined();
    expect(profilePatch(base, 'rubbish')).toEqual({});
  });
});
