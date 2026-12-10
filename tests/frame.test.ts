import { afterEach, describe, expect, it, vi } from 'vitest';
import { AMBIENT_FPS, cancelFrame, nextFrame } from '@renderer/lib/frame';

describe('the shared frame clock', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('draws everyone together, no faster than 30 a second, even on a fast screen', () => {
    vi.useFakeTimers();
    // A 200 Hz screen.
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) =>
      setTimeout(() => f(performance.now()), 5),
    );
    let a = 0;
    let b = 0;
    const loopA = (): void => void (a++, nextFrame(loopA));
    const loopB = (): void => void (b++, nextFrame(loopB));
    nextFrame(loopA);
    nextFrame(loopB);
    let cancelled = false;
    cancelFrame(nextFrame(() => (cancelled = true)));
    vi.advanceTimersByTime(1000);
    expect(a).toBe(b);
    expect(a).toBeLessThanOrEqual(AMBIENT_FPS + 2);
    expect(a).toBeGreaterThan(20);
    expect(cancelled).toBe(false);
  });
});
