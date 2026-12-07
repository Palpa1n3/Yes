import { describe, expect, it } from 'vitest';
import { phoneStatus, setPhoneStatus } from '../../src/main/services/phone-status';

describe('phone app version', () => {
  it('keeps a plain version from the phone', () => {
    setPhoneStatus({ battery: 50, app: '1.66.0' });
    expect(phoneStatus()?.app).toBe('1.66.0');
  });
  it('drops anything that is not a version', () => {
    setPhoneStatus({ battery: 50, app: '<b>x</b>' });
    expect(phoneStatus()?.app).toBeUndefined();
  });
});
