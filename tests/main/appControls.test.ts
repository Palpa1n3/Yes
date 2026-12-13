import { describe, expect, it } from 'vitest';
import { appReaderScript, readFrontApp } from '../../src/main/services/app-reader-win';
import { MAX_CONTROLS, outline, parseReading } from '../../src/shared/app-controls';
import { UNTRUSTED_TOOLS } from '../../src/shared/tool-guard';

const reply = JSON.stringify({
  title: 'Settings',
  app: 'game',
  more: false,
  controls: [
    { d: 1, t: 'CheckBox', n: 'Subtitles', s: 'ticked' },
    { d: 2, t: 'Edit', n: 'Name', v: 'Sam' },
    { d: 1, t: 'Edit', n: 'Password', v: 'hunter2', p: true },
    { d: 1, t: 'Button', n: 'Apply', s: ['greyed out'] },
  ],
});

describe('reading an app’s controls', () => {
  it('writes an outline with states and never a password', () => {
    const { text } = outline(parseReading(reply)!);
    expect(text).toContain('CheckBox "Subtitles" [ticked]');
    expect(text).toContain('    Edit "Name" = "Sam"');
    expect(text).toContain('Button "Apply" [greyed out]');
    expect(text).toContain('password box, not read');
    expect(text).not.toContain('hunter2');
  });

  it('keeps a big window short and says it was cut', () => {
    const controls = Array.from({ length: MAX_CONTROLS + 20 }, (_, i) => ({
      d: 1,
      t: 'Text',
      n: `line ${i} ${'x'.repeat(100)}`,
    }));
    const r = outline(parseReading(JSON.stringify({ controls }))!);
    expect(r.cut).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(9000);
  });

  it('leaves out Alton’s own windows and handles nothing to read', async () => {
    expect(appReaderScript([12, 34, -1])).toContain('Front([int[]]@(12,34), 0)');
    expect(await readFrontApp([1], () => Promise.resolve('{"none":true}'))).toBeNull();
    expect((await readFrontApp([1], () => Promise.resolve(reply)))?.title).toBe('Settings');
    await expect(readFrontApp([1], () => Promise.resolve('oops'))).rejects.toThrow();
  });

  it('counts as outside content, so risky actions lock afterwards', () => {
    expect(UNTRUSTED_TOOLS['read_app_controls']).toBeTruthy();
  });
});
