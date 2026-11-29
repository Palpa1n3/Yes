import { describe, expect, it } from 'vitest';
import { SPECIALISTS, noteTitle, pickSpecialist } from '@shared/specialists';

describe('specialised background agents', () => {
  it('picks the specialist from the wording', () => {
    const pick = (g: string) => pickSpecialist(g).id;
    expect(pick('cheapest PS5 on eBay with free postage')).toBe('shopper');
    expect(pick('best price for a Steam Deck under £300')).toBe('shopper');
    expect(pick('plan a weekend in Cardiff for two')).toBe('planner');
    expect(pick('an itinerary for 3 days in Rome')).toBe('planner');
    expect(pick('is it true that bananas are radioactive?')).toBe('checker');
    expect(pick('fact check: the Great Wall is visible from space')).toBe('checker');
    expect(pick('write an email to my landlord about the boiler')).toBe('writer');
    expect(pick('draft a cover letter for a warehouse job')).toBe('writer');
    expect(pick('how do heat pumps work')).toBe('researcher');
    // Project runs keep their specialist from the goal.
    expect(pick('Project day 2 of 7: Watch PS5 prices on eBay')).toBe('shopper');
  });

  it('a named specialist wins; an unknown name falls back to the wording', () => {
    expect(pickSpecialist('how do heat pumps work', 'writer').id).toBe('writer');
    expect(pickSpecialist('cheapest PS5', 'nonsense').id).toBe('shopper');
  });

  it('only the writer works without the web, and none of them buys, books or sends', () => {
    expect(
      Object.values(SPECIALISTS)
        .filter((s) => !s.web)
        .map((s) => s.id),
    ).toEqual(['writer']);
    expect(SPECIALISTS.shopper.prompt('a PS5')).toMatch(/Don't buy or contact anyone/);
    expect(SPECIALISTS.planner.prompt('a trip')).toMatch(/Don't book anything/);
    expect(SPECIALISTS.writer.about).toMatch(/Never sends anything/);
    for (const s of Object.values(SPECIALISTS)) expect(s.prompt('GOAL')).toContain('GOAL');
  });
});

describe('Notes titles', () => {
  it('names the specialist once', () => {
    expect(noteTitle('Fact check', 'Fact-check: Is the Great Wall visible from space?')).toBe(
      'Fact check: Is the Great Wall visible from space?',
    );
    expect(noteTitle('Shopping', 'cheapest Switch OLED')).toBe('Shopping: cheapest Switch OLED');
    expect(noteTitle('Plan', 'Plan: a weekend in Cardiff')).toBe('Plan: a weekend in Cardiff');
    expect(noteTitle('Plan', 'Planning: a trip')).toBe('Plan: Planning: a trip');
  });
});
