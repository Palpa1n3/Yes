import { describe, expect, it } from 'vitest';
import { trustedSenderUrl } from '@shared/ipc-trust';

describe('who may use Alton IPC', () => {
  it('trusts only Alton’s own interface file', () => {
    expect(
      trustedSenderUrl(
        'file:///C:/Users/JackJ/AppData/Local/Programs/ARC/resources/app.asar/out/renderer/index.html',
      ),
    ).toBe(true);
    expect(trustedSenderUrl('file:///C:/x/out/renderer/index.html#desk')).toBe(true);
    expect(trustedSenderUrl('file:///C:/Users/JackJ/Downloads/evil.html')).toBe(false);
    expect(trustedSenderUrl('data:text/html;charset=utf-8,%3Cscript%3E')).toBe(false);
    expect(trustedSenderUrl('https://example.com/renderer/index.html')).toBe(false);
    expect(trustedSenderUrl('')).toBe(false);
    expect(trustedSenderUrl('about:blank')).toBe(false);
  });

  it('trusts the dev server only in a development copy', () => {
    expect(trustedSenderUrl('http://localhost:5173/', 'http://localhost:5173')).toBe(true);
    expect(trustedSenderUrl('http://localhost:5173/#desk', 'http://localhost:5173/')).toBe(true);
    expect(trustedSenderUrl('http://localhost:5173/')).toBe(false);
    expect(trustedSenderUrl('http://localhost:9999/', 'http://localhost:5173')).toBe(false);
    expect(trustedSenderUrl('http://localhost:5173/', 'not a url')).toBe(false);
  });
});

describe('lights priority is guarded like other system changes', () => {
  it('asks before outside content can change who controls the lights', async () => {
    const { riskyTool } = await import('@shared/tool-guard');
    expect(riskyTool('pc_lights', { action: 'priority' })).toMatch(/controls the PC lights/);
    expect(riskyTool('pc_lights', { action: 'hand_back' })).toMatch(/controls the PC lights/);
    expect(riskyTool('pc_lights', { action: 'color', color: 'red' })).toBeNull();
  });
});
