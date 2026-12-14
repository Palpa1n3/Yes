// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the phone’s guitar tools', () => {
  it('are on the PC tab but not hidden with the PC’s own cards', () => {
    const html = readFileSync('phone/index.html', 'utf8');
    const page = new DOMParser().parseFromString(html, 'text/html');
    for (const id of ['tunerCard', 'practiceCard']) {
      const card = page.getElementById(id);
      expect(card?.closest('#pcView')).toBeTruthy();
      expect(card?.closest('#pcLive')).toBeNull();
      expect(card?.closest('#pcView [hidden]')).toBeNull();
    }
    expect(page.getElementById('workCard')?.closest('#pcLive')).toBeTruthy();
  });
});
