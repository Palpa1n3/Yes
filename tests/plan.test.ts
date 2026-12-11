import { describe, expect, it } from 'vitest';
import { readPlan } from '@shared/plan';

describe('chat plans', () => {
  it('accepts steps that wait only for earlier ones', () => {
    expect(readPlan([{ topic: 'a' }, { topic: 'b', after: 1 }])).toEqual({
      steps: [{ topic: 'a' }, { topic: 'b', after: 1 }],
    });
  });

  it('refuses one step, too many, empty topics and waiting on itself or later steps', () => {
    expect('error' in readPlan([{ topic: 'a' }])).toBe(true);
    expect('error' in readPlan(Array.from({ length: 6 }, () => ({ topic: 'x' })))).toBe(true);
    expect('error' in readPlan([{ topic: 'a' }, { topic: ' ' }])).toBe(true);
    expect('error' in readPlan([{ topic: 'a', after: 1 }, { topic: 'b' }])).toBe(true);
    expect('error' in readPlan([{ topic: 'a' }, { topic: 'b', after: 2 }])).toBe(true);
    expect('error' in readPlan('nope')).toBe(true);
  });
});
