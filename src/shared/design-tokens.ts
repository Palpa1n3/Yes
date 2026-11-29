/** Alton's design tokens, shared by the PC app and the phone companion (EXPANSION-PLAN.md,
 *  Stage B): the theme palettes (11 colour roles each), light variants derived from them,
 *  spacing / type / radius / motion scales, and a WCAG contrast check used by the tests to keep
 *  every theme readable. Pure. */
import type { ThemeId } from './types';

/** Every themeable token. Values are hex; they are written to CSS variables as
 *  space-separated RGB channels so Tailwind opacity modifiers work. */
export const THEME_TOKENS = [
  'bg-void',
  'bg-panel',
  'bg-panel-raised',
  'line',
  'accent',
  'ice',
  'text-primary',
  'text-muted',
  'amber',
  'alert',
  'ok',
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];

export interface Theme {
  id: ThemeId;
  name: string;
  colors: Record<ThemeToken, string>;
}

export const THEMES: Record<ThemeId, Theme> = {
  'arc-cyan': {
    id: 'arc-cyan',
    name: 'Arc Cyan',
    colors: {
      'bg-void': '#05080D',
      'bg-panel': '#0A1220',
      'bg-panel-raised': '#0F1B2E',
      line: '#1C3A5A',
      accent: '#3FD0FF',
      ice: '#BFEFFF',
      'text-primary': '#D8E6F3',
      'text-muted': '#6F86A0',
      amber: '#FFB547',
      alert: '#FF4D5E',
      ok: '#3DFFB0',
    },
  },
  'solar-gold': {
    id: 'solar-gold',
    name: 'Solar Gold',
    colors: {
      'bg-void': '#0A0805',
      'bg-panel': '#17110A',
      'bg-panel-raised': '#221A0F',
      line: '#4A3A1C',
      accent: '#FFC857',
      ice: '#FFEBC2',
      'text-primary': '#F0E6D6',
      'text-muted': '#9A8A72',
      amber: '#FF8A3D',
      alert: '#FF4D5E',
      ok: '#3DFFB0',
    },
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson',
    colors: {
      'bg-void': '#0A0506',
      'bg-panel': '#1A0B0E',
      'bg-panel-raised': '#251014',
      line: '#4A1C24',
      accent: '#FF3B4E',
      ice: '#FFC9CF',
      'text-primary': '#F0DCDF',
      'text-muted': '#A07C82',
      amber: '#FFB547',
      alert: '#FF7A45',
      ok: '#3DFFB0',
    },
  },
  sentinel: {
    id: 'sentinel',
    name: 'Sentinel',
    colors: {
      'bg-void': '#07080B',
      'bg-panel': '#0E1116',
      'bg-panel-raised': '#161A21',
      line: '#2C333F',
      accent: '#FF2E3F',
      ice: '#E8EDF3',
      'text-primary': '#D9DEE5',
      'text-muted': '#7D8693',
      amber: '#FFB547',
      alert: '#FF7A45',
      ok: '#3DFFB0',
    },
  },
  violet: {
    id: 'violet',
    name: 'Violet',
    colors: {
      'bg-void': '#07050D',
      'bg-panel': '#120C20',
      'bg-panel-raised': '#1A122E',
      line: '#33265A',
      accent: '#A97BFF',
      ice: '#E4D8FF',
      'text-primary': '#E2DCF0',
      'text-muted': '#8A80A3',
      amber: '#FFB547',
      alert: '#FF4D5E',
      ok: '#3DFFB0',
    },
  },
  mono: {
    id: 'mono',
    name: 'Mono',
    colors: {
      'bg-void': '#000000',
      'bg-panel': '#0D0D0D',
      'bg-panel-raised': '#161616',
      line: '#333333',
      accent: '#FFFFFF',
      ice: '#FFFFFF',
      'text-primary': '#E6E6E6',
      'text-muted': '#8C8C8C',
      amber: '#E0C080',
      alert: '#FF6B6B',
      ok: '#9AE6B4',
    },
  },
  'event-horizon': {
    id: 'event-horizon',
    name: 'Event Horizon',
    colors: {
      'bg-void': '#070403',
      'bg-panel': '#140B06',
      'bg-panel-raised': '#1E1209',
      line: '#4E3218',
      accent: '#FFB45C',
      ice: '#FFE6C4',
      'text-primary': '#F2E6DA',
      'text-muted': '#9C8571',
      amber: '#FFC857',
      alert: '#FF4D5E',
      ok: '#3DFFB0',
    },
  },
  'deep-space': {
    id: 'deep-space',
    name: 'Deep Space',
    colors: {
      'bg-void': '#02040A',
      'bg-panel': '#070D1A',
      'bg-panel-raised': '#0C1526',
      line: '#1E2E4D',
      accent: '#9EC3FF',
      ice: '#E3EEFF',
      'text-primary': '#DCE6F5',
      'text-muted': '#70829C',
      amber: '#FFB547',
      alert: '#FF4D5E',
      ok: '#3DFFB0',
    },
  },
  nebula: {
    id: 'nebula',
    name: 'Nebula',
    colors: {
      'bg-void': '#07030C',
      'bg-panel': '#12081C',
      'bg-panel-raised': '#1B0D29',
      line: '#43205E',
      accent: '#FF5FD2',
      ice: '#FFD3F3',
      'text-primary': '#EEDDF2',
      'text-muted': '#957AA3',
      amber: '#FFB547',
      alert: '#FF5A5A',
      ok: '#3DFFB0',
    },
  },
  exoplanet: {
    id: 'exoplanet',
    name: 'Exoplanet',
    colors: {
      'bg-void': '#020807',
      'bg-panel': '#061512',
      'bg-panel-raised': '#0A201B',
      line: '#154A3F',
      accent: '#3BE8C0',
      ice: '#C6FFF0',
      'text-primary': '#D8F2EC',
      'text-muted': '#6C978D',
      amber: '#FFC857',
      alert: '#FF4D5E',
      ok: '#8BFF6B',
    },
  },
};

