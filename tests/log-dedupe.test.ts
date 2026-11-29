import { describe, expect, it } from 'vitest';
import { ERROR_REPEAT_MS, LogDedupe } from '@shared/log-dedupe';

describe('repeated interface messages', () => {
  it('logs a warning once per run, an error at most every 10 minutes', () => {
    const d = new LogDedupe();
    const w = 'The ScriptProcessorNode is deprecated. Use AudioWorkletNode instead.';
    expect(d.shouldLog('warn', w, 0)).toBe(true);
    expect(d.shouldLog('warn', w, 1000)).toBe(false);
    expect(d.shouldLog('warn', w, ERROR_REPEAT_MS * 10)).toBe(false);
    expect(d.shouldLog('error', 'boom', 0)).toBe(true);
    expect(d.shouldLog('error', 'boom', ERROR_REPEAT_MS - 1)).toBe(false);
    expect(d.shouldLog('error', 'boom', ERROR_REPEAT_MS)).toBe(true);
    expect(d.shouldLog('error', 'another', 5)).toBe(true);
  });

  it('never grows without limit', () => {
    const d = new LogDedupe();
    for (let i = 0; i < 5000; i++) d.shouldLog('warn', `w${i}`, i);
    expect((d as unknown as { seen: Map<string, number> }).seen.size).toBeLessThanOrEqual(2001);
  });
});
