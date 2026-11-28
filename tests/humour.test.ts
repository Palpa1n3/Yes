import { describe, expect, it } from 'vitest';
import { messageBrief } from '@shared/brain';
import { humourFor, humourNote, readMood } from '@shared/humour';

describe('humour that fits the moment', () => {
  it('reads the mood of a message', () => {
    expect(readMood('My nan passed away this morning', 14)).toBe('serious');
    expect(readMood("I can't pay my rent this month", 14)).toBe('serious');
    expect(readMood('lost all my photos after the update', 14)).toBe('serious');
    expect(readMood('ugh it still doesnt work', 14)).toBe('frustrated');
    expect(readMood('WHY IS THIS BROKEN AGAIN', 14)).toBe('frustrated');
    expect(readMood('it keeps crashing!!', 14)).toBe('frustrated');
    expect(readMood('haha you would say that 😂', 14)).toBe('playful');
    expect(readMood('what time is it', 2)).toBe('late');
    expect(readMood('what time is it', 14)).toBe('normal');
    // Serious wins over playful.
    expect(readMood('lol my dad is in hospital again', 14)).toBe('serious');
  });

  it('treats the humour setting as a ceiling', () => {
    expect(humourFor('serious', 3)).toBe(0);
    expect(humourFor('frustrated', 3)).toBe(1);
    expect(humourFor('frustrated', 0)).toBe(0);
    expect(humourFor('playful', 2)).toBe(3);
    expect(humourFor('playful', 0)).toBe(0); // "never joke" stays never
    expect(humourFor('late', 2)).toBe(1);
    expect(humourFor('normal', 2)).toBe(2);
  });

  it('adds a note for the message only when the mood changes things', () => {
    expect(humourNote('My nan passed away', 2, 14)).toMatch(
      /^This message is about something serious: no jokes/,
    );
    expect(humourNote('ugh not working', 2, 14)).toMatch(
      /no sarcasm or teasing \(at most one light, warm remark\)/,
    );
    expect(humourNote('ugh not working', 0, 14)).toMatch(/no sarcasm or teasing\. Acknowledge/);
    expect(humourNote('haha nice', 1, 14)).toMatch(/joking around/);
    expect(humourNote('haha nice', 3, 14)).toBeNull(); // already at the most
    expect(humourNote('set a timer', 2, 14)).toBeNull();
  });

  it('comes with the message in the central engine', () => {
    const model = {
      chosen: 'claude-haiku-5-5' as const,
      auto: false,
      top: 'claude-sonnet-5-5' as const,
      saver: false,
    };
    expect(
      messageBrief({ text: 'my dog died', model, humour: { base: 2, hour: 14 } }).notes,
    ).toEqual([expect.stringMatching(/something serious/)]);
    expect(messageBrief({ text: 'my dog died', model }).notes).toEqual([]);
  });
});
