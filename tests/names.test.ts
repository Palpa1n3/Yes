import { describe, expect, it } from 'vitest';
import { proseName } from '@shared/names';

describe('the assistant name in sentences', () => {
  it('reads naturally', () => {
    expect(proseName('ALTON')).toBe('Alton');
    expect(proseName('Alton')).toBe('Alton');
    expect(proseName('ARC')).toBe('ARC');
    expect(proseName('JARVIS')).toBe('Jarvis');
    expect(proseName('  ')).toBe('Alton');
    expect(proseName('McKay')).toBe('McKay');
  });
});
