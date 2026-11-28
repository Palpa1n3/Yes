import { describe, expect, it } from 'vitest';
import { DEFAULT_PERSONALITY, PRESETS, buildSystemPrompt, voiceLine } from '@shared/personalities';

describe('one personality everywhere', () => {
  it('asks every model to keep the same personality on every device', () => {
    for (const p of PRESETS)
      expect(buildSystemPrompt({ ...p, assistantName: 'Alton' })).toContain(
        'Keep this same personality (name, tone, way of addressing the user, humour) whichever AI model is answering and on every device (PC or phone).',
      );
  });

  it('sums the personality up in one line for Agent Mode', () => {
    const p = {
      ...DEFAULT_PERSONALITY,
      assistantName: 'Alton',
      userTitle: 'sir',
      tone: 'warm' as const,
      humour: 0 as const,
    };
    expect(voiceLine(p, 'Jack')).toBe(
      'You are Alton. When you write to the user, be warm and friendly, address them as "sir", with no jokes.',
    );
    expect(voiceLine({ ...p, userTitle: '{name}', humour: 2 }, 'Sam')).toMatch(
      /address them as "Sam", with dry humour when it fits\.$/,
    );
    expect(voiceLine({ ...p, userTitle: '' })).toMatch(/without a form of address/);
  });
});
