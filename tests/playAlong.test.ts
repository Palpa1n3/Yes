import { describe, expect, it } from 'vitest';
import { Onsets, PlayAlong, scoreBeats } from '@shared/play-along';

const chords = ['Em', 'C'];

describe('playing in time', () => {
  it('counts in, then changes chord every four beats and finishes', () => {
    const p = new PlayAlong(chords, 60, 0);
    expect(p.view(0)).toMatchObject({ countIn: 4, chord: 'Em' });
    expect(p.view(3_500).countIn).toBe(1);
    expect(p.view(4_000)).toMatchObject({ countIn: 0, beat: 1, chord: 'Em', next: 'C' });
    expect(p.view(8_000)).toMatchObject({ beat: 1, chord: 'C', next: '' });
    expect(p.view(11_400).done).toBe(false);
    expect(p.view(11_600).done).toBe(true);
  });

  it('grades each beat once', () => {
    expect(scoreBeats([1000, 2000, 3000, 4000], [1050, 1700, 3300], 1000)).toEqual([
      { grade: 'on', offset: 50 },
      { grade: 'early', offset: -300 },
      { grade: 'late', offset: 300 },
      { grade: 'missed' },
    ]);
  });

  it('praises a steady run and ignores warming up', () => {
    const p = new PlayAlong(chords, 60, 0);
    p.strum(500);
    for (let i = 0; i < 8; i++) p.strum(4_000 + i * 1000 + 30);
    expect(p.result().lines).toEqual([
      '8 of 8 on the beat · 0 early · 0 late · 0 missed',
      'Steady. Try the next speed up.',
    ]);
  });

  it('says when you drag, add strums or are not heard', () => {
    const p = new PlayAlong(chords, 60, 0);
    for (let i = 0; i < 8; i++) p.strum(4_000 + i * 1000 + 200);
    p.strum(4_700);
    const text = p.result().lines.join(' ');
    expect(text).toContain('8 late');
    expect(text).toContain('200 ms late');
    expect(text).toContain('1 extra strum:');
    expect(new PlayAlong(chords, 60, 0).result().lines[0]).toContain('didn’t hear');
  });

  it('hears a new strum as a jump, not the ringing after it', () => {
    const o = new Onsets();
    expect(o.push(0.001, 0)).toBe(false);
    expect(o.push(0.3, 20)).toBe(true);
    expect(o.push(0.28, 40)).toBe(false);
    expect(o.push(0.5, 100)).toBe(false); // too soon to be another strum
    expect(o.push(0.1, 600)).toBe(false);
    expect(o.push(0.3, 620)).toBe(true);
  });
});
