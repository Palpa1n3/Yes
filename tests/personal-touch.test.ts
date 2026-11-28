import { describe, expect, it } from 'vitest';
import { eventDay, followUps, personalNote } from '@shared/personal-touch';

const DAY = 86_400_000;
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).getTime();

describe('following up on what the user mentioned', () => {
  it('works out when a remembered event happened', () => {
    const made = at(2026, 10, 25, 20);
    expect(
      eventDay({ id: 'a', text: 'Jack has a dentist appointment tomorrow at 9', createdAt: made }),
    ).toBe(new Date(2026, 10, 26).getTime());
    expect(eventDay({ id: 'b', text: 'Their driving test is today', createdAt: made })).toBe(
      new Date(2026, 10, 25).getTime(),
    );
    expect(eventDay({ id: 'c', text: 'Interview at Tesco on 27 Nov', createdAt: made })).toBe(
      new Date(2026, 10, 27).getTime(),
    );
    expect(
      eventDay({ id: 'd', text: 'Their favourite colour is blue', createdAt: made }),
    ).toBeNull();
    expect(
      eventDay({ id: 'e', text: 'They like going to the dentist', createdAt: made }),
    ).toBeNull();
  });

  it('asks about things from the last few days, once each, newest first, two at most', () => {
    const now = at(2026, 10, 28, 10);
    const things = [
      { id: 'dentist', text: 'Dentist appointment tomorrow', createdAt: at(2026, 10, 25) }, // 26th
      { id: 'exam', text: 'Maths exam tomorrow', createdAt: at(2026, 10, 26) }, // 27th
      { id: 'party', text: 'Party tonight at Sam’s', createdAt: at(2026, 10, 24) }, // 24th: too long ago
      { id: 'today', text: 'Gig tonight', createdAt: at(2026, 10, 28, 8) }, // today: may not be over
      { id: 'match', text: 'Football match tomorrow', createdAt: at(2026, 10, 26, 9) }, // 27th
    ];
    expect(followUps(things, now, new Set()).map((t) => t.id)).toEqual(['exam', 'match']);
    expect(followUps(things, now, new Set(['exam', 'match'])).map((t) => t.id)).toEqual([
      'dentist',
    ]);
    expect(followUps(things, now + 10 * DAY, new Set())).toEqual([]);
  });

  it('suggests it gently, as an option', () => {
    expect(personalNote([])).toBeNull();
    expect(
      personalNote([{ id: 'x', text: 'Maths exam tomorrow', createdAt: at(2026, 10, 26) }]),
    ).toBe(
      'Personal touch (only if it fits naturally with what they\'re asking; never force it, and keep it to one short line): you could ask how this went: "Maths exam tomorrow" (that was Fri 27 Nov).',
    );
  });
});
