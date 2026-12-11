import { describe, expect, it } from 'vitest';
import { addOutcome, oftenFailing, type Outcomes } from '@shared/tool-outcomes';

describe('tool outcomes', () => {
  it('counts failures and lists only tools that keep failing', () => {
    let all: Outcomes = {};
    for (const ok of [true, false, false]) all = addOutcome(all, 'play_on_spotify', ok, 'no', 5);
    for (const ok of [true, true, true, false]) all = addOutcome(all, 'set_timer', ok, 'x', 5);
    all = addOutcome(all, 'launch_app', false, 'once', 5);
    expect(oftenFailing(all).map((r) => r.tool)).toEqual(['play_on_spotify']);
    expect(all['play_on_spotify']).toMatchObject({ used: 3, failed: 2, lastError: 'no' });
  });

  it('copes with a tool named like something built in', () => {
    expect(addOutcome({}, 'constructor', true, '', 1)['constructor']).toEqual({
      used: 1,
      failed: 0,
    });
  });
});
