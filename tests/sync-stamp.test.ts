import { describe, expect, it } from 'vitest';
import { syncStamp } from '@shared/sync-stamp';

describe('sync stamp', () => {
  it('stays the same until something changes', () => {
    const records = [['shifts:a', 1]];
    expect(syncStamp([records])).toBe(syncStamp([[['shifts:a', 1]]]));
    expect(syncStamp([records])).not.toBe(syncStamp([[['shifts:a', 2]]]));
  });
});
