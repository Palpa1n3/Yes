import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { verdict } = createRequire(import.meta.url)('../../scripts/publish-after-check.cjs') as {
  verdict: (runs: unknown[], sha: string) => string;
};
const run = (conclusion: string | null, extra = {}) => ({
  head_sha: 'abc',
  name: 'Android check',
  status: conclusion ? 'completed' : 'in_progress',
  conclusion,
  ...extra,
});

describe('publishing only after the Android check', () => {
  it('publishes on success alone', () => {
    expect(verdict([run('success')], 'abc')).toBe('passed');
    expect(verdict([run('failure')], 'abc')).toBe('failed');
    expect(verdict([run('cancelled')], 'abc')).toBe('failed');
    expect(verdict([run(null)], 'abc')).toBe('waiting');
    expect(verdict([], 'abc')).toBe('waiting');
    // Another commit's, or another workflow's, success doesn't count.
    expect(verdict([run('success', { head_sha: 'old' })], 'abc')).toBe('waiting');
    expect(verdict([run('success', { name: 'pages build and deployment' })], 'abc')).toBe(
      'waiting',
    );
  });
});
