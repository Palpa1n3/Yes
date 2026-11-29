import { describe, expect, it } from 'vitest';
import {
  MOTION,
  SPACE,
  THEMES,
  TOUCH_TARGET,
  contrast,
  lightVariant,
  themeColors,
} from '@shared/design-tokens';

/** WCAG AA: 4.5:1 for normal text, 3:1 for large text, icons and accents. */
describe('every theme stays readable, dark and light', () => {
  for (const t of Object.values(THEMES))
    for (const [mode, c] of [
      ['dark', t.colors],
      ['light', lightVariant(t).colors],
    ] as const)
      it(`${t.name} (${mode})`, () => {
        expect(contrast(c['text-primary'], c['bg-panel'])).toBeGreaterThanOrEqual(7);
        expect(contrast(c['text-muted'], c['bg-panel'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c['text-muted'], c['bg-panel-raised'])).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c['text-primary'], c['bg-void'])).toBeGreaterThanOrEqual(7);
        for (const k of ['accent', 'alert', 'ok', 'amber'] as const)
          expect(contrast(c[k], c['bg-panel'])).toBeGreaterThanOrEqual(3);
      });
});

describe('design tokens', () => {
  it('contrast follows WCAG', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBe(1);
  });

  it('light variants are light; system mode follows the OS', () => {
    const light = themeColors('arc-cyan', 'light');
    expect(contrast(light['bg-panel'], '#ffffff')).toBeLessThan(1.2);
    expect(themeColors('arc-cyan', 'dark')).toEqual(THEMES['arc-cyan'].colors);
    expect(themeColors('arc-cyan', 'system', true)).toEqual(THEMES['arc-cyan'].colors);
    expect(themeColors('arc-cyan', 'system', false)).toEqual(light);
  });

  it('scales are on a 4-px grid and touch targets are at least 44 px', () => {
    for (const v of Object.values(SPACE)) expect(v % 4).toBe(0);
    expect(TOUCH_TARGET).toBeGreaterThanOrEqual(44);
    expect(MOTION.fast).toBeLessThan(MOTION.base);
  });
});
