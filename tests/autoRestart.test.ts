import { describe, expect, it } from 'vitest';
import { mayRestartNow } from '@shared/auto-restart';

describe('restarting for an update', () => {
  const ok = { enabled: true, ready: true, idleSeconds: 200, busy: false };
  it('restarts only when left alone and nothing is going on', () => {
    expect(mayRestartNow(ok)).toBe(true);
    for (const change of [{ enabled: false }, { ready: false }, { busy: true }, { idleSeconds: 30 }])
      expect(mayRestartNow({ ...ok, ...change })).toBe(false);
  });
});
