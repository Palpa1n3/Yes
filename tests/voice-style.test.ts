import { describe, expect, it } from 'vitest';
import { fishProsody, voiceStyle } from '@shared/voice-style';

describe('how Alton’s voice sounds for each reply', () => {
  it('follows the reply’s tone', () => {
    expect(voiceStyle({ reply: 'neutral' })).toEqual({ rate: 1.02, pitch: 1, volume: 1 });
    expect(voiceStyle({ reply: 'excited' })).toEqual({ rate: 1.06, pitch: 1.08, volume: 1 });
    expect(voiceStyle({ reply: 'sorry' })).toEqual({ rate: 0.97, pitch: 0.94, volume: 1 });
    expect(voiceStyle({ reply: 'question' }).pitch).toBe(1.03);
  });

  it('the user’s mood comes first: calm for serious things and frustration, softer at night', () => {
    // An excited-sounding reply to something serious stays calm and slow.
    expect(voiceStyle({ reply: 'excited', user: 'serious' })).toEqual({
      rate: 0.93,
      pitch: 0.97,
      volume: 0.9,
    });
    expect(voiceStyle({ reply: 'excited', user: 'frustrated' })).toEqual({
      rate: 1,
      pitch: 1,
      volume: 1,
    });
    expect(voiceStyle({ reply: 'neutral', user: 'playful' })).toEqual({
      rate: 1.05,
      pitch: 1.03,
      volume: 1,
    });
    expect(voiceStyle({ reply: 'excited', user: 'late' })).toEqual({
      rate: 0.97,
      pitch: 1.02,
      volume: 0.7,
    });
    // Whispering mode always wins on loudness.
    expect(voiceStyle({ reply: 'excited', whisper: true })).toMatchObject({
      rate: 0.94,
      volume: 0.35,
    });
  });

  it('turns it into Fish Audio’s speed and volume, normal staying normal', () => {
    expect(fishProsody(voiceStyle({ reply: 'neutral' }))).toEqual({ speed: 1, volume: 0 });
    expect(fishProsody(voiceStyle({ reply: 'neutral', user: 'serious' }))).toEqual({
      speed: 0.91,
      volume: -0.9,
    });
    expect(fishProsody(voiceStyle({ reply: 'neutral', whisper: true }))).toEqual({
      speed: 0.92,
      volume: -9.1,
    });
  });
});
