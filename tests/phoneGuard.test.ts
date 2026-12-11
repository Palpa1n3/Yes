import { describe, expect, it } from 'vitest';
import { phoneOutside, phoneRisk } from '@shared/phone-guard';

describe('phone outside-content lock', () => {
  it('locks after reading messages, and unlocks a few turns later', () => {
    const seen = phoneOutside();
    expect(seen.active).toBe(false);
    seen.saw('get_weather');
    expect(seen.active).toBe(false);
    seen.saw('read_messages');
    expect(seen.sources()).toEqual(['messages']);
    for (let i = 0; i < 3; i++) seen.newTurn();
    expect(seen.active).toBe(false);
  });

  it('asks before saving or changing, and before sending only when sending is automatic', () => {
    expect(phoneRisk('remember', {}, false)).toBeTruthy();
    expect(phoneRisk('edit_event', {}, false)).toBeTruthy();
    expect(phoneRisk('send_message', {}, false)).toBeNull();
    expect(phoneRisk('send_message', {}, true)).toBeTruthy();
    expect(phoneRisk('smart_home', { action: 'status' }, false)).toBeNull();
    expect(phoneRisk('get_weather', {}, true)).toBeNull();
  });
});
