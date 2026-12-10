import { describe, expect, it } from 'vitest';
import type { TaskInfo } from '@shared/tasks';
import { LEARN_SAMPLES, learnUse, startupAdvice, type Baseline } from '@shared/usual-use';

const GB = 1024 ** 3;
const app = (cpu: number, mem = GB): TaskInfo[] => [
  {
    name: 'chrome',
    label: 'Google Chrome',
    count: 1,
    cpu,
    mem,
    kind: 'app',
    responding: true,
    protected: false,
  },
];
const learnt = (): Baseline => {
  let base: Baseline = {};
  for (let i = 0; i < LEARN_SAMPLES; i++) base = learnUse(base, app(4)).base;
  return base;
};

describe('usual use', () => {
  it('says nothing until it knows what is normal', () => {
    let base: Baseline = {};
    for (const cpu of [2, 90, 90]) {
      const r = learnUse(base, app(cpu));
      expect(r.unusual).toEqual([]);
      base = r.base;
    }
  });

  it('speaks up only when it stays far above normal', () => {
    const first = learnUse(learnt(), app(60));
    expect(first.unusual).toEqual([]);
    const second = learnUse(first.base, app(60));
    expect(second.unusual[0]?.what).toContain('usually uses about 4%');
    expect(learnUse(second.base, app(5)).unusual).toEqual([]);
  });

  it('suggests start-up apps by what they really use', () => {
    expect(startupAdvice(learnt(), ['Chrome', 'Spotify'])[0]).toContain('Chrome');
    expect(startupAdvice(learnt(), ['Spotify'])).toEqual([]);
  });
});