export function hexToChannels(hex: string): string {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/* ── Light variants ─────────────────────────────────────────────────────────────────────── */

export type ThemeMode = 'dark' | 'light' | 'system';

const toRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c: [number, number, number]): string =>
  `#${c
    .map((x) =>
      Math.max(0, Math.min(255, Math.round(x)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const mix = (a: string, b: string, t: number): string => {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};

/** WCAG relative luminance (0 black … 1 white). */
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1 … 21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The darkest version of `hex` (mixing towards black) that still reaches `ratio` on `bg`. */
function readableOn(hex: string, bg: string, ratio: number): string {
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const c = mix(hex, '#000000', t);
    if (contrast(c, bg) >= ratio) return c;
  }
  return '#000000';
}

/** A light version of a theme: pale backgrounds tinted with the theme's own panel colour, dark
 *  text, and the accent and status colours darkened until they're readable on it. */
export function lightVariant(t: Theme): Theme {
  const c = t.colors;
  const bgVoid = mix(c['bg-panel-raised'], '#ffffff', 0.93);
  const bgPanel = mix(c['bg-panel-raised'], '#ffffff', 0.97);
  return {
    ...t,
    colors: {
      'bg-void': bgVoid,
      'bg-panel': bgPanel,
      'bg-panel-raised': '#ffffff',
      line: mix(c.line, '#ffffff', 0.55),
      accent: readableOn(c.accent, bgPanel, 3),
      ice: readableOn(c.ice, bgPanel, 4.5),
      'text-primary': readableOn(c['text-primary'], bgPanel, 12),
      'text-muted': readableOn(c['text-muted'], bgPanel, 4.5),
      amber: readableOn(c.amber, bgPanel, 3),
      alert: readableOn(c.alert, bgPanel, 4.5),
      ok: readableOn(c.ok, bgPanel, 3),
    },
  };
}

/** The colours to use for a theme in a mode ('system' follows the OS: pass whether it's dark). */
export function themeColors(id: ThemeId, mode: ThemeMode, systemDark = true): Theme['colors'] {
  const t = THEMES[id] ?? THEMES['arc-cyan'];
  const light = mode === 'light' || (mode === 'system' && !systemDark);
  return light ? lightVariant(t).colors : t.colors;
}

/* ── Scales ─────────────────────────────────────────────────────────────────────────────── */

/** Spacing steps in px (4-px grid). */
export const SPACE = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;
/** Type scale in px: [size, line height]. */
export const TYPE = {
  micro: [10, 14],
  small: [12, 17],
  body: [14, 20],
  lead: [16, 23],
  title: [20, 26],
  display: [28, 34],
} as const;
export const RADIUS = { sm: 4, md: 8, lg: 14, pill: 999 } as const;
/** Motion durations in ms (zero when the user prefers reduced motion). */
export const MOTION = { fast: 120, base: 200, slow: 320 } as const;
/** Smallest comfortable touch target on the phone (px). */
export const TOUCH_TARGET = 44;
