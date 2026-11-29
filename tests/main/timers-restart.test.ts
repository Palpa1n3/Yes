import { describe, expect, it, vi } from 'vitest';
import { ScreenWatch } from '../../src/main/services/screen-watch';

describe('long-running timers', () => {
  it('starting a service twice leaves one timer, not two (no build-up over days)', () => {
    vi.useFakeTimers();
    try {
      const paused = vi.fn(() => true);
      const w = new ScreenWatch({
        grab: async () => null,
        enabled: () => true,
        foreground: () => false,
        paused,
      } as unknown as ConstructorParameters<typeof ScreenWatch>[0]);
      w.start(1000);
      w.start(1000);
      w.start(1000);
      vi.advanceTimersByTime(5000);
      // One timer: 5 ticks. Three stacked timers would have made 15.
      expect(paused).toHaveBeenCalledTimes(5);
      w.stop();
      vi.advanceTimersByTime(5000);
      expect(paused).toHaveBeenCalledTimes(5);
    } finally {
      vi.useRealTimers();
    }
  });
});
