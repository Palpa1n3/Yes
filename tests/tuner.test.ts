import { describe, expect, it } from 'vitest';
import { TUNINGS, Steady, detectPitch, read, tuningById } from '@shared/tuner';

const rate = 44100;
function tone(hz: number, amp = 0.4, n = 4096, harmonics = false): Float32Array {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = Math.sin((2 * Math.PI * hz * i) / rate);
    if (harmonics)
      v +=
        0.5 * Math.sin((4 * Math.PI * hz * i) / rate) +
        0.3 * Math.sin((6 * Math.PI * hz * i) / rate);
    b[i] = v * amp;
  }
  return b;
}

describe('tuner', () => {
  it('finds each standard string from a pure tone', () => {
    for (const st of tuningById('standard').strings) {
      const hz = detectPitch(tone(st.hz, 0.4, 8192), rate);
      expect(hz).not.toBeNull();
      expect(Math.abs((hz as number) - st.hz)).toBeLessThan(st.hz * 0.01);
    }
  });

  it('is not fooled by harmonics into an octave too high', () => {
    const hz = detectPitch(tone(110, 0.4, 8192, true), rate);
    expect(Math.abs((hz as number) - 110)).toBeLessThan(1.5);
  });

  it('says nothing for quiet or noise-free silence', () => {
    expect(detectPitch(new Float32Array(4096), rate)).toBeNull();
    expect(detectPitch(tone(220, 0.001), rate)).toBeNull();
  });

  it('names the string and how far off it is', () => {
    const r = read(82.41 * 2 ** (-20 / 1200), tuningById('standard'));
    expect(r.string).toBe('E2');
    expect(r.state).toBe('flat');
    expect(r.cents).toBeLessThan(-15);
    expect(r.advice).toContain('Tighten');
    expect(read(110, tuningById('standard')).state).toBe('in-tune');
    expect(read(113, tuningById('standard')).advice).toContain('Loosen');
  });

  it('knows the other tunings and falls back to standard', () => {
    expect(TUNINGS.length).toBeGreaterThanOrEqual(4);
    expect(tuningById('drop-d').strings[0]?.name).toBe('D2');
    expect(tuningById('nope').id).toBe('standard');
  });

  it('smooths jumps with the middle value', () => {
    const s = new Steady(3);
    s.push(110);
    s.push(111);
    expect(s.push(200)).toBe(111);
    expect(s.push(null)).toBeNull();
  });
});
