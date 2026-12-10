import { describe, expect, it } from 'vitest';
import { pickUpdate, type Release } from '@shared/phone-update';

const rel = (v: string, apk: boolean): Release => ({
  tag_name: `v${v}`,
  assets: apk ? [{ name: 'Alton.apk', browser_download_url: `https://github.com/x/${v}.apk` }] : [],
});

describe('phone updates', () => {
  it('falls back to the newest release that has its app', () => {
    const list = [rel('1.9.0', false), rel('1.8.0', true), rel('1.7.0', true)];
    expect(pickUpdate(list, '1.7.0').ready?.version).toBe('1.8.0');
  });

  it('says when the only newer one has no app yet', () => {
    const got = pickUpdate([rel('1.9.0', false), rel('1.8.0', true)], '1.8.0');
    expect(got).toEqual({ ready: null, building: '1.9.0' });
  });

  it('has nothing to do on the latest version, and skips drafts', () => {
    const draft = { ...rel('2.0.0', true), draft: true };
    expect(pickUpdate([draft, rel('1.8.0', true)], '1.8.0')).toEqual({
      ready: null,
      building: '',
    });
  });
});
