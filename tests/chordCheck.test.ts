import { describe, expect, it } from 'vitest';
import { CHECK_SIZE, StrumWaiter, checkChord, notesIn } from '../src/shared/chord-check';
import { CHORD_NAMES, shapeFrets } from '../src/shared/guitar';

const RATE = 48000;
const OPEN = [40, 45, 50, 55, 59, 64];

/** A made-up strum: each string is its note plus weaker overtones. */
function strum(midis: number[]): Float32Array {
  const out = new Float32Array(CHECK_SIZE);
  midis.forEach((midi, n) => {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    for (let h = 1; h <= 5; h++)
      for (let i = 0; i < out.length; i++)
        out[i]! += (0.08 / h ** 1.3) * Math.sin((2 * Math.PI * hz * h * i) / RATE + n + h);
  });
  return out;
}
const shape = (name: string): number[] =>
  shapeFrets(name)!.flatMap((f, i) => (f === null ? [] : [OPEN[i]! + f]));

describe('chord check', () => {
  it('passes every chord we draw when it is played right', () => {
    for (const name of CHORD_NAMES) {
      const r = checkChord(name, strum(shape(name)), RATE);
      expect({ name, missing: r?.missing, extra: r?.extra }).toEqual({
        name,
        missing: [],
        extra: [],
      });
    }
  });

  it('says which note did not ring and where it should be', () => {
    // C without the string playing G (3rd string open).
    const r = checkChord('C', strum(shape('C').filter((m) => m % 12 !== 7)), RATE)!;
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual(['G']);
    expect(r.advice.join(' ')).toContain('3rd string open');
  });

  it('spots a string left open instead of pressed', () => {
    // Am with the 2nd string open (B) instead of fret 1 (C).
    const notes = shape('Am').map((m) => (m === 60 ? 59 : m));
    const r = checkChord('Am', strum(notes), RATE)!;
    expect(r.extra).toEqual(['B']);
    expect(r.advice.join(' ')).toMatch(/2nd string ringing open. Press fret 1/);
  });

  it('says nothing for silence, and hears a single note as one', () => {
    expect(checkChord('Em', new Float32Array(CHECK_SIZE), RATE)).toBeNull();
    expect(notesIn(strum([45]), RATE).map((n) => n.midi)).toEqual([45]);
  });

  it('waits for a strum to ring before checking, once', () => {
    const w = new StrumWaiter(700);
    expect(w.push(0.001, 0)).toBe(false);
    expect(w.push(0.3, 100)).toBe(false);
    expect(w.push(0.2, 500)).toBe(false);
    expect(w.push(0.15, 850)).toBe(true);
    expect(w.push(0.1, 1600)).toBe(false);
  });
});
