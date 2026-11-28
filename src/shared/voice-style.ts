/** Dynamic voice expression (Phase 5, item 3): how Alton's voice sounds for each reply. The
 *  reply's own tone (excited, sorry, a question) and the user's mood (shared/humour.ts: serious,
 *  frustrated, playful, late at night) set the pace, pitch and loudness, for the Windows voice
 *  and for Fish Audio (speed and volume). Whispering mode always wins on loudness.
 *  Pure; tested in tests/voice-style.test.ts. */
import type { Mood } from './humour';

export type ReplyTone = 'excited' | 'sorry' | 'question' | 'neutral';

export interface VoiceStyle {
  /** Speaking rate (1 = normal). */
  rate: number;
  /** Pitch (1 = normal; Windows voice only). */
  pitch: number;
  /** Loudness, 0–1. */
  volume: number;
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const r2 = (x: number): number => Math.round(x * 100) / 100;

export function voiceStyle(o: { reply: ReplyTone; user?: Mood; whisper?: boolean }): VoiceStyle {
  let rate = 1.02;
  let pitch = 1;
  let volume = 1;
  // The reply's own tone.
  if (o.reply === 'excited') {
    rate = 1.06;
    pitch = 1.08;
  } else if (o.reply === 'sorry') {
    rate = 0.97;
    pitch = 0.94;
  } else if (o.reply === 'question') pitch = 1.03;
  // The user's mood comes first: no bounce when it's serious or they're fed up.
  switch (o.user) {
    case 'serious':
      rate = 0.93;
      pitch = 0.97;
      volume = 0.9;
      break;
    case 'frustrated':
      rate = 1.0;
      pitch = 1;
      break;
    case 'playful':
      rate += 0.03;
      pitch += 0.03;
      break;
    case 'late':
      rate = Math.min(rate, 0.97);
      pitch = Math.min(pitch, 1.02);
      volume = 0.7;
      break;
    default:
      break;
  }
  if (o.whisper) {
    rate = Math.min(rate, 0.94);
    volume = 0.35;
  }
  return {
    rate: r2(clamp(rate, 0.8, 1.2)),
    pitch: r2(clamp(pitch, 0.85, 1.15)),
    volume: r2(clamp(volume, 0.1, 1)),
  };
}

/** Fish Audio's prosody: speed (0.5–2) and volume in dB (0 = as recorded). */
export function fishProsody(s: VoiceStyle): { speed: number; volume: number } {
  const db = s.volume >= 1 ? 0 : 20 * Math.log10(Math.max(0.1, s.volume));
  // Fish's normal pace is 1: measured against the Windows voice's normal rate (1.02).
  return {
    speed: r2(clamp(s.rate / 1.02, 0.8, 1.2)),
    volume: Math.round(clamp(db, -20, 0) * 10) / 10,
  };
}
