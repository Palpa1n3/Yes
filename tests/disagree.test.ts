import { describe, expect, it } from 'vitest';
import { DISAGREE_RULE, decisionNote } from '@shared/disagree';
import { PRESETS, buildSystemPrompt } from '@shared/personalities';

describe('constructive disagreement', () => {
  it('is a standing rule in every personality', () => {
    for (const p of PRESETS)
      expect(buildSystemPrompt({ ...p, assistantName: 'Alton' })).toContain(DISAGREE_RULE);
    expect(DISAGREE_RULE).toMatch(/say so once/);
    expect(DISAGREE_RULE).toMatch(/respect their decision/);
    expect(DISAGREE_RULE).toMatch(/don't bring it up again/);
  });

  it('spots decisions and plans, and the ones with real stakes', () => {
    expect(decisionNote("I'm going to buy a £1,200 gaming laptop on my credit card")).toMatch(
      /^This is a decision with real stakes/,
    );
    expect(decisionNote('should I quit my job to stream full time?')).toMatch(/real stakes/);
    expect(decisionNote("I'll just turn off Defender, it's annoying")).toMatch(/real stakes/);
    expect(decisionNote('thinking of getting a blue phone case')).toMatch(
      /^This is a decision or plan/,
    );
    expect(decisionNote('is it worth it to upgrade to Windows 11 Pro?')).toMatch(
      /decision or plan/,
    );
    expect(decisionNote('what time is it')).toBeNull();
    expect(decisionNote('set a timer for 10 minutes')).toBeNull();
  });
});
